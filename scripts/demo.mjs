import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const origin = process.env.MASTRACODE_PUBLIC_URL || 'http://localhost:4111';
if (process.env.FACTORY_DEMO !== 'true' || !['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) {
  throw new Error('Demo data can only be initialized on the loopback demo instance.');
}

const accountPath = '.runtime/demo-account.json';
mkdirSync('.runtime', { recursive: true });
const account = existsSync(accountPath) ? JSON.parse(readFileSync(accountPath, 'utf8')) : {
  name: '演示负责人', email: 'demo@factory.example', password: randomBytes(18).toString('base64url'),
};
if (!existsSync(accountPath)) writeFileSync(accountPath, JSON.stringify(account, null, 2), { flag: 'wx' });

let cookie = '';
async function request(path, { method = 'GET', body, allow = [] } = {}) {
  let response;
  try {
    response = await fetch(`${origin}${path}`, {
      method, headers: { Accept: 'application/json', Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new Error(`${method} ${path}: ${error.message}`, { cause: error });
  }
  const newCookies = response.headers.getSetCookie();
  if (newCookies.length) cookie = newCookies.map(value => value.split(';')[0]).join('; ');
  const raw = await response.text();
  let result;
  try { result = raw ? JSON.parse(raw) : null; } catch { result = { message: raw }; }
  if (!response.ok && !allow.includes(response.status)) throw new Error(`${method} ${path} (${response.status}): ${JSON.stringify(result)}`);
  return { status: response.status, result };
}

const login = await request('/auth/api/sign-in/email', { method: 'POST', body: account, allow: [401] });
if (login.status === 401) await request('/auth/api/sign-up/email', { method: 'POST', body: account });
const { result: auth } = await request('/auth/me');
if (!auth.authenticated) throw new Error('Demo sign-in did not produce an authenticated session.');

const projectName = '星河书店 · 研发演示';
const projectsPath = '/web/factory/projects';
const { result: projects } = await request(projectsPath);
let project = projects.projects.find(item => item.name === projectName);
if (!project) {
  const { result } = await request(projectsPath, { method: 'POST', body: { name: projectName } });
  project = result.project;
}
const path = `${projectsPath}/${project.id}`;

const providersPath = '/web/config/custom-providers';
const model = {
  name: 'Factory Local Demo', url: 'http://127.0.0.1:4112/v1',
  models: ['bookstore-sim'], apiKey: 'factory-local-demo',
};
const { result: providerList } = await request(providersPath);
if (!providerList.providers.some(provider => provider.name === model.name)) {
  await request(providersPath, { method: 'POST', body: { ...model, scope: 'user' } });
}
const registeredProvider = (await request(providersPath)).result.providers.find(provider => provider.name === model.name);
if (!registeredProvider?.models?.includes('bookstore-sim')) {
  throw new Error('The demo model was not saved in Factory.');
}
const response = await fetch(`${model.url}/chat/completions`, {
  method: 'POST',
  signal: AbortSignal.timeout(5000),
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${model.apiKey}` },
  body: JSON.stringify({ model: model.models[0], messages: [{ role: 'user', content: '用中文列出验收项' }], stream: true }),
});
const modelTranscript = await response.text();
if (!response.ok || !modelTranscript.includes('三体') || !modelTranscript.includes('data: [DONE]')) {
  throw new Error('The local simulation did not return a complete Chinese model stream.');
}
const modelCheck = { registeredInFactory: true, streamedChineseReply: true };

const boardKey = 'bookstore-demo';
const stages = [
  { id: 'intake', name: '待处理', kind: 'resting', nextPhases: ['planning'] },
  { id: 'planning', name: '方案确认', kind: 'resting', nextPhases: ['building'] },
  { id: 'building', name: '实现中', kind: 'resting', nextPhases: ['review'] },
  { id: 'review', name: '待审查', kind: 'resting', nextPhases: ['building', 'done'] },
  { id: 'done', name: '已完成', kind: 'terminal' },
];
const catalog = (await request(`${path}/boards`)).result.boards;
if (!catalog.some(board => board.id === boardKey || board.key === boardKey)) {
  await request(`${path}/boards`, {
    method: 'POST', body: { key: boardKey, name: '星河书店演示看板', phases: stages.map(({ id, ...stage }) => ({ key: id, ...stage })) },
  });
}

const tasks = [
  { title: '修复中文书名的搜索匹配', description: '输入「三体」应返回《三体》。补充中文书名与英文书名各一个回归用例。', stage: 'done' },
  { title: '导出订单 CSV 时保留中文', description: '把订单导出为 UTF-8 CSV。验收时用包含「张三」的订单检查实际字符。', stage: 'planning' },
  { title: '给书目增加分类筛选', description: '支持按小说和科普筛选，清除筛选后显示全部。', stage: 'building' },
  { title: '补充本地启动说明', description: '在 README 中写清依赖、启动命令和测试命令。', stage: 'review' },
  { title: '验证空查询提示', description: '输入空白搜索词时显示「请输入书名」，并保留原列表。', stage: 'intake' },
];

async function listCards() {
  const { result } = await request(`${path}/work-items?board=${boardKey}`);
  return result.items ?? result.workItems;
}

async function createCard(task) {
  const { result } = await request(`${path}/work-items`, {
    method: 'POST', body: { title: task.title, description: task.description, board: boardKey, stages: ['intake'] },
  });
  return result.workItem ?? result.item;
}

async function moveCard(card, stage, cause) {
  await request(`${path}/work-items/${card.id}/transition`, {
    method: 'POST', body: { board: boardKey, stage, expectedRevision: card.revision, requestId: randomUUID(), cause },
  });
  for (let attempt = 0; attempt < 30; attempt++) {
    const current = (await listCards()).find(item => item.id === card.id);
    if (current?.stages.includes(stage)) return current;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Failed to reach ${stage} for ${card.title}`);
}

for (const task of tasks) {
  const cards = await listCards();
  let card = cards.find(item => item.title === task.title);
  if (card) continue;
  card = await createCard(task);
  const target = stages.findIndex(stage => stage.id === task.stage);
  for (const stage of stages.slice(1, target + 1)) {
    card = await moveCard(card, stage.id, '本地流程演示');
  }
}

if (process.argv.includes('--run')) {
  const { prepareBookstoreChange, mergeBookstoreChange } = await import('./demo-bookstore.mjs');
  const task = {
    title: '演练：空查询显示中文提示',
    description: '方案：提供搜索页面状态。空白查询显示「请输入书名」，保留原列表，并补一条回归测试。',
  };
  let card = (await listCards()).find(item => item.title === task.title) ?? await createCard(task);
  if (card.stages.includes('intake')) card = await moveCard(card, 'planning', '确认任务范围和验收条件');
  if (card.stages.includes('planning')) card = await moveCard(card, 'building', '批准中文提示及回归测试方案');
  const change = prepareBookstoreChange();
  if (card.stages.includes('building')) card = await moveCard(card, 'review', `实现完成，${change.testCount} 项测试通过，提交供审查`);
  const mergeCommit = mergeBookstoreChange();
  if (card.stages.includes('review')) {
    await request(`/web/factory/work-items/${card.id}`, {
      method: 'PATCH', body: { description: [
        task.description, `本地 Git 演练已完成。${change.testCount} 项测试全部通过。`,
        `实现分支：${change.branch}`, `实现提交：${change.commit}`, `本地合并提交：${mergeCommit}`,
        '变更文件：search-view.mjs、search-view.test.mjs。',
      ].join('\n\n') },
    });
    card = (await listCards()).find(item => item.id === card.id);
    card = await moveCard(card, 'done', '审查本地提交，通过回归测试并合并到 main');
  }
  if (!card.stages.includes('done')) throw new Error('The rehearsal card did not reach done.');
  writeFileSync('.runtime/demo-rehearsal.json', JSON.stringify({ ...change, mergeCommit, cardId: card.id }, null, 2));
}

if (process.argv.includes('--github')) {
  const repo = 'ganggangtian/mastra-factory-bookstore-demo';
  async function github(path) {
    const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
      headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`GitHub ${path}: HTTP ${response.status}`);
    return response.json();
  }
  const [issue, pull] = await Promise.all([github('issues/1'), github('pulls/2')]);
  const preview = 'https://ganggangtian.github.io/mastra-factory-bookstore-demo/';
  const deployed = await fetch(preview, { signal: AbortSignal.timeout(12000) });
  if (issue.state !== 'closed' || !pull.merged || !deployed.ok || !(await deployed.text()).includes('id="category"')) {
    throw new Error('The GitHub issue, merge, and published feature must all be verified before updating the demo card.');
  }
  const card = (await listCards()).find(item => item.title === issue.title);
  if (!card) throw new Error('The bookstore classification card is missing.');
  const description = [
    '这里记录的是已上线的书目分类功能。搜索关键词和分类可以同时使用，清除两项恢复全部书目。',
    `[真实 GitHub 工单 #1](${issue.html_url}) · [已合并 PR #2](${pull.html_url}) · [打开线上预览](${preview})`,
    `合并提交：${pull.merge_commit_sha}`,
    '这张卡片从已核对的 GitHub 结果回填。可在 PR 的 Checks 页查看真实 CI 输出。',
  ].join('\n\n');
  let tracked = card;
  if (card.description !== description) {
    await request(`/web/factory/work-items/${card.id}`, { method: 'PATCH', body: { description } });
    tracked = (await listCards()).find(item => item.id === card.id);
  }
  const start = stages.findIndex(stage => tracked.stages.includes(stage.id));
  if (start < 0) throw new Error('The GitHub demo card has an unknown stage.');
  for (const stage of stages.slice(start + 1)) {
    tracked = await moveCard(tracked, stage.id, `按已核验的 GitHub Issue、PR 与发布结果更新 · ${stage.name}`);
  }
  writeFileSync('.runtime/github-demo.json', JSON.stringify({
    issue: issue.html_url, pull: pull.html_url, mergeCommit: pull.merge_commit_sha, preview, cardId: tracked.id,
  }, null, 2));
}

const cards = await listCards();
console.log(JSON.stringify({ projectId: project.id, board: boardKey, accountPath, modelCheck, cards: cards.map(card => ({
  id: card.id, title: card.title, stages: card.stages, revision: card.revision,
})) }, null, 2));
