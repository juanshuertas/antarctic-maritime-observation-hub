// SPDX-License-Identifier: AGPL-3.0-or-later
// La parte de las revistas que necesita navegador: trae datos y fotos, dibuja el nácar y arma el documento. Todo queda
// dentro del HTML, sin enlaces a imágenes, para que se pueda guardar y convertir en PDF.
import { ANTARCTICA } from '../../components/PassportArt';
import { TEXTURES, texture } from '../art';
import { loadFluid } from '../living/fluid';
import { DATA } from '../living/store';
import { editionHtml, setEditionLocale, topicById, type Made, type Photo, type Sign, type Topic, type Zone } from './edition';
import { photoShelf } from './edition-photos';
import { snapshot } from '../living/hub';
import { MORE, dossierEdition, lookOf, nowPlate, themeOf, visionEdition, type Dossier } from './edition-more';
import { LIVING, setReportLocale, type Rights, type Vision } from './magazine';
import type { Report, Scene } from './build';
import { weeklyHtml, type WeekData } from './weekly';
import { analysisById } from './analisis';
import { analysisHtml } from './analisis-kit';

const BASE = import.meta.env.BASE_URL, json = async (path: string) => { const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); }, soft = async (p: Promise<unknown>) => p.catch(() => null);
const keep = new Map<string, Promise<string>>();
/** Un archivo del sitio, metido en el documento. */
export const inlined = (path: string) => { if (!keep.has(path)) { const p = fetch(BASE + path).then(async r => { if (!r.ok) throw new Error(path); const b = await r.blob(); return new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); }); }); p.catch(() => keep.delete(path)); keep.set(path, p); } return keep.get(path)!; };
let shelf: Promise<Photo[]> | null = null;
export const photos = () => shelf ??= Promise.all([json(BASE + 'revista/fotos/index.json'), json(DATA + 'science/seabed/index.json').catch(() => ({ sites: [] }))]).then(([a, b]) => photoShelf(a.fotos, b)).catch(e => { shelf = null; throw e; });
const plates = new Map<number, Promise<string>>();
/** La textura de nácar del tema, ya dibujada: trazar miles de astillas en cada hoja sería lento. */
export const nacre = (i: number) => { if (!plates.has(i)) plates.set(i, (async () => { const u = URL.createObjectURL(new Blob([texture(TEXTURES[i][0], 3 + i, 900)], { type: 'image/svg+xml' })), im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 1200; c.getContext('2d')!.drawImage(im, 0, 0, 1200, 1200); URL.revokeObjectURL(u); return c.toDataURL('image/webp', .84); })().catch(() => '')); return plates.get(i)!; };
const io = { json: (p: string) => json(DATA + p), fluid: () => loadFluid([DATA + 'live/ocean/', DATA + 'science/']) };
const data = new Map<string, Promise<unknown>>();
const today = () => new Date().toISOString().slice(0, 10);
const kitFor = async (i: number, relief: string) => { const [font, nk, rel] = await Promise.all([inlined('fonts/Jost-Variable.woff2').catch(() => ''), nacre(i), relief ? inlined(relief).catch(() => '') : '']); return { font, nacre: nk, relief: rel, outline: ANTARCTICA, living: LIVING }; };
const withPictures = async (list: Photo[], tema: string) => Promise.all(list.filter(p => p.tema === tema).map(async p => ({ ...p, src: await inlined(p.archivo).catch(() => '') })));

