// SPDX-License-Identifier: AGPL-3.0-or-later
// Radio OLEA: cada emisora toca un archivo de datos del sitio. La nota, su fuerza y su lado salen del dato;
// la escala, el eco y el pulso son decisión musical. Si falta un dato, hay silencio: no se rellena.
import { samplePolarSmoc, parsePolarSmoc } from './polar-smoc-field';

export interface Note { kind: 'campana' | 'cuerda' | 'manto' | 'golpe' | 'vidrio'; hz: number; gain: number; pan?: number; long?: number; after?: number }
export interface Say { value: [string, string]; when: string; at?: [number, number]; level: number; /** Hielo marino, en millones de km²: se dibuja como un anillo de esa área. */ ice?: number }
/** Un paso de la partitura: qué suena, cuánto dura y qué dato es. `bed` es el soplo de fondo, de 0 a 1. */
export interface Beat { wait: number; notes: Note[]; bed: number; say: Say }
export type Score = () => Beat;
export interface Station { id: string; name: [string, string]; mark: string; what: [string, string]; source: string; url: string; root: number; load: (get: Get) => Promise<Score> }
export type Get = (path: string) => Promise<unknown>;

const MINOR = [0, 3, 5, 7, 10], MAJOR = [0, 2, 4, 7, 9], DORIAN = [0, 2, 3, 5, 7, 9, 10], clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Lleva un valor de 0 a 1 a la nota más cercana de la escala. */
export const tone = (root: number, scale: number[], v: number, octaves: number) => { const i = Math.round(clamp(v) * (scale.length * octaves)), o = Math.floor(i / scale.length); return root * 2 ** (o + scale[i % scale.length] / 12); };
const num = (v: number, d = 0) => v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }), west = (lon: number) => { const v = ((lon + 540) % 360) - 180; return `${num(Math.abs(v))}° ${v < 0 ? 'O' : 'E'}`; }, westEn = (lon: number) => west(lon).replace('O', 'W'), side = (lon: number) => Math.sin(lon * Math.PI / 180) * .75;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const hour = (iso: string) => `${day(iso)}, ${new Date(iso).toISOString().slice(11, 16)} UTC`;

