import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const exe = process.env.CHROMIUM_EXECUTABLE;
const browser = await chromium.launch({
  executablePath: exe,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.goto(process.env.OLEA_URL || 'http://127.0.0.1:5174/observatory?z=2.2&c=-65%2C-62', { waitUntil: 'domcontentloaded' });
    const open = page.getByRole('button', { name: 'Atlas de observación polar', exact: true });
    await open.click({ timeout: 25000 });
    const panel = page.getByRole('complementary', { name: 'Atlas de observación polar' });
    await panel.getByRole('heading', { name: 'Casey', exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Ficha siguiente' }).click();
    await panel.getByRole('heading', { name: 'Davis', exact: true }).waitFor();
    assert.equal(await panel.getByRole('link', { name: /Abrir webcam oficial/ }).getAttribute('href'),
      'https://www.antarctica.gov.au/antarctic-operations/webcams/davis/');
    await panel.getByRole('button', { name: 'Guardar en favoritos' }).click();
    await panel.getByRole('button', { name: 'Favoritos', exact: true }).click();
    await panel.getByRole('heading', { name: 'Davis', exact: true }).waitFor();
    assert.match(await panel.innerText(), /1\s*\/\s*1/);
    const box = await panel.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1);
    await panel.getByRole('button', { name: 'Catálogo' }).click();
    await panel.getByRole('textbox').fill('Camara antartic');
    await panel.getByRole('heading', { name: /Cámara/ }).waitFor();
    await panel.getByRole('button', { name: 'Centrar en mapa' }).click();
    assert.equal(await page.getByRole('combobox', { name: /Proyección|Projection/ }).inputValue(), 'classic');
    await page.waitForFunction(() => {
      const map = window.__wodEngine?.map ?? window.__amohHeatRuntimeMap ?? window.__map;
      const c = map?.getCenter();
      if (!window.__amohOleaNativeLayers?.olea_visual_coverage) return false;
      return !!c && Math.abs(c.lng + 59.919344) < .08 && Math.abs(c.lat + 62.593858) < .08;
    });
    await panel.getByRole('button', { name: 'Cerrar atlas' }).click();
    await panel.waitFor({ state: 'hidden' });
    await page.close();
    console.log(`Atlas polar verificado a ${width}px`);
  }
} finally { await browser.close(); }
