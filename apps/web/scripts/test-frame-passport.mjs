// Pruebas del plano Spilhaus del Ojo Polar y de las reglas del pasaporte de campo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { buildSpilhaus, POLAR } = await import('../src/lib/living/frame.ts');
const { stampsFrom, validOrcid, sign, verify, newKey } = await import('../src/lib/passport.ts');

const raw = readFileSync(new URL('../public/data/science/spilhaus_full_nav.bin', import.meta.url));
const f = buildSpilhaus(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2));
// 1. Referencias de PROJ 9.8.1 (EPSG:4326 -> ESRI:54099).
for (const [lon, lat, x, y] of [[0, -90, -166880, -3341388], [-60, -62, -2628283, -5122211], [-74.07, 4.61, -15354376, 3100023]]) { const p = f.forward(lon, lat); assert.ok(Math.hypot(p[0] - x, p[1] - y) < 1500, `${lon},${lat}: ${p}`); }
// 2. Ida y vuelta en todo el globo, y norte coherente con el plano.
const km = (a, b) => 111.2 * Math.hypot((((a[0] - b[0] + 540) % 360) - 180) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]);
for (let lat = -88; lat <= 70; lat += 11) for (let lon = -175; lon < 180; lon += 25) {
  const p = f.forward(lon, lat); assert.ok(km([lon, lat], f.inverse(...p)) < 1, `ida y vuelta ${lon},${lat}`);
  const q = f.forward(lon, lat + .5), a = f.turn(lon, lat), gap = Math.hypot(q[0] - p[0], q[1] - p[1]); if (gap > 1e6) continue; // borde del cuadrado
  assert.ok(((q[0] - p[0]) * Math.sin(a) + (q[1] - p[1]) * Math.cos(a)) / gap > .99, `norte en ${lon},${lat}`);
}
assert.ok(f.has(0, 0) && !f.has(17e6, 0) && POLAR.has(0, 0) && !POLAR.has(5e6, 0));
// 3. Sellos: solo con GPS del aparato, buena precisión y cerca de una base; uno por lugar y día.
const at = (o) => ({ id: 'a', type: 'x', notes: '', recorded_at: '2027-01-05T10:00:00Z', latitude: -64.7743, longitude: -64.0538, accuracy_m: 12, location_source: 'browser', status: '', ...o });
const palmer = [{ name: 'Palmer', country: 'Estados Unidos', lon: -64.0538, lat: -64.7743 }];
assert.deepEqual(stampsFrom([at({}), at({ id: 'b' })], palmer).map(s => s.place), ['Palmer', 'Al sur de 60° S']);
assert.equal(stampsFrom([at({ location_source: 'manual' }), at({ accuracy_m: 9000 }), at({ latitude: null })], palmer).length, 0);
assert.equal(stampsFrom([at({ latitude: 4.6, longitude: -74.1 })], palmer).length, 0);
assert.ok(validOrcid('0000-0002-1825-0097') && !validOrcid('0000-0002-1825-0098') && !validOrcid('x'));
// 4. Firma: cualquier cambio la invalida.
const signed = JSON.parse(JSON.stringify(await sign({ format: 'olea-pasaporte/1', notice: 'n', holder: { name: 'P', orcid: '', campaign: '' }, stamps: [], records: [at({})], issued: '2027-01-05T11:00:00Z' }, await newKey())));
assert.equal((await verify(signed)).ok, true); signed.passport.holder.name = 'Q'; assert.equal((await verify(signed)).ok, false); assert.equal((await verify({})).ok, false);
// 5. Fotos 360: las ventanas cubren todo el círculo y un objeto partido por el borde se cuenta una vez.
const { countLabels, joinWindows, windowsOf } = await import('../src/lib/detect.ts');
assert.deepEqual(windowsOf(1600, 900), [{ x: 0, width: 1600 }]);
const views = windowsOf(4000, 1000), covered = new Set(); for (const v of views) for (let i = 0; i < v.width; i += 10) covered.add(Math.floor((v.x + i) % 4000 / 10)); assert.equal(covered.size, 400); assert.ok(views.some(v => v.x + v.width > 4000));
const thing = (x, w) => ({ label: 'barco', score: .8, x, y: .4, w, h: .1 }), wrap = joinWindows([{ window: { x: 3500, width: 1000 }, boxes: [thing(.45, .1), thing(.95, .05)] }, { window: { x: 0, width: 1000 }, boxes: [thing(0, .05)] }], 4000);
assert.equal(wrap.length, 1); assert.ok(Math.abs(wrap[0].x - .9875) < 1e-9 && Math.abs(wrap[0].w - .025) < 1e-9);
assert.equal(joinWindows([{ window: { x: 3900, width: 1000 }, boxes: [thing(.2, .1)] }, { window: { x: 0, width: 1000 }, boxes: [thing(.1, .1)] }], 4000).length, 1);
assert.deepEqual(countLabels(['tanque o domo', 'tanque o domo', 'edificio', 'edificio', 'contenedor', 'contenedor', 'muelle', 'vehículo', 'vehículo', 'ave marina', 'ave marina', 'avión', 'avión'].map(label => ({ label }))), ['2 tanques o domos', '2 edificios', '2 contenedores', '1 muelle', '2 vehículos', '2 aves marinas', '2 aviones']);
console.log('frame-passport: ok');
await import('./test-panorama.mjs'); await import('./test-radio.mjs');