interface Gfs { timestamp_utc: string; lat: number[]; lon: number[]; u10: number[]; v10: number[] }
export function windScore(d: Gfs, root: number): Score {
  const row = d.lat.indexOf(-60), n = d.lon.length; let i = 0; if (row < 0) throw new Error('viento');
  return () => { const k = i++ % 120, lon = d.lon[k * 3 % n], j = row * n + k * 3 % n, u = d.u10[j], s = Math.hypot(u, d.v10[j]), v = clamp(s / 20), pan = side(lon), notes: Note[] = [{ kind: 'cuerda', hz: tone(root * 2, MINOR, v, 2), gain: .1 + .16 * v, pan, long: 3 }];
    if (k % 4 === 0) for (const q of [0, 7, 12]) notes.push({ kind: 'manto', hz: root * 2 ** (q / 12) * (v > .55 ? 2 ** (-2 / 12) : 1), gain: .07 + .05 * v, pan: q / 12 - .5, long: 7.5 });
    if (k % 4 === 2) notes.push({ kind: 'vidrio', hz: tone(root * 4, MINOR, 1 - v, 1), gain: .05, pan: -pan, long: 4, after: .8 });
    return { wait: 1.6, notes, bed: .12 + .88 * v, say: { value: [`${num(s, 1)} m/s en 60° S, ${west(lon)}`, `${s.toFixed(1)} m/s at 60° S, ${westEn(lon)}`], when: hour(d.timestamp_utc), at: [lon, -60], level: v } }; };
}
interface Ice { years: Record<string, [number, number][]>; last: number }
export const ICE_STEP = 5 / 24;
/** Un año dura 1,25 segundos: seis pasos de dos meses. Un bimestre sin medidas se queda en silencio. */
export function iceScore(d: Ice, root: number): Score {
  const steps: { year: number; part: number; mean: number | null; low?: number; high?: number }[] = [];
  for (const y of Object.keys(d.years).map(Number).sort((a, b) => a - b)) { const days = d.years[y], whole = days.some(q => q[0] < 200) && days.some(q => q[0] > 1000), v = days.map(q => q[1]), low = Math.min(...v), high = Math.max(...v);
    for (let p = 0; p < 6; p++) { const part = days.filter(q => Math.floor((Math.floor(q[0] / 100) - 1) / 2) === p), has = (x: number) => part.some(q => q[1] === x); steps.push({ year: y, part: p, mean: part.length ? part.reduce((a, q) => a + q[1], 0) / part.length : null, ...(whole && has(low) && (p < 2) ? { low } : {}), ...(whole && has(high) && p > 2 ? { high } : {}) }); } }
  while (steps.length && steps[0].mean === null) steps.shift(); while (steps.length && steps[steps.length - 1].mean === null) steps.pop();
  let i = 0;
  return () => { const at = i++ % (steps.length + 1), s = steps[at]; if (!s) return { wait: 4, notes: [{ kind: 'manto', hz: root, gain: .16, long: 6 }], bed: .2, say: { value: ['Hasta aquí llegan las medidas. Otra vez.', 'That is where the record ends. Again.'], when: day(`${String(d.last).replace(/(....)(..)(..)/, '$1-$2-$3')}`), level: 0 } };
    const v = s.mean === null ? 0 : clamp((s.mean - 2) / 17), notes: Note[] = s.mean === null ? [] : [{ kind: 'vidrio', hz: tone(root * 2, MAJOR, v, 2), gain: .045 + .05 * v, pan: Math.sin(s.part * Math.PI / 3) * .5, long: 1.7 }];
    // Más grave cuanto menos hielo quedó en el mínimo del año.
    if (s.low !== undefined) notes.push({ kind: 'campana', hz: tone(root * 2, MAJOR, (s.low - 1.5) / 2.5, 1), gain: .2, long: 5 });
    if (s.high !== undefined) notes.push({ kind: 'manto', hz: tone(root, MAJOR, (s.high - 16.5) / 4, 1), gain: .15, long: 2.6 });
    const es = s.mean === null ? 'Sin medidas estos meses' : s.low !== undefined ? `Mínimo del año: ${num(s.low, 2)} millones de km²` : `${num(s.mean, 1)} millones de km² de mar congelado`, en = s.mean === null ? 'No measurements these months' : s.low !== undefined ? `Lowest of the year: ${s.low.toFixed(2)} million km²` : `${s.mean.toFixed(1)} million km² of frozen sea`;
    return { wait: ICE_STEP, notes, bed: v * .5, say: { value: [es, en], when: `${MONTHS[s.part * 2]} a ${MONTHS[s.part * 2 + 1]} ${s.year}`, level: v, ...(s.mean === null ? {} : { ice: s.low ?? s.mean }) } }; };
}
interface Argo { columns: { wmo: string; lat: number; lon: number; time_utc: string; levels: ([number, number, number] | null)[] }[] }
export function argoScore(d: Argo, root: number): Score {
  const cols = d.columns.filter(c => c.levels.some(l => l) && !Number.isNaN(Date.parse(c.time_utc))).sort((a, b) => a.lon - b.lon).map(c => ({ ...c, levels: c.levels.filter(l => !!l) as [number, number, number][] })); let c = 0, i = 0, before = 0; if (!cols.length) throw new Error('argo');
  return () => { const q = cols[c], l = q.levels[i], [p, t, s] = l, deep = clamp(p / 2000), v = clamp((t + 2) / 10), first = i === 0, pan = side(q.lon); i++; const end = i >= q.levels.length; if (end) { i = 0; c = (c + 1) % cols.length; }
    // Si el agua no cambia, la nota se repite más bajito y sube la sal por encima.
    const hz = tone(root * (deep < .15 ? 4 : deep < .5 ? 2 : 1), DORIAN, v, 1), same = hz === before, notes: Note[] = [{ kind: 'cuerda', hz, gain: (.2 - .06 * deep) * (same ? .38 : 1), pan, long: same ? 1 : 1.6 + 2 * deep }]; if (same && i % 2) notes.push({ kind: 'vidrio', hz: tone(root * 4, DORIAN, (s - 33.5) / 1.5, 1), gain: .06, pan: -pan, long: 2.5 }); before = hz; if (first) notes.push({ kind: 'manto', hz: root, gain: .16, long: 14 }, { kind: 'manto', hz: root * 1.5, gain: .08, long: 14, pan: -pan }); if (end) notes.push({ kind: 'golpe', hz: root / 2, gain: .3, long: 4 });
    return { wait: end ? 3 : .46, notes, bed: .12 + .3 * (1 - deep), say: { value: [`A ${num(p)} m: ${num(t, 1)} °C, sal ${num(s, 1)}`, `At ${p.toFixed(0)} m: ${t.toFixed(1)} °C, salinity ${s.toFixed(1)}`], when: hour(q.time_utc), at: [q.lon, q.lat], level: deep } }; };
}
interface Quakes { features: { geometry: { coordinates: number[] }; properties: { mag: number; time: number } }[] }
/** El último año del archivo, desde magnitud 4,5. Un día dura 0,7 segundos. */
export function quakeScore(d: Quakes, root: number): Score {
  const all = d.features.filter(f => Number.isFinite(f.properties.mag) && Number.isFinite(f.properties.time)).sort((a, b) => a.properties.time - b.properties.time), last = all[all.length - 1].properties.time, list = all.filter(f => f.properties.time > last - 365 * 864e5 && f.properties.mag >= 4.5); let i = 0;
  return () => { const f = list[i++ % list.length], next = list[i % list.length], gap = (next.properties.time - f.properties.time) / 864e5 * .7, m = f.properties.mag, v = clamp((m - 3.5) / 4), [lon, lat] = f.geometry.coordinates, pan = side(lon), notes: Note[] = [{ kind: 'golpe', hz: tone(root / 2, MINOR, 1 - v, 1), gain: .12 + .4 * v, pan, long: 1.5 + 4 * v }, { kind: 'vidrio', hz: tone(root * 4, MINOR, clamp((-lat - 45) / 40), 1), gain: .02 + .05 * v, pan, long: 3, after: .08 }]; if (m >= 6) notes.push({ kind: 'campana', hz: root * 2, gain: .2, pan, long: 8 }); if (i % 8 === 1) notes.push({ kind: 'manto', hz: root, gain: .1, long: 8 });
    return { wait: gap < 0 ? 4 : Math.max(.24, Math.min(3, gap)), notes, bed: .1 + v * .3, say: { value: [`Magnitud ${num(m, 1)}`, `Magnitude ${m.toFixed(1)}`], when: hour(new Date(f.properties.time).toISOString()), at: [lon, lat], level: v } }; };
}
export interface Pass { name: string; lon: number; lat: number; alt: number }
/** Los que van ahora mismo al sur de 30° S, del más cercano al polo al más lejano. */
export function passScore(where: (at: Date) => Pass[], root: number, clock = () => new Date()): Score {
  let i = 0, list: Pass[] = [], at = clock();
  return () => { if (i >= list.length) { i = 0; at = clock(); list = where(at).filter(p => p.lat < -30).sort((a, b) => a.lat - b.lat); } const p = list[i++], head = i === 1, chord: Note[] = head || !p ? [0, 4, 11].map(q => ({ kind: 'manto', hz: root * 2 ** (q / 12), gain: .07, long: 10, pan: q / 11 - .5 })) : [], when = `Ahora, ${at.toISOString().slice(11, 16)} UTC`;
    if (!p) { i = 0; list = []; return { wait: 5, notes: chord, bed: .15, say: { value: ['Ningún satélite de la lista va por el sur', 'No listed satellite is over the south'], when, level: 0 } }; }
    const v = clamp((-p.lat - 30) / 60); return { wait: i >= list.length ? 3.2 : .8, notes: [...chord, { kind: 'campana', hz: tone(root * 2, MAJOR, v, 2), gain: .09 + .1 * v, pan: side(p.lon), long: 5 }, { kind: 'vidrio', hz: tone(root * 4, MAJOR, v, 1), gain: .035, pan: -side(p.lon), long: 3, after: .4 }], bed: .1, say: { value: [`${p.name}, ${num(-p.lat)}° S, a ${num(p.alt)} km`, `${p.name}, ${(-p.lat).toFixed(0)}° S, ${p.alt.toFixed(0)} km up`], when, at: [p.lon, p.lat], level: v } }; };
}
interface Penguins { features: { geometry: { coordinates: number[] }; properties: { common_name_es?: string; scientific_name?: string; site_name?: string; season?: number; count?: number; count_type?: string } }[] }
const COUNTED: Record<string, string> = { nests: 'nidos', chicks: 'pichones', adults: 'adultos' };
export function colonyScore(d: Penguins, root: number): Score {
  const list = d.features.filter(f => (f.properties.count ?? 0) > 0 && f.properties.season && f.properties.site_name).sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0]), kinds = [...new Set(list.map(f => f.properties.common_name_es ?? ''))]; let i = 0; if (!list.length) throw new Error('colonias');
  return () => { const f = list[i++ % list.length], q = f.properties, v = clamp(Math.log10(q.count!) / 5.6), [lon, lat] = f.geometry.coordinates, who = kinds.indexOf(q.common_name_es ?? ''), notes: Note[] = [{ kind: (['cuerda', 'vidrio', 'campana'] as const)[who % 3], hz: tone(root * (who % 2 ? 2 : 1), MAJOR, 1 - v * .8, 2), gain: .07 + .15 * v, pan: side(lon), long: 1.2 + 2.5 * v }]; if (i % 8 === 1) for (const s of i % 16 === 1 ? [0, 7] : [5, 9]) notes.push({ kind: 'manto', hz: root * 2 ** (s / 12), gain: .09, long: 5.5, pan: s / 9 - .5 }); if (i % 4 === 1) notes.push({ kind: 'golpe', hz: root / 2, gain: .16, long: 1 });
    return { wait: i % 8 === 0 ? .84 : i % 2 ? .5 : .34, notes, bed: .06, say: { value: [`${q.common_name_es}, ${q.site_name}: ${num(q.count!)} ${COUNTED[q.count_type ?? ''] ?? ''}`.trim(), `${q.scientific_name}, ${q.site_name}: ${q.count} ${q.count_type ?? ''}`.trim()], when: `Conteo de ${q.season}`, at: [lon, lat], level: v } }; };
}
interface Air { provenance: { date_utc: string }; features: { geometry: { coordinates: number[] }; properties: { value: number } }[] }
export function nightScore(d: Air, root: number): Score {
  const ring = d.features.filter(f => f.geometry.coordinates[1] === -75).sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0]).filter((_, i) => i % 2 === 0); let i = 0, before: number | null = null; if (!ring.length) throw new Error('noche');
  return () => { const f = ring[i++ % ring.length], t = f.properties.value, [lon] = f.geometry.coordinates, v = clamp((t + 50) / 50), jump = before === null ? 0 : Math.abs(t - before); before = t; const low = tone(root, DORIAN, v, 1), notes: Note[] = [{ kind: 'manto', hz: low, gain: .15, long: 8, pan: -.3 }, { kind: 'manto', hz: low * 1.5, gain: .09, long: 8, pan: .3 }, { kind: 'campana', hz: tone(root * 4, DORIAN, 1 - v, 1), gain: .05 + .02 * Math.min(4, jump), pan: side(lon), long: 7, after: 1.3 }]; if (jump > 2) notes.push({ kind: 'vidrio', hz: tone(root * 8, DORIAN, v, 1), gain: .035, pan: -side(lon), long: 5, after: 2.4 });
    return { wait: 3.6, notes, bed: .22 * (1 - v), say: { value: [`${num(t, 1)} °C en 75° S, ${west(lon)}`, `${t.toFixed(1)} °C at 75° S, ${westEn(lon)}`], when: day(d.provenance.date_utc), at: [lon, -75], level: 1 - v } }; };
}
export function currentScore(raw: Parameters<typeof parsePolarSmoc>[0], root: number): Score {
  const sea = parsePolarSmoc(raw); let i = 0;
  return () => { const k = i++ % 120, lon = k * 3, s = samplePolarSmoc(sea, lon, -57), v = s ? clamp(s.speed / .6) : 0, notes: Note[] = s ? [{ kind: 'cuerda', hz: tone(root * 2, DORIAN, v, 2), gain: .1 + .1 * v, pan: side(lon), long: 1.4 + 2 * v }] : []; if (k % 8 === 0) for (const q of [[0, 7], [-2, 5], [3, 10], [-4, 3]][(k / 8) % 4]) notes.push({ kind: 'manto', hz: root * 2 ** (q / 12), gain: .1, long: 5, pan: q / 12 });
    return { wait: k % 2 ? .4 : .56, notes, bed: .1 + .5 * v, say: { value: s ? [`${num(s.speed * 100)} cm/s en 57° S, ${west(lon)}`, `${(s.speed * 100).toFixed(0)} cm/s at 57° S, ${westEn(lon)}`] : ['Aquí no hay dato: silencio', 'No data here: silence'], when: hour(raw.valid_time_utc.replace(/Z?$/, 'Z')), at: [lon, -57], level: v } }; };
}
interface Tle { satellites: { name: string; tle1: string; tle2: string }[] }
async function passes(doc: Tle) {
  const lib = await import('satellite.js'), list = doc.satellites.flatMap(r => { try { const orbit = lib.twoline2satrec(r.tle1, r.tle2); return orbit.error ? [] : [{ name: r.name, orbit }]; } catch { return []; } });
  return (at: Date): Pass[] => list.flatMap(({ name, orbit }) => { const s = lib.propagate(orbit, at); if (!s?.position) return []; const g = lib.eciToGeodetic(s.position, lib.gstime(at)); return [{ name, lon: lib.degreesLong(g.longitude), lat: lib.degreesLat(g.latitude), alt: g.height }]; });
}
/** De izquierda a derecha en el dial. La frecuencia impresa es la latitud o la medida que lee cada una. */
export const STATIONS: Station[] = [
  { id: 'viento', name: ['Viento', 'Wind'], mark: '60° S', what: ['Una vuelta a la Antártida. Más viento, más agudo.', 'One lap around Antarctica. More wind, higher notes.'], source: 'NOAA GFS, análisis', url: 'https://registry.opendata.aws/noaa-gfs-bdp-pds/', root: 110.01, load: async g => windScore(await g('science/olea_gfs_20261218T1200Z.json') as Gfs, 110.01) },
  { id: 'corrientes', name: ['Corriente', 'Current'], mark: '57° S', what: ['El agua que da la vuelta al planeta. Más rápida, más aguda.', 'The water that circles the planet. Faster is higher.'], source: 'Copernicus Marine y Météo-France, modelo', url: 'https://open-meteo.com/en/docs/marine-weather-api', root: 123.47, load: async g => currentScore(await g('science/polar_smoc_currents.json') as Parameters<typeof currentScore>[0], 123.47) },
  { id: 'hielo', name: ['Hielo', 'Ice'], mark: '1978', what: ['Todo el registro en un minuto. Sube y baja con el mar congelado. La campana es el mínimo de cada año. El anillo tiene su misma área.', 'The whole record in one minute. It rises and falls with the frozen sea. The bell is each year’s low. The ring has its true area.'], source: 'NSIDC, Sea Ice Index v4', url: 'https://doi.org/10.7265/a98x-0f50', root: 130.82, load: async g => iceScore(await g('science/sea_ice_daily.json') as Ice, 130.82) },
  { id: 'profundo', name: ['Bajo el mar', 'Under the sea'], mark: '2.000 m', what: ['Una boya baja hasta 2.000 metros. Cada nota es una medida.', 'A float sinks to 2,000 metres. Each note is a measurement.'], source: 'Argo GDAC', url: 'https://doi.org/10.17882/42182', root: 98.01, load: async g => argoScore(await g('science/argo_columns.json') as Argo, 98.01) },
  { id: 'sismos', name: ['Sismos', 'Quakes'], mark: 'M 5', what: ['Un año de temblores al sur de 45° S, desde magnitud 4,5. Más fuerte, más grave.', 'A year of quakes south of 45° S, from magnitude 4.5. Stronger is lower.'], source: 'USGS', url: 'https://earthquake.usgs.gov/', root: 138.59, load: async g => quakeScore(await g('heatmaps/seismic_concentration_heatmap.json') as Quakes, 138.59) },
  { id: 'colonias', name: ['Colonias', 'Colonies'], mark: '913', what: ['Pingüinos, colonia por colonia. Las grandes suenan graves.', 'Penguins, colony by colony. Big ones sound low.'], source: 'MAPPPD', url: 'https://doi.org/10.3897/BDJ.11.e101476', root: 130.81, load: async g => colonyScore(await g('verified_layers/fauna_penguins.geojson') as Penguins, 130.81) },
  { id: 'satelites', name: ['Satélites', 'Satellites'], mark: '700 km', what: ['Los que pasan ahora por el sur. Más cerca del polo, más agudo.', 'Those over the south right now. Closer to the pole is higher.'], source: 'SatNOGS, posición calculada', url: 'https://db.satnogs.org/', root: 116.54, load: async g => passScore(await passes(await g('live/satellites_tle.json') as Tle), 116.54) },
  { id: 'noche', name: ['Noche', 'Night'], mark: '21 jun', what: ['La noche polar: el frío del día más oscuro del año. Más frío, más grave.', 'Polar night: the cold of the darkest day. Colder is lower.'], source: 'Copernicus, ERA5', url: 'https://doi.org/10.24381/cds.adbb2d47', root: 110, load: async g => nightScore(await g('science/polar_era5_t2m.geojson') as Air, 110) },
];

