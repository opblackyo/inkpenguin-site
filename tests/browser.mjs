import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4173, strictPort: true } });
const browser = await chromium.launch(process.env.TEST_BROWSER_PATH
  ? { executablePath: process.env.TEST_BROWSER_PATH }
  : { channel: 'chrome' });
const output = new URL('../.artifacts/', import.meta.url);
await mkdir(output, { recursive: true });
const errors = [];
const report = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__frames = 0;
    window.__frameTimes = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(time => {
      window.__frames++; window.__frameTimes.push(time);
      callback(window.__forcedInkTime ?? time);
    });
  });
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: new URL('desktop-light.png', output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
  for (const target of ['dark', 'light']) {
    await page.evaluate(() => document.querySelector('#themeToggle').click());
    await page.waitForTimeout(150);
    const initial = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
      const canvas = document.querySelector('.theme-ink-canvas');
      const context = canvas.getContext('webgl');
      const pixel = (x, y) => {
        const data = new Uint8Array(4);
        context.readPixels(x, y, 1, 1, context.RGBA, context.UNSIGNED_BYTE, data);
        return [...data];
      };
      resolve({
        center: pixel(canvas.width >> 1, canvas.height >> 1),
        corner: pixel(0, 0),
        frame: !!document.querySelector('.portrait-transition'),
        pointerEvents: getComputedStyle(canvas).pointerEvents,
        bambooBlend: getComputedStyle(document.querySelector('.corner--bl')).mixBlendMode,
        bambooOpacity: getComputedStyle(document.querySelector('.corner--bl')).opacity,
      });
    })));
    assert.equal(initial.corner[3], 255);
    assert.ok(target === 'dark' ? initial.corner[0] > 230 : initial.corner[0] < 40, 'untouched corners retain the old background');
    assert.equal(initial.center[3], 255, 'ink starts at the center');
    assert.ok(target === 'dark' ? initial.center[0] < 40 : initial.center[0] > 230);
    assert.equal(initial.pointerEvents, 'none');
    assert.ok(initial.frame);
    assert.equal(initial.bambooBlend, 'difference');
    assert.ok(Number(initial.bambooOpacity) > 0.3);
    await page.screenshot({ path: new URL(`theme-${target}-mid.png`, output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
    await page.waitForFunction(target => document.documentElement.dataset.theme === target && !document.documentElement.classList.contains('theme-ink-active'), target);
    assert.equal(await page.locator('.portrait-transition').count(), 0);
    assert.equal(await page.locator('#portrait-ink-mask').count(), 0);
    assert.equal(await page.locator('[data-ink-theme]').count(), 0);
    report[target] = initial;
  }

  // Freeze the JS animation clock, not the browser/GPU, to inspect its middle.
  // Pixel comparisons ensure bamboo really remains visible, not merely mounted.
  report.bambooContrast = {};
  for (const target of ['dark', 'light']) {
    const start = await page.evaluate(() => {
      const start = performance.now();
      window.__forcedInkTime = start + 960 * 0.2;
      document.querySelector('#themeToggle').click();
      return start;
    });
    for (const phase of [0.2, 0.5, 0.8]) {
      await page.evaluate(time => { window.__forcedInkTime = time; }, start + 960 * phase);
      await page.waitForTimeout(50);
      const shot = await page.screenshot({ path: new URL(`ink-${target}-${phase}.png`, output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
      if (phase === 0.5) {
        const framePixel = await page.evaluate(async data => {
          const img = new Image(); img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
          const context = canvas.getContext('2d'); context.drawImage(img, 0, 0);
          const rect = document.querySelector('.ink-portrait--art').getBoundingClientRect();
          return [...context.getImageData(rect.left + 30, rect.top + 30, 1, 1).data];
        }, shot.toString('base64'));
        assert.ok(target === 'dark' ? framePixel[0] < 100 : framePixel[0] > 180, `frame must already be locally dyed: ${target} ${framePixel}`);
        report[`${target}FramePixel`] = framePixel;
      }
      // Exclude the CTA: its CSS color transition must not count as bamboo.
      const clip = { x: 0, y: 700, width: 90, height: 100 };
      const visible = (await page.screenshot({ clip })).toString('base64');
      await page.locator('.corner--bl').evaluate(element => { element.style.visibility = 'hidden'; });
      const hidden = (await page.screenshot({ clip })).toString('base64');
      await page.locator('.corner--bl').evaluate(element => { element.style.visibility = ''; });
      const contrast = await page.evaluate(async ([visible, hidden]) => {
        const decode = async data => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width; canvas.height = img.height;
          const context = canvas.getContext('2d');
          context.drawImage(img, 0, 0);
          return context.getImageData(0, 0, img.width, img.height).data;
        };
        const a = await decode(visible), b = await decode(hidden);
        let pixels = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) pixels++;
        }
        return pixels;
      }, [visible, hidden]);
      assert.ok(contrast > 150, `bamboo contrast at ${target} ${phase}: ${contrast}`);
      report.bambooContrast[`${target}-${phase}`] = contrast;
    }
    await page.evaluate(() => { window.__forcedInkTime = null; });
    await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  }

  // The About divider must not wait for cleanup to acquire the new ink color.
  await page.locator('#about').evaluate(element => scrollTo({ top: element.offsetTop - 100, behavior: 'instant' }));
  await page.waitForTimeout(1800);
  for (const target of ['dark', 'light']) {
    await page.evaluate(() => document.querySelector('#themeToggle').click());
    const stroke = await page.locator('.brush-line').evaluate(element => getComputedStyle(element).stroke);
    assert.equal(stroke, target === 'dark' ? 'rgb(201, 167, 101)' : 'rgb(22, 19, 15)');
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('theme-ink-active')));
    await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));

  // Real scrolling must update underneath the live background animation.
  await page.evaluate(() => document.querySelector('#themeToggle').click());
  await page.waitForTimeout(100);
  await page.mouse.wheel(0, 420);
  await page.waitForTimeout(100);
  assert.ok(await page.evaluate(() => scrollY > 0));
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: new URL('desktop-dark.png', output).pathname.replace(/^\/(?=[A-Z]:)/, '') });

  // Interrupting a transition must clean up its previous frame copy.
  await page.evaluate(() => document.querySelector('#themeToggle').click());
  await page.waitForTimeout(100);
  await page.evaluate(() => document.querySelector('#themeToggle').click());
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  assert.equal(await page.locator('.theme-ink-canvas').count(), 1);
  assert.equal(await page.locator('.portrait-transition').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');

  await page.mouse.click(700, 150);
  assert.equal(await page.locator('.click-ink').count(), 1);
  await page.waitForTimeout(1050);
  assert.equal(await page.locator('.click-ink').count(), 0);
  await page.mouse.move(350, 350);
  await page.waitForTimeout(650);
  const before = await page.evaluate(() => window.__frames);
  await page.waitForTimeout(300);
  report.idleFrames = await page.evaluate(before => window.__frames - before, before);
  assert.equal(report.idleFrames, 0, 'the cursor must stop requesting frames at rest');
  await page.evaluate(() => { window.__frameTimes = []; document.querySelector('#themeToggle').click(); });
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-ink-active'));
  report.frameTiming = await page.evaluate(() => {
    const times = [...new Set(window.__frameTimes)];
    const intervals = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
    return { frames: times.length, medianMs: intervals[Math.floor(intervals.length * 0.5)],
      p95Ms: intervals[Math.floor(intervals.length * 0.95)], over33Ms: intervals.filter(interval => interval > 33.5).length };
  });

  await page.locator('#works').evaluate(element => scrollTo({ top: element.offsetTop - 90, behavior: 'instant' }));
  await page.waitForTimeout(850);
  const card = page.locator('.work-card').first();
  await card.hover();
  await page.waitForTimeout(350);
  assert.equal(await card.locator('.wc-ink').evaluate(element => getComputedStyle(element).opacity), '1');
  await page.screenshot({ path: new URL('works.png', output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
  await card.click();
  await page.waitForURL('**/projects/pa-sop/');
  assert.equal(await page.locator('h1').textContent(), 'PA-SOP');
  await page.close();

  for (const width of [320, 390, 768]) {
    const mobile = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    mobile.on('pageerror', error => errors.push(error.message));
    await mobile.goto('http://localhost:4173', { waitUntil: 'networkidle' });
    await mobile.evaluate(() => document.fonts.ready);
    await mobile.waitForTimeout(1000);
    report[`mobile${width}`] = await mobile.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    assert.equal(report[`mobile${width}`].document, width, 'no horizontal page overflow');
    const overflow = await mobile.evaluate(() => [...document.querySelectorAll('main h1, main h2, .research-item, .work-card')]
      .filter(element => element.scrollWidth > element.clientWidth + 2).map(element => element.className));
    assert.deepEqual(overflow, [], `content overflow at ${width}px`);
    const height = await mobile.evaluate(() => document.documentElement.scrollHeight);
    for (let top = 0; top < height; top += 600) {
      await mobile.evaluate(top => scrollTo({ top, behavior: 'instant' }), top);
      await mobile.waitForTimeout(100);
    }
    assert.equal(await mobile.locator('.reveal-pending').count(), 0);
    await mobile.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await mobile.waitForTimeout(750);
    await mobile.screenshot({ path: new URL(`mobile-${width}.png`, output).pathname.replace(/^\/(?=[A-Z]:)/, ''), fullPage: true });
    if (width === 390) {
      await mobile.screenshot({ path: new URL('mobile-hero.png', output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
      await mobile.locator('#about').scrollIntoViewIfNeeded();
      await mobile.waitForTimeout(250);
      await mobile.screenshot({ path: new URL('mobile-about.png', output).pathname.replace(/^\/(?=[A-Z]:)/, '') });
      await mobile.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }
    await mobile.locator('.nav__toggle').click();
    assert.equal(await mobile.locator('main').evaluate(element => element.inert), true);
    await mobile.keyboard.press('Escape');
    assert.equal(await mobile.locator('.nav__toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(await mobile.locator('main').evaluate(element => element.inert), false);
    await mobile.locator('#themeToggle').click();
    await mobile.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await mobile.close();
  }

  const reduced = await browser.newPage({ reducedMotion: 'reduce' });
  await reduced.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  await reduced.locator('#themeToggle').click();
  assert.equal(await reduced.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await reduced.locator('.click-ink').count(), 0);
  assert.ok(await reduced.locator('.theme-ink-canvas').isHidden());
  await reduced.close();
  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl' ? null : getContext.call(this, type, ...args);
    };
  });
  await fallback.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  await fallback.locator('#themeToggle').click();
  assert.equal(await fallback.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.ok(await fallback.locator('.theme-ink-canvas').isHidden());
  await fallback.close();

  const lostContext = await browser.newPage();
  lostContext.on('pageerror', error => errors.push(error.message));
  await lostContext.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  await lostContext.evaluate(() => {
    document.querySelector('#themeToggle').click();
    document.querySelector('.theme-ink-canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext();
  });
  await lostContext.waitForFunction(() => document.documentElement.dataset.theme === 'dark' && !document.documentElement.classList.contains('theme-ink-active'));
  assert.equal(await lostContext.locator('.portrait-transition').count(), 0);
  await lostContext.locator('#themeToggle').click();
  assert.equal(await lostContext.evaluate(() => document.documentElement.dataset.theme), 'light');
  await lostContext.close();
  const noScript = await browser.newPage({ javaScriptEnabled: false });
  await noScript.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  assert.equal(await noScript.locator('.about-title').evaluate(element => getComputedStyle(element).opacity), '1');
  await noScript.close();
  assert.deepEqual(errors, []);
  report.errors = errors;
  await writeFile(new URL('browser-results.json', output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server.httpServer.close();
}