/** Arma la revista de un tema. La misma semana y la misma semilla dan la misma revista. */
export async function makeEdition(id: string, o: { week: string; seed: number; sign: Sign; zone?: Zone; locale?: string }): Promise<Made & { topic: Topic }> {
  const t = topicById(id); if (!t) throw new Error(id); if (!data.has(id)) { const p = t.load(io); p.catch(() => data.delete(id)); data.set(id, p); }
  const [d, own, kit, now] = await Promise.all([data.get(id)!, photos().then(p => withPictures(p, id)), kitFor(t.nacre, id === 'fondo' ? 'data/science/antartida_sin_hielo.webp' : ''), soft(snapshot())]);
  setEditionLocale(o.locale ?? 'es-CO'); try { return { ...editionHtml(t, d, { week: o.week, seed: o.seed, day: today(), photos: own, kit, sign: o.sign, zone: o.zone, css: MORE, live: now ? nowPlate(now as Awaited<ReturnType<typeof snapshot>>, kit.outline, id) : '' }), topic: t }; } finally { setEditionLocale('es-CO'); }
}
type Moment = Awaited<ReturnType<typeof snapshot>> | null;
const dressed = async (id: string) => { const all = await photos(), look = lookOf(id, all), [own, kit, now] = await Promise.all([withPictures(all, themeOf(id)), kitFor(look.nacre, ''), soft(snapshot())]); return { own, kit, now: now as Moment }; };
/** Un tema del SCAR, con la línea gráfica de las demás. */
export async function makeVision(s: Scene, r: Report, v: Vision, k: Rights, week: string, locale = 'es-CO') { const { own, kit, now } = await dressed(v.id); setEditionLocale(locale); setReportLocale(locale); try { return visionEdition(s, r, v, k, own, kit, now, week); } finally { setEditionLocale('es-CO'); setReportLocale('es-CO'); } }
/** Auditoría y tablas de datos. */
export async function makeDossier(d: Dossier, week: string, locale = 'es-CO') { const { own, kit, now } = await dressed(d.id); setEditionLocale(locale); try { return dossierEdition(d, own, kit, now, week); } finally { setEditionLocale('es-CO'); } }
/** Arma la semanal. Lo que no responda llega vacío y la lámina lo dice. */
export async function makeWeekly(week: string, locale = 'es-CO') {
  const at = `${BASE}reports/${week}/`, audit = await json(at + 'audit.json'), [a, b] = audit.period as [string, string], next = new Date(Date.parse(`${b}T00:00Z`) + 864e5).toISOString().slice(0, 10);
  const usgs = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${a}&endtime=${next}&maxlatitude=-50&limit=200`, stop = new AbortController(), id = setTimeout(() => stop.abort(), 9000);
  const [ice, map, history, quakes, social, tle, edge, own, kit] = await Promise.all([soft(io.json('science/sea_ice_daily.json')), soft(json(at + 'data.geojson')), soft(io.json('live/history.json')), soft(fetch(usgs, { signal: stop.signal }).then(r => r.ok ? r.json() : null)), soft(io.json('live/social_pulse.geojson')), soft(io.json('live/satellites_tle.json')), soft(io.json('web/geojson/median_sea_ice_extents.geojson')), photos().then(p => withPictures(p, 'semanal')), kitFor(1, '')]); clearTimeout(id);
  // Lo que está en vivo solo sirve si es de esa semana o de hasta tres días después: si no, sería de otra semana.
  const fresh = (d: unknown) => { const q = d as { generated_utc?: string; fetched_at?: string; metadata?: { generated_utc?: string } } | null, t = q?.generated_utc ?? q?.fetched_at ?? q?.metadata?.generated_utc; return t && Date.parse(t) >= Date.parse(`${a}T00:00Z`) && Date.parse(t) < Date.parse(`${b}T00:00Z`) + 4 * 864e5 ? d : null; };
  const w: WeekData = { week, period: [a, b], audit, ice, map, history: (history as { daily?: unknown } | null)?.daily ? history : fresh(history), quakes: quakes ? { list: (quakes as { features: [] }).features, source: 'USGS, catálogo ComCat' } : null, social: fresh(social), tle: fresh(tle), edge };
  setEditionLocale(locale); try { return weeklyHtml(w, own, kit); } finally { setEditionLocale('es-CO'); }
}
export const freshWeekly = () => json(BASE + 'reports/index.json').then(d => (d.reports ?? []) as { week: string; period: [string, string] }[]).catch(() => []);
/** Una revista de análisis: texto fijo, con sus fotos, su letra y su nácar metidos en el documento. */
export async function makeAnalysis(id: string, locale = 'es-CO') {
  const a = analysisById(id); if (!a) throw new Error(id);
  const all = await photos(), own = await Promise.all(all.filter(p => a.photos.some(f => p.archivo.endsWith(`/${f}.webp`))).map(async p => ({ ...p, src: await inlined(p.archivo).catch(() => '') }))), kit = await kitFor(a.nacre, '');
  setEditionLocale(locale); try { return { ...analysisHtml(a, own, kit), id: a.id }; } finally { setEditionLocale('es-CO'); }
}
