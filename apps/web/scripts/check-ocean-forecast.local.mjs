// Verificación local de /pronostico con productos reales en public/data/live/ocean/.
//   OLEA_URL=http://localhost:4173/ node apps/web/scripts/check-ocean-forecast.local.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.OLEA_URL || 'http://localhost:4173/';
const index = await fetch(new URL('data/live/ocean/index.json', base)).then(r => {
  assert.ok(r.ok, `index.json HTTP ${r.status}`);
  return r.json();
});
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const res = await page.goto(new URL('pronostico', base).href, { waitUntil: 'domcontentloaded' });
    assert.equal(res.status(), 200);
    await page.getByTestId('ocean-forecast-page').waitFor();
    await page.getByRole('heading', { name: /Navegación/ }).waitFor({ timeout: 15000 });
    const p = index.products;
    if (p['navigation_forecast.json']) assert.ok(await page.getByTestId('drake-windows').locator('tbody tr').count() > 0);
    if (p['sea_level_forecast.json']) assert.ok(await page.getByTestId('sea-level-gauge').count() >= 1);
    if (p['sea_ice_forecast.json']) assert.equal(await page.getByTestId('sea-ice-table').locator('tbody tr').count(), 6);
    if (p['cameras.json']) assert.ok(await page.getByTestId('camera-card').count() >= 1);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.ok(!scroll, `horizontal scroll at ${viewport.width}x${viewport.height}`);
    assert.equal(errors.length, 0, JSON.stringify(errors));
    console.log(`OK ${viewport.width}x${viewport.height}: ${Object.keys(p).length} products rendered`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log('ALL CHECKS PASSED');
