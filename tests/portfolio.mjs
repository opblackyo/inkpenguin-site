import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { projects } from '../src/projects-data.js';

const server = await preview({ preview: { port: 4173, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const output = resolve('.artifacts/portfolio');
await mkdir(output, { recursive: true });
const errors = [], failedAssets = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('localhost:4173') && response.status() >= 400) failedAssets.push(response.url()); });
  await page.goto('http://localhost:4173');
  await page.locator('#works .work-card').last().click();
  await page.waitForURL('**/projects/');
  assert.equal(await page.locator('.project-card').count(), projects.length);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, 'catalog-light.png'), fullPage: true });
  await page.selectOption('#project-visibility', 'private');
  assert.equal(await page.locator('.project-card:visible').count(), 5);
  await page.selectOption('#project-category', 'games');
  assert.equal(await page.locator('.project-card:visible').count(), 1);
  await page.reload();
  assert.equal(await page.locator('.project-card:visible').count(), 1);
  await page.locator('.project-card:visible').click();
  await page.waitForURL('**/projects/one-game-block/');
  assert.equal(await page.locator('h1').textContent(), 'OneGameBlock');
  assert.equal(await page.locator('.project-sources a').count(), 0);
  assert.ok(await page.locator('.private-notice').isVisible());
  await page.goBack();
  assert.equal(await page.locator('.project-card:visible').count(), 1);
  await page.locator('button[type=reset]').click();
  assert.equal(await page.locator('.project-card:visible').count(), 15);
  await page.fill('#project-search', 'zzzz沒有此作品');
  assert.ok(await page.locator('.catalog-empty').isVisible());
  await page.locator('[data-clear-filters]').click();
  await page.fill('#project-search', 'DQN');
  assert.equal(await page.locator('.project-card:visible').count(), 1);
  await page.locator('button[type=reset]').click();
  await page.locator('#themeToggle').click();
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  await page.screenshot({ path: resolve(output, 'catalog-dark.png'), fullPage: true });
  for (const project of projects) {
    const response = await page.goto(`http://localhost:4173/projects/${project.id}/`);
    assert.equal(response.status(), 200);
    assert.equal(await page.locator('h1').textContent(), project.title);
    assert.equal(await page.locator('.project-body li').count(), project.features.length);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), `https://www.inkpenguin.com/projects/${project.id}/`);
    assert.equal(await page.locator('.project-sources a').count(), project.repos.length);
    const html = await readFile(resolve('dist/projects', project.id, 'index.html'), 'utf8');
    assert.ok(html.includes(project.title), 'detail text must be in static HTML, not require JS');
    for (const secretMarker of ['PRIVATE REPO:', 'H:\\github', 'MONGO_URI', 'BINANCE_API_SECRET', 'private-repository-review', 'aihandoff', 'ProjectGuardrails']) {
      assert.ok(!html.includes(secretMarker), `must not publish internal audit material: ${secretMarker}`);
    }
  }
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['projects/', 'projects/pa-sop/', 'projects/localalpha/', 'projects/delivery-platform/']) {
      await page.goto(`http://localhost:4173/${path}`, { waitUntil: 'networkidle' });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow: ${width} ${path}`);
      const overflow = await page.evaluate(() => [...document.querySelectorAll('h1,.project-meta,.project-card,.catalog-tools')].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.className));
      assert.deepEqual(overflow, [], `inner overflow: ${width} ${path}`);
    }
    if (width === 390) await page.screenshot({ path: resolve(output, 'detail-mobile.png'), fullPage: true });
    await page.locator('.nav__toggle').click();
    assert.equal(await page.locator('main').evaluate(el => el.inert), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('main').evaluate(el => el.inert), false);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('http://localhost:4173/projects/pa-sop/');
  await page.screenshot({ path: resolve(output, 'detail-desktop.png'), fullPage: true });
  const noJS = await browser.newPage({ javaScriptEnabled: false });
  await noJS.goto('http://localhost:4173/projects/');
  assert.equal(await noJS.locator('.project-card').count(), 15);
  await noJS.locator('.project-card').first().click();
  assert.equal(await noJS.locator('h1').textContent(), 'PA-SOP');
  await noJS.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(failedAssets, []);
  console.log(JSON.stringify({ projects: projects.length, privateSummaries: 5, responsiveWidths: [320, 390, 768], staticHTML: true, filterAndNavigation: true, noJavaScriptNavigation: true, errors, failedAssets }, null, 2));
} finally { await browser.close(); server.httpServer.close(); }
