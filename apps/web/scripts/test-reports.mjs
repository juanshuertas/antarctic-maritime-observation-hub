// Pruebas del Centro de Reportes: geodesia, huella, zonas y exportaciones.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } },
  load(url, c, next) { const r = next(url, c); if (url.endsWith('.ts')) r.source = String(r.source).replaceAll('import.meta.env', "({ BASE_URL: '/' })"); return r; } });
const { geodesic, sha256 } = await import('../src/lib/reports/geodesy.ts');
const { AREAS, buildReport, inside, looksSecret, reportCsv, reportHtml, reportJson } = await import('../src/lib/reports/build.ts');
const { toPolar } = await import('../src/lib/polar-smoc-field.ts');

// Ejemplo publicado de Vincenty (Geoscience Australia): 54 972,271 m
assert.ok(Math.abs(geodesic([144 + 25 / 60 + 29.5244 / 3600, -(37 + 57 / 60 + 3.7203 / 3600)], [143 + 55 / 60 + 35.3839 / 3600, -(37 + 39 / 60 + 10.1561 / 3600)]) - 54972.271) < .01);
for (const t of ['', 'abc', 'ñandú 60° S', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(5000)]) assert.equal(sha256(t), createHash('sha256').update(t).digest('hex'));
const area = id => AREAS.find(a => a.id === id);
assert.ok(inside(area('peninsula').ring, -60.4, -62.65)); assert.ok(!inside(area('peninsula').ring, 166.7, -77.8)); assert.ok(inside(area('ross').ring, 166.7, -77.8)); assert.ok(inside(area('ross').ring, -170, -75));
assert.ok(inside(area('weddell').ring, -40, -70)); assert.ok(inside(area('treaty').ring, 100, -89)); assert.ok(!inside(area('treaty').ring, 100, -59));
const point = (lon, lat, props) => { const [x, y] = toPolar(lon, lat); return { lon, lat, x, y, props }; };
const layer = { id: 'a', es: 'Capa A', en: 'A', group: 'x', file: 'a.geojson', kind: 'observación', how: 'glyph', value: 'v', unit: 'm', feed: 'copia con fecha', scale: 'posiciones individuales', sha256: 'f'.repeat(64) };
const scene = { kind: 'operational', area: area('peninsula'), institution: 'Prueba <b>', author: '', catalog: { layers: [layer], not_drawn: [] }, on: ['a'], times: {}, status: {}, tracks: [], feeds: [], conditions: [], image: '', query: '', layerId: 'a',
  loaded: new Map([['a', { layer, shapes: [], rows: [point(-60, -62, { v: 1 }), point(-61, -63, { v: 3, n: '=1+1' }), point(170, -75, { v: 99 })] }]]) };
const built = buildReport(scene), l = built.report.layers[0];
assert.deepEqual([l.count, l.min, l.max, l.mean], [2, 1, 3, 2], 'solo cuenta lo que cae en la zona');
const saved = JSON.parse(reportJson(built.report)), { checksum, ...body } = saved;
assert.equal(createHash('sha256').update(JSON.stringify(body, null, 1)).digest('hex'), checksum.value, 'la huella se puede comprobar fuera');
{ const like = 'AIza' + 'iMayaqSj0123456789abcdefghijkl'; assert.ok(looksSecret(`x ${like}`)); assert.ok(!looksSecret(`<img src="data:image/webp;base64,AAAA${like}">`), 'una foto no es una clave'); }
const page = reportHtml(scene, built, checksum.value);
assert.ok(page.includes('Prueba &lt;b&gt;') && page.includes('No apto para navegación directa') && !/https?:\/\/[^"]*\.(js|css)/.test(page), 'página autónoma y sin inyección');
const data = { ...scene, kind: 'data' }; assert.ok(reportCsv(data, buildReport(data)).includes("'=1+1"), 'sin fórmulas en el CSV');
assert.ok(looksSecret('TOKEN_GFW=abcdefghijklmnop')); assert.ok(!looksSecret('Falta TOKEN_GFW en el entorno'));
console.log('reports: ok');
{ // El centro abre con cualquier tema. Una revista nueva sin ángulo propio lo dejó en blanco una vez.
  const { angleOf } = await import('../src/lib/reports/trends.ts'), { TOPICS12, ALIAS } = await import('../src/lib/reports/edition.ts'), { VISIONS } = await import('../src/lib/reports/magazine.ts'), back = Object.fromEntries(Object.entries(ALIAS).map(([a, b]) => [b, a]));
  for (const id of [...TOPICS12, ...VISIONS].flatMap(t => [t.id, back[t.id] ?? t.id])) { const a = angleOf(id); assert.ok(a && Array.isArray(a.series) && Array.isArray(a.asks) && a.next.length, `el tema ${id} abre`); }
}
