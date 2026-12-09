// Pruebas del motor de corredores con física Mapped Earth sobre el producto real
// multispecies_migrations.json (sin navegador). Proyección: equirectangular en metros, solo
// para la prueba; en la web se usa la malla Spilhaus de OneOceanCanvas.
//   node --experimental-strip-types apps/web/scripts/test-fluid-migration-engine.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const engine = await import('../src/lib/fluid-migration-engine.ts');
const {
  buildFluidCorridor, catmullRomCurve, positionAtTrackDay, streakAt, trackDayAt, advanceAnnualClock,
  streakTailDays, streakAlpha, isoDayOfYear, MAPPED_EARTH_STREAK,
} = engine;

const doc = JSON.parse(readFileSync(fileURLToPath(new URL('../public/data/science/multispecies_migrations.json', import.meta.url)), 'utf8'));
const project = (lon, lat) => [lon * 111_320 * Math.cos(lat * Math.PI / 180), lat * 110_540];
const close = (a, b, tol = 1e-6) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;

// Catmull-Rom: pasa por cada vértice en i*segs y termina en el último.
{
  const pts = [[0, 0], [10, 5], [20, -5], [30, 0]];
  const curve = catmullRomCurve(pts, 4);
  assert.equal(curve.length, (pts.length - 1) * 4 + 1);
  pts.forEach((p, i) => assert.ok(close(curve[i * 4], p), `vertex ${i} not on curve`));
}

// Reloj: paso acotado a 0,1 s y vuelta al año.
assert.equal(advanceAnnualClock(364.9, 1000, 2), (364.9 + 0.2) % 365);
assert.equal(streakTailDays(8), MAPPED_EARTH_STREAK.maxTailDays);
assert.equal(streakTailDays(2), 1.5);
assert.ok(streakAlpha(0) > streakAlpha(0.5) && streakAlpha(1) === 0);

let checkedTracks = 0, checkedAnchors = 0, activeOnSomeDay = 0;
for (const individual of doc.individuals) {
  const corridor = buildFluidCorridor(individual, project, 4);
  assert.equal(corridor.startDayOfYear, isoDayOfYear(individual.path[0].date));
  const realFixes = corridor.segments.reduce((n, s) => n + s.rawFixes.filter(f => !f.densified).length, 0);
  assert.equal(realFixes, individual.path.length, `${individual.individual}: real fixes lost or duplicated`);
  for (const segment of corridor.segments) {
    assert.equal(segment.curveDays.length, segment.curve.length);
    assert.equal(segment.curveDepthM.length, segment.curve.length);
    for (let i = 1; i < segment.curveDays.length; i++) {
      assert.ok(segment.curveDays[i] >= segment.curveDays[i - 1] - 1e-9, `${individual.individual}: time goes backwards`);
    }
    const last = segment.rawFixes[segment.rawFixes.length - 1].xy;
    assert.ok(close(segment.curve[segment.curve.length - 1], last, 1e-3), `${individual.individual}: curve misses last fix`);
    // El primer fijo de cada fecha real está exactamente donde dice su fecha.
    const origin = Date.UTC(...individual.path[0].date.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
    let previousDate = '';
    for (const fix of segment.rawFixes) {
      if (fix.densified || fix.dateIso === previousDate) continue;
      previousDate = fix.dateIso;
      const t = (Date.UTC(...fix.dateIso.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0))) - origin) / 86_400_000;
      const at = positionAtTrackDay(segment, t);
      assert.ok(at && close(at, fix.xy, 1e-3), `${individual.individual}: ${fix.dateIso} off its fix`);
      checkedAnchors++;
    }
  }
  // La cabeza el día de inicio está en el primer fijo y la estela nunca supera las muestras.
  const startStreak = streakAt(corridor, corridor.startDayOfYear, 1.5);
  assert.ok(startStreak && close(startStreak.head, corridor.segments[0].curve[0], 1e-3));
  assert.ok(startStreak.tail.length === 0, 'no trail before the first fix');
  const mid = (corridor.startDayOfYear + corridor.durationDays / 2) % 365;
  const midStreak = streakAt(corridor, mid, 6);
  if (midStreak) { assert.ok(midStreak.tail.length <= MAPPED_EARTH_STREAK.samples); activeOnSomeDay++; }
  // Fuera de su ventana del ciclo anual el individuo no se dibuja.
  if (corridor.durationDays < 360) assert.equal(trackDayAt(corridor, (corridor.startDayOfYear + corridor.durationDays + 2) % 365), null);
  checkedTracks++;
}
assert.equal(checkedTracks, doc.individuals.length);
assert.ok(activeOnSomeDay > doc.individuals.length * 0.9);
console.log(`OK fluid-migration-engine: ${checkedTracks} individuals, ${checkedAnchors} dated fixes reproduced exactly, ${activeOnSomeDay} active at mid-track.`);
