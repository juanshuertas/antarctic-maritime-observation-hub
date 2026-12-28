// Prueba el módulo WebAssembly que usa la página /cobertura-ais-radar contra el
// panel SINTÉTICO de paridad (crates/olea-cobertura/tests/fixtures). Los valores
// esperados salen de las funciones del propio cuaderno OLEA de Colab.
// Datos sintéticos de prueba: no son resultados ni se publican.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { analizar_panel, initSync, version_salida } from '../src/wasm/olea-cobertura/olea_cobertura.js';

const raiz = new URL('../../../', import.meta.url);
const fixtures = new URL('crates/olea-cobertura/tests/fixtures/', raiz);
initSync({ module: readFileSync(new URL('apps/web/src/wasm/olea-cobertura/olea_cobertura_bg.wasm', raiz)) });

const panel = readFileSync(new URL('panel_paridad_sintetico.csv', fixtures), 'utf8');
const esperado = JSON.parse(readFileSync(new URL('paridad_esperada.json', fixtures), 'utf8'));
const cerca = (a, b, tol = 5.1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('el módulo declara el formato de salida 1', () => {
  assert.equal(version_salida(), 1);
});

test('cobertura y comparación del verano de desarrollo coinciden con el cuaderno', () => {
  const a = JSON.parse(analizar_panel(panel, '{}', ''));
  assert.equal(a.cobertura_suficiente, true);
  for (const c of a.cobertura) {
    const e = esperado.cobertura[c.verano];
    assert.equal(c.semanas_totales, e.semanas_totales);
    assert.equal(c.celda_semanas_comparables, e.celda_semanas_comparables);
    cerca(c.fraccion_celda_semanas_con_radar, e.fraccion_celda_semanas_con_radar);
  }
  const dev = a.veranos.find(v => v.verano === '2023-24');
  const m = esperado.metricas['0.0|1']['2023-24'];
  cerca(dev.metricas.acuerdo, m['acuerdo AIS-radar (celda-semanas con radar)']);
  cerca(dev.metricas.kappa_cohen, m['kappa de Cohen']);
  assert.equal(dev.metricas.categorias.solo_radar, m['celda-semanas solo radar (sin corroboración AIS)']);
  for (const f of dev.capa.features) {
    assert.equal(f.properties.estado, esperado.estados['2023-24'][f.properties.celda_id], f.properties.celda_id);
  }
});

test('sin el método congelado el verano reservado queda oculto', () => {
  const a = JSON.parse(analizar_panel(panel, '{}', ''));
  const res = a.veranos.find(v => v.verano === '2024-25');
  assert.equal(res.comparacion_visible, false);
  assert.equal(res.metricas, null);
  assert.ok(res.capa.features.every(f => f.properties.estado === undefined));
});

test('un panel sin columnas del cuaderno da un error legible', () => {
  assert.throws(() => analizar_panel('a,b\n1,2\n', '{}', ''), /columna/i);
});
