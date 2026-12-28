//   node --experimental-strip-types apps/web/scripts/test-polar-smoc-field.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { toPolar, fromPolar, parsePolarSmoc, samplePolarSmoc } = await import('../src/lib/polar-smoc-field.ts');

// Referencia: pyproj EPSG:4326 -> EPSG:3031.
for (const [lon, lat, x, y] of [[-60, -62.5, -2636473.98, 1522168.96], [0, -71, 0.0, 2082760.11], [120, -66.6, 2231728.59, -1288489.1], [-179, -55, -68429.13, -3920302.23]]) {
  const [px, py] = toPolar(lon, lat);
  const back = fromPolar(x, y);
  assert.ok(Math.abs(back[0] - lon) < 1e-6 && Math.abs(back[1] - lat) < 1e-6, `inversa ${lon},${lat}: ${back}`);
  assert.ok(Math.hypot(px - x, py - y) < 1, `EPSG:3031 ${lon},${lat}: ${px},${py}`);
}
const f = parsePolarSmoc(JSON.parse(readFileSync(new URL('../public/data/science/polar_smoc_currents.json', import.meta.url))));
assert.equal(samplePolarSmoc(f, 0, -90), null, 'polo sur: continente');
assert.equal(samplePolarSmoc(f, 100, -75), null, 'Antártida oriental: continente');
assert.equal(samplePolarSmoc(f, 180, -82), null, 'plataforma de hielo de Ross');
assert.equal(samplePolarSmoc(f, 0, -20), null, 'fuera de la rejilla');
for (const lat of [-55, -60, -65, -70]) assert.ok(samplePolarSmoc(f, 180, lat), `antimeridiano sin dato en ${lat}`);
// La Corriente Circumpolar fluye al este: media zonal positiva entre 58 y 52 S.
let sum = 0, count = 0;
for (let lon = -180; lon < 180; lon += 5) for (let lat = -58; lat <= -52; lat += 2) {
  const s = samplePolarSmoc(f, lon, lat);
  if (s) { sum += s.u; count++; assert.ok(s.speed < 3); }
}
assert.ok(count > 200 && sum / count > 0.03, `ACC u medio ${sum / count} (${count})`);
console.log(`polar-smoc-field: ok, ACC u medio ${(sum / count).toFixed(3)} m/s en ${count} puntos`);
