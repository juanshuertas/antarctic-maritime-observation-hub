// Pruebas del campo de corrientes Spilhaus y de los trazadores (sin navegador).
//   node --experimental-strip-types apps/web/scripts/test-ocean-current-field.mjs
// Los campos analíticos de abajo son solo de prueba del integrador; el producto publicado se
// verifica aparte contra su SHA-256 y contra la física conocida (Corriente Circumpolar).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const {
  parseCurrentField, sampleProjected, sampleReal, advectRK2, CurrentParticles, speedBin, simulatedSecondsPerSecond,
} = await import('../src/lib/ocean-current-field.ts');

const N = 41, HALF = 2_000_000, NODATA = -32768;
function analytic(fn, invalid = () => false) {
  const raw = new Int16Array(4 * N * N);
  const step = 2 * HALF / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = -HALF + i * step, y = -HALF + j * step;
    if (invalid(i, j)) { for (let p = 0; p < 4; p++) raw[p * N * N + k] = NODATA; continue; }
    const [vx, vy, u, v] = fn(x, y);
    [vx, vy, u, v].forEach((value, p) => { raw[p * N * N + k] = Math.round(value * 1000); });
  }
  const meta = { half: HALF, n: N, nodata: NODATA, valid_time_utc: 'test', model: 'test', sample_count: 0, speed_m_s: { median: 1, p95: 1, max: 2 } };
  return parseCurrentField(meta, raw.buffer);
}

// Campo uniforme: RK2 es exacto.
{
  const field = analytic(() => [1, 0.5, 1, 0.5]);
  const p = [0, 0];
  assert.equal(advectRK2(field, p, 1000), true);
  assert.ok(Math.abs(p[0] - 1000) < 1e-6 && Math.abs(p[1] - 500) < 1e-6);
  const real = sampleReal(field, 10, 10);
  assert.ok(Math.abs(real.speed - Math.hypot(1, 0.5)) < 1e-3);
  assert.ok(Math.abs(real.toward - 63.43) < 0.05, 'rumbo hacia el que fluye, desde el norte');
}

// Rotación de sólido rígido: el radio se conserva (error de RK2 pequeño en una vuelta).
{
  const omega = 1e-5;
  const field = analytic((x, y) => [-omega * y, omega * x, 0, 0]);
  const p = [500_000, 0];
  const turn = 2 * Math.PI / omega, steps = 400;
  for (let s = 0; s < steps; s++) assert.equal(advectRK2(field, p, turn / steps), true);
  const r = Math.hypot(p[0], p[1]);
  assert.ok(Math.abs(r - 500_000) / 500_000 < 0.01, `radio conservado (${r.toFixed(0)} m)`);
  assert.ok(Math.hypot(p[0] - 500_000, p[1]) < 25_000, 'vuelve al punto de partida tras una vuelta');
}

// Costa: sin dato en media malla, la interpolación no inventa agua en tierra.
{
  const field = analytic(() => [1, 0, 1, 0], (i) => i >= N / 2);
  const step = 2 * HALF / (N - 1);
  assert.ok(sampleProjected(field, -HALF + 5 * step, 0), 'agua con dato');
  assert.equal(sampleProjected(field, -HALF + 30 * step, 0), null, 'tierra sin dato');
  const p = [-HALF + 19 * step, 0];
  let ok = true;
  for (let s = 0; s < 40 && ok; s++) ok = advectRK2(field, p, step / 4);
  assert.equal(ok, false, 'la partícula se detiene al llegar a la costa');
  const edge = [-step / 10 + step / 2, 0];
  const start = [...edge];
  assert.ok(sampleProjected(field, edge[0] + 7500, 0), 'punto medio con cobertura');
  assert.equal(sampleProjected(field, edge[0] + 15000, 0), null, 'extremo sin cobertura');
  assert.equal(advectRK2(field, edge, 15000), false);
  assert.deepEqual(edge, start, 'un paso rechazado conserva la posición');
}

// Partículas: se siembran solo en agua y se renuevan al salir.
{
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const field = analytic(() => [2, 0, 2, 0], (i) => i >= N / 2);
  const particles = new CurrentParticles(500, random);
  const bounds = [-HALF, -HALF, HALF, HALF];
  particles.seed(field, bounds);
  for (let k = 0; k < particles.count; k++) if (particles.alive[k]) assert.ok(particles.x[k] < 0.05 * HALF);
  for (let s = 0; s < 120; s++) particles.step(field, 1 / 60, 20_000, bounds, 20_000);
  for (let k = 0; k < particles.count; k++) if (particles.alive[k]) assert.ok(sampleProjected(field, particles.x[k], particles.y[k]));
}

assert.equal(speedBin(0.05), 0);
assert.equal(speedBin(0.25), 2);
assert.equal(speedBin(1.5), 5);
assert.ok(Math.abs(simulatedSecondsPerSecond(1e-4, 36, 0.3) - 1.2e6) < 1);

// A 10 FPS, un fotograma integra los 100 ms completos de la tasa que muestra la leyenda.
{
  const field = analytic(() => [0.3, 0, 0.3, 0]);
  const particles = new CurrentParticles(1, () => 0.5);
  const bounds = [-HALF, -HALF, HALF, HALF];
  const scale = 1e-4;
  const rate = simulatedSecondsPerSecond(scale);
  particles.spawn(field, 0, bounds);
  particles.step(field, 0.1, rate, bounds, 2 / scale);
  assert.ok(Math.abs((particles.x[0] - particles.px[0]) * scale - 3.6) < 1e-5);
}

// Producto publicado: integridad y física conocida.
const science = new URL('../public/data/science/', import.meta.url);
const jsonPath = fileURLToPath(new URL('spilhaus_currents.json', science));
if (existsSync(jsonPath)) {
  const meta = JSON.parse(readFileSync(jsonPath, 'utf8'));
  const bin = readFileSync(fileURLToPath(new URL('spilhaus_currents.bin', science)));
  assert.equal(createHash('sha256').update(bin).digest('hex'), meta.bin_sha256, 'SHA-256 del binario');
  const field = parseCurrentField(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const nodes = field.valid.reduce((n, v) => n + v, 0);
  assert.equal(nodes, meta.grid_nodes_with_data);
  assert.ok(meta.sample_count >= 0.8 * meta.requested_points, 'cobertura de muestras');
  assert.ok(meta.speed_m_s.median > 0.02 && meta.speed_m_s.median < 1 && meta.speed_m_s.max < 5, 'rapideces oceánicas plausibles');
  // Corriente Circumpolar Antártica: en el paso Drake (50–60° S, 70–55° O) el flujo medio va al este.
  const drake = meta.samples.filter(([lon, lat]) => lat <= -50 && lat >= -60 && lon >= -70 && lon <= -55);
  const east = drake.reduce((sum, [, , , , kmh, toward]) => sum + kmh * Math.sin(toward * Math.PI / 180), 0) / drake.length;
  assert.ok(drake.length >= 10 && east > 0, `ACC hacia el este en el Drake (${drake.length} muestras, u medio ${(east / 3.6).toFixed(2)} m/s)`);
  console.log(`spilhaus_currents: ${meta.sample_count} muestras, ${nodes} nodos, ${meta.valid_time_utc}, Drake u=${(east / 3.6).toFixed(2)} m/s`);
}
console.log('ocean-current-field: ok');
