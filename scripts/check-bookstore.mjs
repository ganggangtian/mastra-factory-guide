import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const site = new URL(process.argv[2] ?? 'https://ganggangtian.github.io/mastra-factory-bookstore-demo/');
const browser = await chromium.launch({
  executablePath: process.env.FACTORY_BROWSER_PATH || undefined,
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
mkdirSync('.runtime', { recursive: true });

const guideSite = new URL(process.argv[3] ?? 'https://ganggangtian.github.io/mastra-factory-guide/');
async function open(relative, origin = site) {
  const response = await page.goto(new URL(relative, origin).href, { waitUntil: 'domcontentloaded', timeout: 15000 });
  assert.equal(response.status(), 200);
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'mobile overflow');
}

try {
  await open('./');
  const category = page.getByLabel('书目分类');
  const query = page.getByLabel('书名关键词');
  const rows = page.locator('#books li');
  await category.selectOption('科普');
  assert.deepEqual(await rows.locator('h3').allTextContents(), ['时间简史']);
  await query.fill('三体');
  assert.equal(await rows.count(), 0);
  await category.selectOption('小说');
  assert.deepEqual(await rows.locator('h3').allTextContents(), ['三体']);
  await query.clear();
  await category.selectOption('');
  assert.equal(await rows.count(), 3);
  await page.screenshot({ path: '.runtime/bookstore-mobile.png' });

  for (const file of ['./', 'manual.html']) {
    await open(file, guideSite);
    assert.ok(await page.locator('article h2').count() >= 7);
    await page.getByRole('navigation', { name: '本页目录' }).getByRole('link').first().click();
    assert.match(new URL(page.url()).hash, /^#section-\d+/);
  }
  await page.getByRole('navigation', { name: '文档' }).getByRole('link', { name: '功能与场景' }).click();
  await page.getByRole('heading', { level: 1, name: 'Mastra Factory 功能与场景指南' }).waitFor();
  await page.screenshot({ path: '.runtime/handbook-mobile.png' });
  assert.deepEqual(errors, []);
  console.log('Published bookstore filters and both mobile handbooks passed.');
} finally {
  await browser.close();
}
