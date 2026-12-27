// node art/splats4d/scripts/test.mjs — receta reproducible, vuelta cerrada, valores finitos y nada de azar del navegador.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildScene, cameraAt, PALETTES, recipe, splatAt, toPly } from '../src/scene.js';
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
assert.equal(Object.keys(PALETTES).length, 4); assert.equal(recipe({ splat_count: 9e9, anisotropy: 99 }).splat_count, 250000); console.log('splats4d: ok');
