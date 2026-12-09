import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.OLEA_URL || 'http://127.0.0.1:43974/';
const { layers, repositories } = JSON.parse(await readFile(
  new URL('../src/lib/polar-research-products.json', import.meta.url), 'utf8',
));
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(new URL('observatory/?z=3&c=-67%2C-72', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__amohHeatRuntimeMap?.isStyleLoaded());
  const openButtons = page.getByTitle('Abrir Catálogo de Capas').filter({ visible: true });
  await openButtons.last().click();
  const library = page.getByRole('dialog', { name: 'Biblioteca Jerárquica de Capas Antárticas' });
  if (!await library.isVisible()) await openButtons.last().click();
  const search = library.getByPlaceholder(/Buscar capas/);

  for (const { name, url } of repositories) {
    await search.fill(name);
    const link = library.getByRole('link', { name, exact: true });
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), url);
  }

  const manifest = await (await page.request.get(new URL('data/science/scientific_products.json', base).href)).json();
  for (const { id, label, count, palette } of layers) {
    await search.fill(label);
    const card = library.getByText(label, { exact: true })
      .locator('xpath=ancestor::div[.//button[@title="Activar Capa"]][1]').first();
    const file = `${id}.geojson`;
    const pending = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/science/${file}`));
    await card.getByTitle('Activar Capa', { exact: true }).click();
    const response = await pending;
    assert.equal(response.status(), 200, id);
    const body = await response.body();
    assert.equal(createHash('sha256').update(body).digest('hex'), manifest[file].sha256, id);
    assert.equal(JSON.parse(body).features.length, count, id);
    const mapLayerId = `amoh-layer-${id}`;
    await page.waitForFunction((layerId) => window.__amohHeatRuntimeMap?.getLayer(layerId), mapLayerId);
    const rendered = await page.evaluate((layerId) => {
      const map = window.__amohHeatRuntimeMap;
      const { type } = map.getLayer(layerId);
      return {
        type,
        radius: type === 'circle' ? map.getPaintProperty(layerId, 'circle-radius') : null,
        glow: Boolean(map.getLayer(`${layerId}-glow`)),
        symbol: Boolean(map.getLayer(`${layerId}-symbol`)),
      };
    }, mapLayerId);
    assert.equal(rendered.type, palette.length ? 'circle' : 'line', id);
    if (palette.length) {
      assert.deepEqual(rendered.radius, ['interpolate', ['linear'], ['zoom'], 2, 2, 7, 5], id);
      assert.equal(rendered.glow, false, id);
      assert.equal(rendered.symbol, false, id);
    }
  }
  console.log(`Verified ${layers.length} rendered layers and ${repositories.length} pinned GitHub links.`);
} finally {
  await browser.close();
}
