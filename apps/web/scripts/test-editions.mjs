// Revistas por tema: genera los doce, exige cinco plantillas por número, datos sin huecos y que dos temas no compartan
// más del 15 % de sus frases. También que cambien con la semana y con la semilla. Con --out DIR guarda los HTML.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } }, load(u, c, next) { const r = next(u, c); if (u.endsWith('.ts')) r.source = String(r.source).replaceAll('import.meta.env', "({ BASE_URL: '/' })"); return r; } });
const { TOPICS12, editionHtml, topicOf, weekOf } = await import('../src/lib/reports/edition.ts');
const { loadFluid } = await import('../src/lib/living/fluid.ts');
const root = new URL('../public/', import.meta.url), json = p => JSON.parse(fs.readFileSync(new URL('data/' + p, root), 'utf8')), get = globalThis.fetch;
globalThis.fetch = async u => String(u).startsWith('repo:') ? new Response(fs.readFileSync(new URL('data/science/' + String(u).slice(5), root))) : get(u);
const io = { json: async p => json(p), fluid: () => loadFluid(['repo:']) }, { photoShelf } = await import('../src/lib/reports/edition-photos.ts'), photos = photoShelf(JSON.parse(fs.readFileSync(new URL('revista/fotos/index.json', root), 'utf8')).fotos, json('science/seabed/index.json'));
const outline = /ANTARCTICA = '([^']+)'/.exec(fs.readFileSync(new URL('../src/components/PassportArt.tsx', import.meta.url), 'utf8'))[1], kit = { font: '', nacre: '', outline, relief: 'x', living: '' }, sign = { author: 'Prueba', licence: 'CC BY 4.0' };
const make = (t, d, week, seed) => editionHtml(t, d, { week, seed, day: '2026-12-28', photos, kit, sign });
/** Frases visibles, sin fuentes, créditos ni rótulos de dibujos. */
export const phrases = html => { const body = html.split(/(?=<section )/).filter(s => s.startsWith('<section') && !/^<section[^>]*(cred)/.test(s)).join(' ').replace(/<small class="src">[\s\S]*?<\/small>/g, ' ').replace(/<(p|span) class="[^"]*src[^"]*">[\s\S]*?<\/\1>/g, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' '); return new Set(body.replace(/<\/(p|h1|h2|li|span|b|dt|dd|div|text|em)>/g, '\n').replace(/<[^>]+>/g, ' ').split(/\n|(?<=[.?!])\s+/).map(s => s.replace(/\s+/g, ' ').trim().toLowerCase()).filter(s => /\p{L}{3,}/u.test(s) && s.split(' ').length > 1)); };
const shared = (a, b) => [...a].filter(s => b.has(s)), all = {}, data = {}; let worst = 0;
for (const t of TOPICS12) {
  data[t.id] = await t.load(io); const sets = [];
  for (const [week, seed] of [['2026-W52', 1], ['2026-W52', 2], ['2027-W01', 1], ['2027-W02', 7]]) {
    const m = make(t, data[t.id], week, seed); assert.ok(!/undefined|NaN|\[object|Infinity|null</.test(m.html), `${t.id} ${week}/${seed}: ${/.{60}(undefined|NaN|\[object|Infinity|null<).{40}/s.exec(m.html)?.[0]}`);
    assert.ok(new Set(m.kinds).size >= 5, `${t.id}: ${m.kinds}`); assert.equal(m.html, make(t, data[t.id], week, seed).html, 'mismos números, misma revista'); assert.ok(/class="fic"/.test(m.html), `${t.id}: la entrevista dice que es ficción`); assert.ok(!/—|–/.test([...phrases(m.html)].join(' ').replace(/amundsen–scott/g, '')), `${t.id}: sin rayas`); sets.push(phrases(m.html));
    if (process.argv[2] === '--out') { fs.mkdirSync(process.argv[3], { recursive: true }); fs.writeFileSync(`${process.argv[3]}/${t.id}_${week}_${seed}.html`, m.html); }
  }
  for (let i = 1; i < sets.length; i++) { const q = shared(sets[0], sets[i]).length / Math.min(sets[0].size, sets[i].size); if (process.argv.includes('-v')) console.log(t.id, i, q.toFixed(2)); assert.ok(q < .8, `${t.id}: dos números casi iguales (${(q * 100).toFixed(0)} %)`); }
  all[t.id] = new Set(sets.flatMap(s => [...s]));
}
const ids = Object.keys(all); for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const s = shared(all[ids[i]], all[ids[j]]), q = s.length / Math.min(all[ids[i]].size, all[ids[j]].size); worst = Math.max(worst, q); assert.ok(q <= .15, `${ids[i]} y ${ids[j]} comparten ${(q * 100).toFixed(0)} %: ${s.slice(0, 6)}`); if (s.length && process.argv.includes('-v')) console.log(ids[i], ids[j], s); }
assert.equal(topicOf('Pingüinos en el mar de Ross').id, 'pinguinos'); assert.equal(topicOf('El kril y quién lo pesca, para clase').id, 'kril'); assert.equal(topicOf('Una revista para niños sobre ballenas y kril').id, 'ballenas'); assert.equal(topicOf('hola'), undefined); assert.equal(weekOf(new Date('2026-12-28')), '2026-W53'); assert.equal(weekOf(new Date('2027-01-04')), '2027-W01');
// La semanal con todo y sin nada: con todo hay gráficas; sin nada, huecos escritos y ninguna cifra inventada.
const { weeklyHtml } = await import('../src/lib/reports/weekly.ts'), audit = { institution: 'Prueba', notice: 'x', traffic_note: 'x', layers: [], attribution: [], indicators: [{ id: 'wind_Palmer', name: 'Viento en Palmer', value: 12, time_utc: '2026-12-27T01:00Z' }, { id: 'temp_Palmer', value: -2 }] }, period = ['2026-12-21', '2026-12-27'], none = { map: null, history: null, quakes: null, social: null, tle: null, edge: null }, quake = m => ({ properties: { mag: m, place: 'Scotia Sea', time: Date.parse('2026-12-23') }, geometry: { coordinates: [-40, -60, 10] } });
const rich = weeklyHtml({ ...none, week: '2026-W52', period, audit, ice: json('science/sea_ice_daily.json'), history: { daily: { '2026-12-22': { vessel: 3 } } }, quakes: { list: [quake(5), quake(6.1)], source: 'USGS' } }, photos, kit), poor = weeklyHtml({ ...none, week: '2026-W52', period, audit: { ...audit, indicators: [] }, ice: null }, photos, kit);
assert.equal(rich.says.length, 3); assert.ok(rich.html.includes('6,1') && rich.html.includes('Mar de Scotia') && !/undefined|NaN/.test(rich.html)); assert.equal(poor.says.length, 0); assert.equal(poor.html.match(/class="gap"/g).length, 8); assert.ok(!/undefined|NaN/.test(poor.html));
// La misma línea gráfica para el resto: todos los temas del SCAR tienen piel propia, y la hoja en vivo no inventa.
const { nowPlate, lookOf, visionEdition, dossierEdition } = await import('../src/lib/reports/edition-more.ts'), { VISIONS } = await import('../src/lib/reports/magazine.ts'), scar = VISIONS.filter(v => v.group);
for (const v of scar) assert.ok(lookOf(v.id, photos).photo, `${v.id} sin foto`); assert.ok(new Set(scar.map(v => lookOf(v.id, photos).kind)).size >= 5);
const ship = { key: 'v1', kind: 'ship', id: '1', title: 'BUQUE <1>', lon: -60, lat: -63, km: 0, heading: null, speedKt: 9, time: '2026-12-30T10:00:00Z', props: {}, layer: 'vessels' }, moment = { at: '2026-12-30T12:00:00Z', ship: [ship, { ...ship, key: 'v2', lat: -40 }], plane: [], satellite: [], pick: ship }, live = nowPlate(moment, outline);
assert.ok(/<b>1<\/b>/.test(live) && /<b>0<\/b>/.test(live) && live.includes('hace 2 h') && live.includes('BUQUE &lt;1&gt;') && !/undefined|NaN/.test(live)); assert.ok(!/undefined|NaN/.test(nowPlate({ ...moment, ship: [], pick: undefined }, outline)));
const area = { id: 'z', name: 'Zona de prueba', ring: [[-70, -60], [-50, -60], [-50, -70], [-70, -70]] }, empty_ = { area, loaded: new Map(), catalog: { layers: [] } }, rep = { generated_utc: moment.at, institution: 'Prueba', geodesy: 'WGS84', map_projection: 'EPSG:3031', layers: [], tracks: [], area }, rights = { title: 'Prueba', author: '', orcid: '', licence: 'CC BY 4.0', text: '', qr: '', url: '', key: '', checksum: '' };
for (const m of [visionEdition(empty_, rep, scar[0], rights, photos, kit, null, '2026-W53'), dossierEdition({ id: 'datos', tag: 'Datos', title: 'Sismos', sub: 'Zona', note: 'x', author: 'Prueba', licence: 'x', date: moment.at, big: [['3', 'a'], ['4', 'b']], tables: [{ title: 'T', head: ['a'], rows: [['1']] }], method: ['x'] }, photos, kit, moment, '2026-W53')]) assert.ok(/class="page ed cover/.test(m) && !/undefined|NaN|\[object/.test(m));
console.log(`editions: ok, ${ids.length} temas, repetición máxima ${(worst * 100).toFixed(1)} %`);
