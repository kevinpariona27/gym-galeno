import assert from 'node:assert/strict';
import test from 'node:test';
import { launchBrowser } from './fixtures/browser-cdp.mjs';

test('clicks an off-screen button when the page does not deliver animation frames', { timeout: 20000 }, async t => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.evaluate(() => {
    document.body.innerHTML = '<div style="height:1800px"></div><button>Click target</button>';
    document.querySelector('button').onclick = () => { document.body.dataset.clicked = 'yes'; };
    globalThis.requestAnimationFrame = () => 1;
  });

  let timer;
  try {
    // This deadline is independent of the locator's own polling loop.
    const watchdog = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Click stalled without animation frames')), 5000);
    });
    await Promise.race([
      page.click({ role: 'button', name: 'Click target' }, { timeout: 1000 }),
      watchdog
    ]);
    assert.equal(await page.evaluate(() => document.body.dataset.clicked), 'yes');
  } finally {
    clearTimeout(timer);
  }
});