/** Las voces, el eco y el soplo. Todo se sintetiza en el equipo; no hay grabaciones. */
export class Band {
  readonly out: GainNode; private bus: GainNode; private hall: ConvolverNode; private echo: DelayNode; private air: BiquadFilterNode; private breath: GainNode; private hum: OscillatorNode[] = []; private noise: AudioBufferSourceNode; readonly ctx: BaseAudioContext;
  constructor(ctx: BaseAudioContext, to: AudioNode, root: number) {
    this.ctx = ctx; const rate = ctx.sampleRate, gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.out = gain(1); /* Para que el parlante de un portátil también lo cuente. */ const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 170; low.gain.value = -5; high.type = 'highshelf'; high.frequency.value = 700; high.gain.value = 6; this.out.connect(low); low.connect(high); high.connect(to); this.bus = gain(1); this.bus.connect(this.out);
    this.hall = ctx.createConvolver(); const room = ctx.createBuffer(2, rate * 4.5, rate); for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length, k = .5 - .42 * t; low += (Math.random() * 2 - 1 - low) * k; d[i] = low * (1 - t) ** 3.2 * Math.min(1, i / (rate * .02)); } } this.hall.buffer = room; const wet = gain(.55); this.bus.connect(this.hall); this.hall.connect(wet); wet.connect(this.out);
    this.echo = ctx.createDelay(2); this.echo.delayTime.value = .62; const again = gain(.34), soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1700; this.bus.connect(this.echo); this.echo.connect(soft); soft.connect(again); again.connect(this.echo); const back = gain(.22); soft.connect(back); back.connect(this.out);
    const loop = ctx.createBuffer(1, rate * 6, rate), d = loop.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .985 + (Math.random() * 2 - 1) * .1; d[i] = b; } for (let i = 0; i < rate / 2; i++) { const t = i / (rate / 2); d[d.length - 1 - i] = d[d.length - 1 - i] * t + d[Math.floor(rate / 2) - i] * (1 - t); }
    this.noise = ctx.createBufferSource(); this.noise.buffer = loop; this.noise.loop = true; this.noise.loopStart = .5; this.air = ctx.createBiquadFilter(); this.air.type = 'bandpass'; this.air.Q.value = .8; this.air.frequency.value = 300; this.breath = gain(0); this.noise.connect(this.air); this.air.connect(this.breath); this.breath.connect(this.bus); this.noise.start();
    const floor = gain(.05), dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 220; floor.connect(this.bus); dull.connect(floor); for (const q of [1, 1.004, 2.002]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = root * q; o.connect(dull); o.start(); this.hum.push(o); }
  }
  play(b: Beat, at: number) {
    this.breath.gain.setTargetAtTime(b.bed * .5, at, .9); this.air.frequency.setTargetAtTime(170 + 900 * b.bed, at, 1.1); for (const n of b.notes) this.note(n, at + (n.after ?? 0));
  }
  private note({ kind, hz, gain, pan = 0, long = 2 }: Note, at: number) {
    const { ctx } = this, env = ctx.createGain(), place = ctx.createStereoPanner(), g = env.gain, end = at + long; place.pan.value = Math.max(-1, Math.min(1, pan)); env.connect(place); place.connect(this.bus); g.setValueAtTime(0, at);
    const osc = (type: OscillatorType, f: number, to: AudioNode, stop = end) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(at); o.stop(stop + .1); return o; }, part = (f: number, v: number, t: number) => { const p = ctx.createGain(); p.gain.setValueAtTime(v, at); p.gain.exponentialRampToValueAtTime(.0001, at + t); p.connect(env); osc('sine', f, p, at + t); };
    if (kind === 'manto') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .4; f.frequency.setValueAtTime(hz * 2, at); f.frequency.linearRampToValueAtTime(hz * 4.5, at + long * .45); f.frequency.linearRampToValueAtTime(hz * 1.5, end); f.connect(env); for (const c of [-5, 4]) osc('sawtooth', hz, f).detune.value = c; osc('sine', hz, env); g.linearRampToValueAtTime(gain * .42, at + long * .38); g.linearRampToValueAtTime(0, end); return; }
    if (kind === 'golpe') { const o = osc('sine', hz * 1.7, env); o.frequency.setValueAtTime(hz * 1.7, at); o.frequency.exponentialRampToValueAtTime(hz, at + .14); osc('sine', hz * 2, env); part(hz * 4, .3, long * .5); g.linearRampToValueAtTime(gain * .5, at + .02); g.exponentialRampToValueAtTime(.0001, end); return; }
    if (kind === 'cuerda') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(Math.min(6000, hz * 6), at); f.frequency.exponentialRampToValueAtTime(hz * 1.2, at + long * .6); f.connect(env); osc('triangle', hz, f); osc('triangle', hz * 1.003, f); g.linearRampToValueAtTime(gain * .8, at + .012); g.exponentialRampToValueAtTime(.0001, end); return; }
    g.linearRampToValueAtTime(gain, at + (kind === 'vidrio' ? .05 : .008)); g.setValueAtTime(gain, end); for (const [q, v, t] of kind === 'vidrio' ? [[1, .8, 1], [2, .18, .6], [3.01, .05, .35]] : [[1, .7, 1], [2.01, .3, .7], [2.76, .16, .4], [5.4, .06, .16]]) part(hz * q, v, Math.max(.2, long * t));
  }
  stop() { this.noise.stop(); this.hum.forEach(o => o.stop()); this.out.disconnect(); }
}

