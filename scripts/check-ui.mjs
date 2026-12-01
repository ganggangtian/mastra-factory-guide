import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const origin = process.env.MASTRACODE_PUBLIC_URL ?? 'http://localhost:4111';
const account = JSON.parse(readFileSync('.runtime/demo-account.json', 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.FACTORY_BROWSER_PATH || undefined, headless: true });
const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
await context.route('**/*', route => {
  const address = new URL(route.request().url());
  return address.origin === origin || address.protocol === 'data:' ? route.continue() : route.abort();
});
let page = await context.newPage();
const visit = path => page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 12000 });
const errors = [];
function watchErrors() {
  page.on('pageerror', error => errors.push(error.message));
}
watchErrors();
const samples = {};

async function inspect(name) {
  await page.waitForTimeout(400);
  samples[name] = {
    path: new URL(page.url()).pathname,
    locale: await page.locator('html').getAttribute('lang'),
    title: await page.title(),
    text: (await page.locator('body').innerText()).trim(),
    controls: await page.locator('[aria-label]').evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute('aria-label')))]),
    horizontalOverflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
  };
}

try {
  await visit('/signin');
  await page.waitForSelector('input[type=email]');
  await inspect('signInChinese');
  await page.evaluate(() => localStorage.setItem('mastra-factory.locale', 'en'));
  await visit('/signin');
  await page.waitForSelector('input[type=email]');
  await inspect('signInEnglish');
  await page.evaluate(() => localStorage.removeItem('mastra-factory.locale'));
  await visit('/signin');
  await page.locator('input[type=email]').fill(account.email);
  await page.locator('input[type=password]').fill(account.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url => url.pathname.endsWith('/boards/bookstore-demo'));
  const resume = page.getByRole('link', { name: '继续处理', exact: true });
  await resume.waitFor();
  const resumePath = await resume.getAttribute('href');
  if (!resumePath?.includes('/cards/') && !resumePath?.includes('/threads/')) throw new Error('Resume has no actionable card or thread');
  await inspect('factoryLanding');

  const projects = await (await page.request.get(`${origin}/web/factory/projects`)).json();
  const project = projects.projects.find(item => item.name === '星河书店 · 研发演示');
  const board = new URL(page.url()).pathname;
  if (board !== `/factories/${project.id}/boards/bookstore-demo`) throw new Error('Unexpected demo landing');
  await resume.click();
  await page.waitForURL(url => url.pathname === resumePath || url.pathname.startsWith(resumePath + '/'));
  await inspect('resumeRehearsal');
  await visit(board);
  await page.getByRole('link', { name: '接入检查', exact: true }).first().click();
  await page.getByRole('heading', { name: '接入检查' }).waitFor();
  const checkList = page.locator('section[aria-labelledby="setup-check-title"] ul');
  const githubStatus = await (await page.request.get(`${origin}/web/github/status`)).json();
  if (githubStatus.reason === 'missing_config' && githubStatus.diagnostics?.githubAppConfigured !== true) {
    await checkList.getByText('node scripts/github-app-setup.mjs', { exact: true }).waitFor();
    if (!await checkList.locator('a[href="http://127.0.0.1:4113/"]').count() ||
        !await checkList.locator('a[href$="manual.html#section-1"]').count()) throw new Error('Missing GitHub App setup instructions');
  }
  for (const section of ['repositories', 'intake', 'models', 'factory']) {
    if (!await checkList.locator(`a[href="/factories/${project.id}/settings/${section}"]`).count()) {
      throw new Error(`Missing direct setup action for ${section}`);
    }
  }
  await inspect('setupChecks');
  await visit(board);
  await inspect('demoBoard');
  const tasks = await (await page.request.get(`${origin}/web/factory/projects/${project.id}/work-items?board=bookstore-demo`)).json();
  const cards = tasks.items ?? tasks.workItems;
  await inspect('demoBoardReady');
  await page.screenshot({ path: '.runtime/demo-board.png', fullPage: true });
  const card = cards.find(item => item.title === '演练：空查询显示中文提示');
  const cardLink = await page.locator(`a[href*="${card.id}"]`).first().getAttribute('href', { timeout: 3000 });
  await visit(cardLink);
  await page.getByText(/^本地 Git 演练已完成。/).first().waitFor();
  await inspect('card');
  const base = `/factories/${project.id}`;
  const publishedCard = cards.find(item => item.title === '给书目增加分类筛选' && item.description?.includes('真实 GitHub 工单 #1'));
  if (publishedCard) {
    await visit(`${base}/cards/${publishedCard.id}`);
    const pullLink = await page.getByRole('link', { name: '已合并 PR #2' }).first().getAttribute('href', { timeout: 5000 });
    if (!pullLink?.endsWith('/pull/2')) throw new Error('The delivery card does not link to the verified GitHub PR');
    await inspect('publishedCard');
  }
  const subjects = [
    `${board}/config`, `${board}/config/planning`, `${board}/intake`, `${base}/rules`, `${base}/new-board`,
    ...['account', 'connections', 'models', 'memory', 'tools', 'behavior', 'repositories', 'intake', 'factory', 'debug']
      .map(section => `${base}/settings/${section}`),
  ];
  for (const path of subjects) {
    await page.close();
    page = await context.newPage();
    watchErrors();
    await visit(path);
    await inspect(path);
  }

  await visit(`${base}/settings/account`);
  const language = name => page.getByRole('radio', { name, exact: true });
  await page.getByText('主题', { exact: true }).first().waitFor();
  await language('English').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en' && localStorage.getItem('mastra-factory.locale') === 'en');
  await inspect('preferencesEnglish');
  await visit(board);
  await inspect('demoBoardEnglish');
  if (!samples.demoBoardEnglish.text.includes('修复中文书名的搜索匹配')) {
    await page.waitForFunction(() => document.body.innerText.includes('修复中文书名的搜索匹配'), undefined, { timeout: 5000 });
    await inspect('demoBoardEnglish');
  }
  if (!await page.getByRole('link', { name: 'Learning center' }).count()) throw new Error('Learning center is missing from the sidebar');
  if (await language('English').count()) throw new Error('A language control is present on the board');
  await visit(`${base}/settings/account`);
  await language('简体中文').click();
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  await inspect('preferencesChinese');
  await page.screenshot({ path: '.runtime/factory-preferences.png' });

  await page.setViewportSize({ width: 390, height: 844 });
  await visit(board);
  await inspect('demoBoardMobile');
  await visit(`${base}/settings/account`);
  await language('English').waitFor();
  await inspect('preferencesMobile');
  if (!samples.signInChinese.text.includes('登录') || !samples.signInEnglish.text.includes('Sign in')) throw new Error('Sign-in did not render in both languages');
  if (!samples.demoBoardReady.text.includes('修复中文书名的搜索匹配')) throw new Error(`Demo task did not render at ${board}`);
  if (!samples.demoBoardReady.text.includes('所有卡片') || !samples.demoBoardEnglish.text.includes('All cards')) throw new Error('Board did not render its labels in both languages');
  if (samples.demoBoardMobile.horizontalOverflow) throw new Error('Mobile board overflows the viewport');
  if (errors.length) throw new Error(`Browser exceptions: ${errors.join('; ')}`);
} finally {
  mkdirSync('.runtime', { recursive: true });
  writeFileSync('.runtime/ui-check.json', JSON.stringify({ errors, samples }, null, 2));
  await browser.close();
}
console.log(`Verified ${Object.keys(samples).length} browser views. See .runtime/ui-check.json.`);
