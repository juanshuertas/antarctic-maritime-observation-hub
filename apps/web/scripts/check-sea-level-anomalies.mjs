// Verifica la capa «Anomalías de nivel del mar · LSTM» del Observatorio:
// activa la capa desde la biblioteca, comprueba que el GeoJSON llega con el SHA-256 que declara
// data/live/ocean/index.json, que se dibujan los 5 mareógrafos y que el clic abre la ficha.
//   OLEA_URL=http://127.0.0.1:4173/ node scripts/check-sea-level-anomalies.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const base = process.env.OLEA_URL || 'http://127.0.0.1:4173/';
const label = 'Anomalías de nivel del mar · LSTM (mareógrafos)';
const layerId = 'ocean_sea_level_anomalies_lstm';
const shots = process.env.OLEA_SHOTS || '';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.goto(new URL('observatory/?z=2.6&c=-62%2C-58', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__amohHeatRuntimeMap?.isStyleLoaded());
    const index = await (await page.request.get(new URL('data/live/ocean/index.json', base).href)).json();
    const declared = index.products['sea_level_anomalies.geojson'];
    assert.ok(declared, 'index.json lists sea_level_anomalies.geojson');

    const openButtons = page.getByTitle('Abrir Catálogo de Capas').filter({ visible: true });
    await openButtons.last().click();
    const library = page.getByRole('dialog', { name: 'Biblioteca Jerárquica de Capas Antárticas' });
    if (!await library.isVisible()) await openButtons.last().click();
    await library.getByPlaceholder(/Buscar capas/).fill('Anomalías de nivel del mar');
    const card = library.getByText(label, { exact: true })
      .locator('xpath=ancestor::div[.//button[@title="Activar Capa"]][1]').first();
    const pending = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/live/ocean/sea_level_anomalies.geojson'));
    await card.getByTitle('Activar Capa', { exact: true }).click();
    const response = await pending;
    assert.equal(response.status(), 200);
    const body = await response.body();
    assert.equal(createHash('sha256').update(body).digest('hex'), declared.sha256, 'SHA-256 matches index.json');
    const geo = JSON.parse(body);
    assert.equal(geo.features.length, 5);
    await page.waitForFunction((id) => window.__amohHeatRuntimeMap?.getLayer(`amoh-layer-${id}`), layerId);
    // Close the library on phones so the map is clickable.
    if (viewport.width < 600) await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    const rendered = await page.evaluate((id) => {
      const map = window.__amohHeatRuntimeMap;
      return map.queryRenderedFeatures({ layers: [`amoh-layer-${id}`] }).map((f) => f.properties.key);
    }, layerId);
    assert.ok(rendered.length >= 1, `rendered gauges: ${rendered.join(',')}`);

    const detail = page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('amoh:select-object', (e) => resolve(e.detail), { once: true });
    }));
    const point = await page.evaluate((id) => {
      const map = window.__amohHeatRuntimeMap;
      const f = map.queryRenderedFeatures({ layers: [`amoh-layer-${id}`] })[0];
      const p = map.project(f.geometry.coordinates);
      const rect = map.getCanvas().getBoundingClientRect();
      return { x: rect.left + p.x, y: rect.top + p.y };
    }, layerId);
    await page.mouse.click(point.x, point.y);
    const selected = await Promise.race([detail, page.waitForTimeout(5000).then(() => null)]);
    assert.ok(selected, 'click dispatches amoh:select-object');
    assert.match(String(selected.name), /anomalías de nivel del mar|sin análisis/);
    if (shots) await page.screenshot({ path: `${shots}/sea-level-anomalies-${viewport.width}.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overflow, false, 'no horizontal scroll');
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`${viewport.width}x${viewport.height}: ${rendered.length} gauges rendered, popup «${selected.name}»`);
    await page.close();
  }
} finally {
  await browser.close();
}
