// node art/splats4d/scripts/test.mjs — receta reproducible, vuelta cerrada, valores finitos y nada de azar del navegador.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pick, readCsv } from '../src/expedition.js';
import { locate, buildScene, cameraAt, PALETTES, recipe, splatAt, toPly } from '../src/scene.js';
const url = p => new URL('../' + p, import.meta.url), hash = s => { const h = createHash('sha256'); for (const k of ['pos', 'dir', 'shape', 'color', 'life']) h.update(new Uint8Array(s[k].buffer)); return h.digest('hex'); };
for (const f of ['src/scene.js', 'src/piece.js', 'src/app.js']) assert(!/Math\.random|Date\.now/.test(readFileSync(url(f), 'utf8')), f);
for (const region of ['peninsula', 'ross', 'weddell', 'cap']) {
  const data = JSON.parse(readFileSync(url(`data/${region}.json`), 'utf8')), r = recipe({ region, seed: 7, splat_count: 25000 }), a = buildScene(data, r);
  assert.equal(a.count, 25000); assert.equal(hash(a), hash(buildScene(data, r))); assert.notEqual(hash(a), hash(buildScene(data, { ...r, seed: 8 })));
  for (const k of ['pos', 'dir', 'shape', 'color', 'life']) assert(a[k].every(Number.isFinite), k);
  for (let i = 0; i < a.count; i += 97) { const p = splatAt(a, i, 0, .8), q = splatAt(a, i, 1, .8); for (const k in p) assert(Math.abs(p[k] - q[k]) < 1e-6, 'la vuelta no cierra'); }
  const kinds = [0, 1, 2, 3].map(k => a.shape.filter((v, i) => i % 4 === 3 && v === k).length); assert(kinds.every(n => n > 20), `${region}: ${kinds}`);
  assert(Buffer.from(toPly(a, .5, .8)).equals(Buffer.from(toPly(a, .5, .8))));
  console.log(region, 'relieve/corriente/viento/acento', kinds.join('/'));
}
for (const m of ['exhibition', 'orbit', 'still']) { const a = cameraAt(0, m, true), b = cameraAt(1, m, true); assert(Math.abs(Math.cos(a.az) - Math.cos(b.az)) < 1e-6 && Math.abs(a.el - b.el) < 1e-4 && Math.abs(a.r - b.r) < 1e-3, m); }
const doc = JSON.parse(readFileSync(url('data/expeditions.json'), 'utf8')), read = n => JSON.parse(readFileSync(url(`data/${n}.json`), 'utf8'));
assert.equal(doc.expeditions.length, 12); assert.equal(doc.publications.length, 111);
for (const id of [...doc.expeditions.map(e => e.id), 'todas', 'publicaciones']) {
  const e = pick(doc, id), data = read(e.region), r = recipe({ region: e.region, expedition: id, splat_count: 25000 }), a = buildScene(data, r, e); assert.equal(a.count, 25000, id); assert.equal(hash(a), hash(buildScene(data, r, e)));
  for (const k of ['pos', 'dir', 'shape', 'color', 'life', 'win']) assert(a[k].every(Number.isFinite), `${id} ${k}`);
  for (let i = 0; i < a.count; i += 53) { const p = splatAt(a, i, 0, .8), q = splatAt(a, i, 1, .8); for (const k in p) assert(Math.abs(p[k] - q[k]) < 1e-5, `${id}: la vuelta no cierra`); }
  for (const s of e.stations ?? []) assert(Math.hypot(...locate(data, s.lat, s.lon)) < .86, `${id} ${s.name} fuera de la losa`);
  if (e.wind) assert.equal(e.wind.length, 12); console.log('expedición', id, a.marks, 'marcas');
}
const own = readCsv('nombre;latitud;longitud;fecha\nA;-62,2;-58,9;02/01/2027 08:30\nB;-64,5;-62,3;01/01/2027\nmal;10;20;', 'mia.csv'); assert.deepEqual(own.stations.map(s => s.name), ['B', 'A']); assert.equal(own.skipped, 1); assert.throws(() => readCsv('a,b\n1,2', 'x'));
assert.equal(Object.keys(PALETTES).length, 10); assert.equal(recipe({ splat_count: 9e9, anisotropy: 99 }).splat_count, 250000); console.log('splats4d: ok');
