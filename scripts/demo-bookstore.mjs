import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repo = resolve('.runtime', 'bookstore-rehearsal');
const branch = 'demo/empty-query';
const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=Factory Demo', '-c',
  'user.email=demo@factory.example', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function test() {
  const result = execFileSync(process.execPath, ['--test', '--test-reporter=tap'], { cwd: repo, encoding: 'utf8' });
  const count = Number(/^# tests (\d+)\s*$/m.exec(result)?.[1]);
  if (!count) throw new Error('No bookstore tests ran.');
  console.log(`Bookstore: ${count} tests passed.`);
  return count;
}

export function prepareBookstoreChange() {
  if (!existsSync(join(repo, '.git'))) {
    mkdirSync(repo, { recursive: true });
    for (const name of ['README.md', 'package.json', 'catalog.mjs', 'catalog.test.mjs']) {
      cpSync(resolve(process.env.BOOKSTORE_PATH || '../mastra-factory-bookstore-demo', name), join(repo, name));
    }
    git('init', '-b', 'main');
    git('add', '--', 'README.md', 'package.json', 'catalog.mjs', 'catalog.test.mjs');
    git('commit', '-m', '建立星河书店测试仓库');
  }
  let testCount;
  if (!git('branch', '--list', branch)) {
    git('switch', '-c', branch, 'main');
    writeFileSync(join(repo, 'search-view.mjs'), [
      "import { books, searchBooks } from './catalog.mjs';",
      '',
      'export function getSearchView(query) {',
      "  if (!query.trim()) return { books, hint: '请输入书名' };",
      '  return { books: searchBooks(query), hint: null };',
      '}',
      '',
    ].join('\n'), 'utf8');
    writeFileSync(join(repo, 'search-view.test.mjs'), [
      "import assert from 'node:assert/strict';",
      "import { test } from 'node:test';",
      "import { books } from './catalog.mjs';",
      "import { getSearchView } from './search-view.mjs';",
      '',
      "test('空白查询保留原列表并显示中文提示', () => {",
      "  assert.deepEqual(getSearchView('  '), { books, hint: '请输入书名' });",
      '});',
      '',
    ].join('\n'), 'utf8');
    testCount = test();
    git('add', '--', 'search-view.mjs', 'search-view.test.mjs');
    git('commit', '-m', '空白查询时保留列表并提示输入书名');
  } else {
    git('switch', branch);
    testCount = test();
  }
  const commit = git('rev-parse', branch);
  const diff = git('show', '--format=', '--stat', commit);
  return { commit, diff, branch, testCount };
}

export function mergeBookstoreChange() {
  git('switch', 'main');
  git('merge', '--no-ff', '--no-edit', branch);
  test();
  return git('rev-parse', 'HEAD');
}
