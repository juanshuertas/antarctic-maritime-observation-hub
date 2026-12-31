// La función que pregunta por los aviones: a quién contesta, qué deja pasar y cuántas veces consulta.
import assert from 'node:assert/strict';
const { handle, route, tidy } = await import('../../../services/edge/aviones-en-vivo/index.ts');
const q = s => route(new URLSearchParams(s));
assert.equal(q('lat=-53.4&lon=-70.6'), '/v3/lat/-53/lon/-70/dist/250'); assert.equal(q('hex=E8027D'), '/v2/hex/e8027d');
for (const bad of ['', 'lat=10&lon=0', 'lat=-53', 'hex=../v2/mil', 'hex=zz', 'lat=-53&lon=999', 'lat=x&lon=1']) assert.equal(q(bad), null, bad);
const now = 1_798_639_064_000, doc = { now, ac: [{ hex: 'E8027D', flight: 'LAN81 ', lat: -53, lon: -70.8, seen_pos: 4, alt_baro: 31000, gs: 430, track: 180, mlat: [], r: 'CC-X', t: 'A320' }, { hex: 'abc123', lat: -50, lon: 1 }, { hex: 'abc124', lat: -50, lon: 1, seen_pos: 4000 }, { hex: 'abc125', lat: -53, lon: -70, seen_pos: 1, alt_baro: 'ground' }] };
const t = tidy(doc); assert.equal(t.aircraft.length, 2); assert.equal(t.aircraft[0].observed_at, new Date(now - 4000).toISOString()); assert.equal(t.aircraft[0].callsign, 'LAN81'); assert.equal(t.aircraft[1].altitude_ft, 0);
let calls = 0, status = 200; globalThis.fetch = async () => { calls++; return new Response(JSON.stringify(doc), { status }); };
const get = (s, origin = 'https://juanshuertas.github.io', method = 'GET') => handle(new Request('https://x/f?' + s, { method, headers: origin ? { origin } : {} }));
assert.equal((await get('hex=e8027d', 'https://otro.com')).status, 403); assert.equal((await get('hex=e8027d', '')).status, 403); assert.equal((await get('', undefined, 'OPTIONS')).status, 204); assert.equal(calls, 0);
const many = await Promise.all(Array.from({ length: 5 }, () => get('lat=-53&lon=-70'))); assert.ok(many.every(r => r.status === 200)); assert.equal(calls, 1, 'cinco personas, una consulta'); assert.equal((await many[0].json()).source, 'adsb.fi');
status = 429; assert.equal((await get('hex=aaaaaa')).status, 503); assert.equal((await get('hex=bbbbbb')).status, 503); assert.equal(calls, 2, 'si adsb.fi dice basta, no se insiste');
console.log('Aviones en vivo: en orden');
