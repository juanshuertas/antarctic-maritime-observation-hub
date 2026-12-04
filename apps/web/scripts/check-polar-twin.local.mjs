// Local check of the polar digital twin on the 3D globe (IBCSO relief + BedMachine section).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.OLEA_URL || 'http://localhost:4173/';
const shots = process.env.OLEA_SHOTS;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const crashes = [];
    const errors = [];
    page.on('pageerror', e => crashes.push(e.stack || String(e)));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    const response = await page.goto(new URL('observatory/', base).href, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    await page.getByRole('combobox', { name: /^(Proyección|Projection)$/ }).selectOption('globe', { timeout: 30000 });
    const explorer = page.locator('.olea-world-explorer');
    await explorer.waitFor({ state: 'visible', timeout: 60000 });
    await explorer.locator('summary').first().click();
    const twin = explorer.locator('.olea-world-twin');
    await twin.locator('summary').click();

    await twin.locator('[data-twin-preset]').selectOption('ross');
    const caption = twin.locator('[data-twin-caption]');
    await page.waitForFunction(() => /hielo flotante [1-9]/.test(document.querySelector('[data-twin-caption]')?.textContent || ''),
      null, { timeout: 60000 });
    const text = await caption.innerText();
    assert.match(text, /océano abierto [1-9]/, text);
    assert.match(text, /hielo apoyado [1-9]/, text);
    assert.match(await twin.locator('[data-twin-section-status]').innerText(),
      /Muestras cada 3,54 km en este corte · malla BedMachine de 5 km/);

    await twin.locator('[data-twin-relief]').check();
    await page.waitForFunction(() => /al sur de 50° S/.test(document.querySelector('[data-twin-relief-status]')?.textContent || ''),
      null, { timeout: 60000 });
    const exaggeration = await page.evaluate(() => document.querySelector('[data-twin-exag]')?.disabled === false);
    assert.ok(exaggeration, 'exaggeration slider enabled');
    await page.waitForTimeout(6000);
    if (shots) {
      await page.screenshot({ path: `${shots}/polar-twin-${viewport.width}.png` });
      await twin.screenshot({ path: `${shots}/polar-twin-panel-${viewport.width}.png` });
    }
    await twin.locator('[data-twin-relief]').uncheck();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    assert.ok(!scroll, 'horizontal scroll');
    assert.deepEqual(crashes, [], 'uncaught exceptions');
    const twinErrors = errors.filter(e => /IBCSO|BedMachine|polar_twin|SHA-256|DecompressionStream|CustomHeightmap/i.test(e));
    assert.deepEqual(twinErrors, [], 'polar twin console errors');
    console.log(`OK ${viewport.width}x${viewport.height}: ${text}`);
    if (errors.length) console.log('Other console errors (diagnosis):', JSON.stringify(errors.slice(0, 8)));
    await page.close();
  }
  console.log('ALL CHECKS PASSED');
} finally {
  await browser.close();
}
