// SPDX-License-Identifier: AGPL-3.0-or-later
// La parrilla de /cable: sin huecos, igual para todos y con la hora correcta.
import assert from 'node:assert/strict';
import { ACCOUNTS, CATS, CHANNELS, airings, dayOf, dayStart, find, hour, nextOn, nowOn, programme, proofOf } from '../src/lib/cable/channels.ts';

assert.equal(new Set(CHANNELS.map(c => c.n)).size, CHANNELS.length, 'números repetidos');
assert.equal(new Set(CHANNELS.map(c => c.id)).size, CHANNELS.length, 'nombres repetidos');
for (const [cat] of CATS) assert.ok(CHANNELS.some(c => c.cats.includes(cat)), `categoría vacía: ${cat}`);
const day = dayOf(Date.parse('2026-12-28T17:15:00Z'));
assert.equal(hour(dayStart(day)), '00:00'); assert.equal(new Date(dayStart(day)).toISOString(), '2026-12-28T05:00:00.000Z');
for (const c of CHANNELS) {
  assert.ok(c.n > 0 && c.n < 100); hour(Date.now(), c.base.tz);
  for (const s of c.shows) { assert.equal(s.min % 30, 0); if (s.yt || s.list) assert.ok(proofOf(s)?.by, `${c.name}: ${s.t} sin comprobar`); for (const u of [s.frame, c.url]) if (u) assert.match(u, /^https:\/\//); }
  for (let d = day; d < day + 9; d++) { const p = programme(c, d); assert.equal(p[0].from, dayStart(d)); assert.equal(p.at(-1).to, dayStart(d + 1)); p.forEach((a, i) => { assert.ok(a.to > a.from); if (i) assert.equal(a.from, p[i - 1].to); }); }
  const t = Date.parse('2026-12-29T04:59:59Z'), a = nowOn(c, t); assert.ok(a.from <= t && t < a.to); assert.equal(nextOn(c, t).from, a.to);
  const w = airings(c, t - 36e5, t + 72e5); assert.ok(w[0].from <= t - 36e5 && w.at(-1).to >= t + 72e5); w.slice(1).forEach((b, i) => assert.equal(b.from, w[i].to));
}
assert.equal(hour(Date.parse('2026-12-28T17:15:00Z')), '12:15'); assert.equal(hour(Date.parse('2026-12-28T17:15:00Z'), 'Antarctica/McMurdo'), '06:15');
assert.ok(find('pinguinos', '', []).length > 1); assert.deepEqual(find('', 'fav', [90]).map(c => c.n), [90]); assert.equal(find('zzzz', '', []).length, 0);
for (const a of Object.values(ACCOUNTS).flat()) for (const [, u] of a.links) assert.match(u, /^https:\/\/(www\.)?(instagram|tiktok|x|youtube)\.com\//);
console.log(`cable: ${CHANNELS.length} canales, ${CHANNELS.reduce((n, c) => n + c.shows.length, 0)} programas`);
