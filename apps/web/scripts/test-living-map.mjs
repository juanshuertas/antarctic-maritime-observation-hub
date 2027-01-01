// Pruebas del Ojo Polar: integración polar, muestreo de área uniforme, escalas y energía del oleaje FFT.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { planeField, advect, tracerAlpha, fibonacciCap } = await import('../src/lib/living/flow.ts');
const { fromPolar, toPolar } = await import('../src/lib/polar-smoc-field.ts');
const { scaleOf } = await import('../src/lib/living/catalog.ts');
const { cascadeBands, cascadeSpectrum } = await import('../src/lib/fluids/ocean-fft.ts');
const { waveSummary, peakAngularFrequency, wavenumberFromOmega } = await import('../src/lib/fluids/ocean-wave-spectrum.ts');

// 1. Un viento zonal de 10 m/s conserva la latitud y la rapidez, también a 88° S.
const zonal = planeField(() => ({ u: 10, v: 0 }), 4_000_000, 50_000), tmp = new Float64Array(2);
for (const lat of [-62, -75]) {
  const p = Float64Array.from(toPolar(0, lat)), start = [...p];
  let path = 0;
  for (let i = 0; i < 200; i++) { const b = [...p]; assert.ok(advect(zonal, p, 600, tmp)); path += Math.hypot(p[0] - b[0], p[1] - b[1]); }
  assert.ok(Math.abs(fromPolar(p[0], p[1])[1] - lat) < 0.05, `deriva de latitud a ${lat}`);
  assert.ok(Math.abs(path / (200 * 600 * 10) - 1) < 0.02, 'rapidez en el plano'); assert.ok(p[0] !== start[0]);
}
const pole = Float64Array.from(toPolar(0, -88));
for (let i = 0; i < 50; i++) { const b = [...pole]; if (!advect(zonal, pole, 600, tmp)) break; assert.ok(Math.hypot(pole[0] - b[0], pole[1] - b[1]) <= 6000 * 1.001, 'sin aceleración junto al polo'); }
// 2. Sin dato no hay flujo.
assert.equal(advect(planeField(() => null, 1e6, 5e4), Float64Array.from([1e5, 1e5]), 1, tmp), false);
// 3. Fundido.
assert.equal(tracerAlpha(0, 100, 0, 1e6, 1e5), 0); assert.equal(tracerAlpha(100, 100, 0, 1e6, 1e5), 0); assert.equal(tracerAlpha(50, 100, 1e6, 1e6, 1e5), 0); assert.equal(tracerAlpha(50, 100, 0, 1e6, 1e5), 1);
// 4. Densidad de área uniforme: mitad del área del casquete, mitad de los puntos.
const cap = fibonacciCap(4000, -60), half = Math.asin((-1 + Math.sin(-Math.PI / 3)) / 2) * 180 / Math.PI;
assert.ok(cap.every(([, lat]) => lat <= -60)); assert.ok(Math.abs(cap.filter(([, lat]) => lat < half).length / 4000 - .5) < .01);
// 5. Escalas.
assert.equal(scaleOf({ lo: 0, hi: 100 }, 50), .5); assert.equal(scaleOf({ lo: 1, hi: 100, log: true }, 10), .5); assert.equal(scaleOf({ lo: 0, hi: 1 }, 9), 1);
// 6. Las tres cascadas suman la energía del espectro (±8 %).
for (const [windSpeed, km] of [[8, 200], [18, 600], [28, 800]]) {
  const sea = { windSpeed, fetch: km * 1000, depth: 3000, iceFraction: 0, spread: 1, swell: .3, detail: 1, heading: .7 };
  const m0 = cascadeBands(256, wavenumberFromOmega(peakAngularFrequency(windSpeed, km * 1000), 3000)).reduce((s, b) => s + cascadeSpectrum(sea, 256, b.length, b.kMin, b.kMax, b.seed).m0, 0);
  const hs = 4 * Math.sqrt(m0), want = waveSummary(sea).hs; console.log(`viento ${windSpeed} m/s: Hs malla ${hs.toFixed(2)} m, espectro ${want.toFixed(2)} m`);
  assert.ok(Math.abs(hs / want - 1) < .08);
}
console.log('living-map: ok');

// Aviones: se agrupan por cercanía en pantalla sin perder ninguno, y los separados no se juntan.
const { flocks } = await import('../src/lib/living/planes.ts');
const packs = flocks([[0, 0], [5, 3], [-6, -2], [100, 0], [0, 100]].map(at => ({ at })), 40, 24);
assert.deepEqual(packs.map(p => p.all.length), [3, 1, 1]);
assert.deepEqual(packs[0].lead.at, [0, 0]);

// Aviones al norte de 50° S: una marca en el borde por dirección, con todos ellos; los de dentro no cuentan.
const { rimMarks } = await import('../src/lib/living/planes.ts');
const rim = rimMarks([[0, 50], [200, 0], [210, 5], [0, 300], [-250, 1]].map(at => ({ at })), 100, 36);
assert.equal(rim.length, 3);
assert.equal(rim.reduce((n, m) => n + m.all.length, 0), 4);
const east = rim.find(m => m.all.length === 2);
assert.ok(Math.abs(east.angle) < 2 * Math.PI / 36);
console.log('rim-marks: ok');
