import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';

const root = resolve('.');
const output = resolve('.artifacts/transition-review');
await mkdir(output, { recursive: true });
const original = Object.fromEntries(['index.html', 'style.css', 'script.js'].map(file =>
  [file, execFileSync('git', ['show', `d26265b:${file}`])]));
const oldServer = createServer(async (request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1) || 'index.html';
  const file = resolve(root, name);
  if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try {
    const data = original[name] || await readFile(file);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
    response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    response.end(data);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => oldServer.listen(4181, '127.0.0.1', resolve));
const currentServer = await preview({ preview: { port: 4173, strictPort: true } });
const browser = await chromium.launch({ channel: 'chrome' });
const report = { timingCaveat: 'Headless callback costs are diagnostics, not real-display FPS or proof of perceived smoothness.' };
try {
  for (const version of ['original', 'current']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: output, size: { width: 1280, height: 800 } } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window);
      window.__costs = [];
      window.requestAnimationFrame = callback => raf(time => {
        const start = performance.now();
        callback(window.__time ?? time);
        window.__costs.push(performance.now() - start);
      });
    });
    await page.goto(`http://127.0.0.1:${version === 'original' ? 4181 : 4173}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    report[version] = { errors, runs: [] };
    for (const section of ['hero', 'about']) {
      await page.locator(section === 'hero' ? '.hero' : '#about').evaluate(element => scrollTo({ top: element.offsetTop - 100, behavior: 'instant' }));
      await page.waitForTimeout(1800);
      for (const target of ['dark', 'light']) {
        await page.evaluate(() => { window.__costs = []; document.querySelector('#themeToggle').click(); });
        await page.waitForTimeout(1250);
        const costs = await page.evaluate(() => window.__costs);
        costs.sort((a, b) => a - b);
        report[version].runs.push({ section, target, callbacks: costs.length,
          callbackP95Ms: costs[Math.floor(costs.length * .95)], callbackMaxMs: costs.at(-1) });
        await page.screenshot({ path: resolve(output, `${version}-${section}-${target}.png`) });
      }
    }
    if (version === 'current') {
      report.cleanupPixels = {};
      for (const section of ['hero', 'about']) {
        await page.locator(section === 'hero' ? '.hero' : '#about').evaluate(element => scrollTo({ top: element.offsetTop - 100, behavior: 'instant' }));
        await page.waitForTimeout(1800);
        for (const target of ['dark', 'light']) {
          await page.evaluate(() => {
            document.querySelector('#themeToggle').click();
            window.__time = performance.now() + 955;
          });
          await page.waitForTimeout(500);
          const before = (await page.screenshot({ path: resolve(output, `before-cleanup-${section}-${target}.png`) })).toString('base64');
          if (section === 'about') {
            const stroke = await page.locator('.brush-line').evaluate(element => getComputedStyle(element).stroke);
            assert.equal(stroke, target === 'dark' ? 'rgb(201, 167, 101)' : 'rgb(22, 19, 15)');
          }
          await page.evaluate(() => { window.__time += 30; });
          await page.waitForTimeout(500);
          assert.equal(await page.locator('.portrait-transition').count(), 0);
          const after = (await page.screenshot({ path: resolve(output, `after-cleanup-${section}-${target}.png`) })).toString('base64');
          const delta = await page.evaluate(async ([before, after]) => {
            const decode = async data => {
              const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
              const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
              const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
              return context.getImageData(0, 0, image.width, image.height).data;
            };
            const a = await decode(before), b = await decode(after);
            let changed = 0, total = 0;
            for (let i = 0; i < a.length; i += 4) {
              const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
              total += d; if (d > 30) changed++;
            }
            return { changedPixels: changed, meanChannelDifference: total / (a.length / 4 * 3) };
          }, [before, after]);
          report.cleanupPixels[`${section}-${target}`] = delta;
          assert.ok(delta.changedPixels < 100, `cleanup changes visible pixels: ${section} ${target} ${JSON.stringify(delta)}`);
          await page.evaluate(() => { window.__time = null; });
        }
      }
    }
    assert.deepEqual(errors, []);
    const video = page.video();
    await context.close();
    await video.saveAs(resolve(output, `${version}.webm`));
  }
  await writeFile(resolve(output, 'results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  currentServer.httpServer.close();
  oldServer.close();
}