const AHEAD = 2.2;
/** El aparato: sintoniza, cruza emisoras con soplo entre medio y dice qué dato suena. Solo arranca tras un toque. */
export class Radio {
  private ctx: AudioContext | null = null; private volume!: GainNode; private meter!: AnalyserNode; private hiss!: GainNode; private safe!: DynamicsCompressorNode; private band: Band | null = null; private score: Score | null = null; private due = 0; private timer = 0; private queue: { at: number; say: Say }[] = []; private wave = new Float32Array(1024); private turn = 0;
  on = false; dial = 2; station: Station | null = null; level = .7; say: Say | null = null; failed = ''; onChange: () => void = () => {}; private get: Get;
  constructor(get: Get) { this.get = get; }
  async start() {
    if (!this.ctx) { const c = this.ctx = new AudioContext(); this.volume = c.createGain(); this.volume.gain.value = 0; this.safe = c.createDynamicsCompressor(); this.safe.threshold.value = -14; this.safe.ratio.value = 5; this.safe.attack.value = .01; this.safe.release.value = .4; this.meter = c.createAnalyser(); this.meter.fftSize = 2048; this.safe.connect(this.meter); this.safe.connect(this.volume); this.volume.connect(c.destination);
      const b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = b; n.loop = true; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .6; this.hiss = c.createGain(); this.hiss.gain.value = 0; n.connect(f); f.connect(this.hiss); this.hiss.connect(this.safe); n.start(); }
    const c = this.ctx; await c.resume(); this.on = true; this.volume.gain.setTargetAtTime(this.level, c.currentTime, .4); clearInterval(this.timer); this.timer = window.setInterval(() => this.fill(), 200); if (this.due < c.currentTime) this.due = c.currentTime + .1; this.tune(this.dial, true); this.onChange();
  }
  pause() { if (!this.ctx) return; this.on = false; this.volume.gain.setTargetAtTime(0, this.ctx.currentTime, .15); const c = this.ctx; setTimeout(() => { if (!this.on) { clearInterval(this.timer); void c.suspend().catch(() => {}); } }, 900); this.onChange(); }
  setLevel(v: number) { this.level = v; if (this.ctx && this.on) this.volume.gain.setTargetAtTime(v, this.ctx.currentTime, .05); this.onChange(); }
  /** `at` va de 0 al número de emisoras menos una; entre dos emisoras se oye el soplo. */
  tune(at: number, again = false) {
    this.dial = Math.max(0, Math.min(STATIONS.length - 1, at)); const near = Math.round(this.dial), far = Math.abs(this.dial - near) * 2, s = STATIONS[near], c = this.ctx;
    if (c && this.on) { this.hiss.gain.setTargetAtTime(.055 * far ** 1.5, c.currentTime, .06); if (s !== this.station || again && !this.score) void this.open(s); this.band?.out.gain.setTargetAtTime(1 - far ** 2 * .92, c.currentTime, .08); } else this.station = s;
    this.onChange();
  }
  private async open(s: Station) {
    const c = this.ctx!, mine = ++this.turn, old = this.band; this.station = s; this.score = null; this.band = null; this.queue = []; this.say = null; this.failed = ''; if (old) { old.out.gain.cancelScheduledValues(c.currentTime); old.out.gain.setTargetAtTime(0, c.currentTime, .22); setTimeout(() => old.stop(), 1800); } this.onChange();
    try { const score = await s.load(this.get); if (mine !== this.turn) return; this.band = new Band(c, this.safe, s.root); this.band.out.gain.value = 0; this.band.out.gain.setTargetAtTime(1 - (Math.abs(this.dial - Math.round(this.dial)) * 2) ** 2 * .92, c.currentTime, .5); this.score = score; this.due = c.currentTime + .25; this.fill(); } catch { if (mine === this.turn) this.failed = s.id; } this.onChange();
  }
  private fill() { const c = this.ctx; if (!c || !this.on || !this.score || !this.band) return; if (this.due < c.currentTime) this.due = c.currentTime + .05; while (this.due < c.currentTime + AHEAD) { const b = this.score(); this.band.play(b, this.due); this.queue.push({ at: this.due, say: b.say }); this.due += b.wait; } }
  /** Lo que suena en este instante y su volumen real, para la aguja. */
  read(): { say: Say | null; loud: number; fresh: boolean } {
    if (!this.ctx || !this.on) return { say: this.say, loud: 0, fresh: false }; let fresh = false; while (this.queue.length && this.queue[0].at <= this.ctx.currentTime) { this.say = this.queue.shift()!.say; fresh = true; }
    this.meter.getFloatTimeDomainData(this.wave); let s = 0; for (const v of this.wave) s += v * v; return { say: this.say, loud: Math.max(0, Math.min(1, 1 + Math.log10(Math.sqrt(s / this.wave.length) + 1e-6) / 1.9 + .12)), fresh };
  }
  /** Graba lo que suena, sin micrófono. */
  record(done: (b: Blob) => void): (() => void) | null {
    if (!this.ctx || !this.on || typeof MediaRecorder === 'undefined') return null; const to = this.ctx.createMediaStreamDestination(); this.safe.connect(to); const parts: Blob[] = [], type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(q => MediaRecorder.isTypeSupported(q)), r = new MediaRecorder(to.stream, type ? { mimeType: type, audioBitsPerSecond: 192_000 } : {}); r.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; r.onstop = () => { try { this.safe.disconnect(to); } catch { /* ya cerrado */ } if (parts.length) done(new Blob(parts, { type: r.mimeType })); }; r.start(); return () => { if (r.state !== 'inactive') r.stop(); };
  }
  dispose() { this.on = false; this.turn++; clearInterval(this.timer); const c = this.ctx; this.ctx = null; this.band = null; this.score = null; void c?.close().catch(() => {}); }
}
