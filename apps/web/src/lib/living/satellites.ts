// SPDX-License-Identifier: AGPL-3.0-or-later
// Imágenes de satélite de NASA GIBS en el plano polar (EPSG:3031). El catálogo y las fechas se leen del propio
// servicio; si no responde, quedan los ocho sensores guardados en el repositorio. Aquí no se rellena nada:
// un día sin imagen se dice, y no se cambia por otro.
import { DATA } from './store';

export interface Sensor { id: string; title: string; theme: string; ranges: [string, string, string][]; latest: string | null; legend?: string }
export interface SatSpec { sensor: Sensor; date: string; other: string; split: number; veil: number }
export interface Shot { image: ImageBitmap | null; box: Box; date: string }
export type Box = [number, number, number, number];
export type SatState = 'loading' | 'ok' | 'empty' | 'error';

const HOME = 'https://gibs.earthdata.nasa.gov/', WMS = `${HOME}wms/epsg3031/best/wms.cgi`, EDGE = 4_194_304, DAY = 86_400_000;
export const FIRST_SENSOR = 'VIIRS_NOAA20_CorrectedReflectance_TrueColor';
export const THEMES: [string, string, string, RegExp][] = [
  ['foto', 'Fotos del día', 'Daily pictures', /CorrectedReflectance/], ['noche', 'De noche', 'Night', /DayNightBand/], ['hielo', 'Hielo marino', 'Sea ice', /Sea_Ice/],
  ['nieve', 'Nieve y glaciares', 'Snow and glaciers', /Snow|Ice_Velocity/], ['calor', 'Temperatura', 'Temperature', /Temp|Skin|Longwave/], ['nube', 'Nubes', 'Clouds', /Cloud/],
  ['aire', 'Aire', 'Air', /AOD|Aerosol|Angstrom|Dust|Carbon|Methane|Sulfur|Humidity/], ['orbita', 'Por dónde pasó', 'Where it passed', /OrbitTracks/], ['base', 'Mapas base', 'Base maps', /./]];
const themeOf = (id: string) => THEMES.find(t => t[3].test(id))![0];

const WORDS: [RegExp, string][] = [
  [/Corrected Reflectance/, 'Foto'], [/Orbit Tracks/, 'Órbita'], [/Ice Surface Temperature/, 'Temperatura del hielo'], [/Brightness Temperature for Sea Ice/, 'Brillo térmico del hielo marino'], [/Brightness Temperature/, 'Brillo térmico'],
  [/Sea Ice Concentration and Snow Extent/, 'Hielo marino y nieve'], [/Sea Ice Concentration/, 'Concentración de hielo marino'], [/Sea Ice Extent/, 'Extensión de hielo marino'], [/Snow Depth Over Ice/, 'Nieve sobre el hielo'], [/Snow Cover/, 'Cobertura de nieve'], [/Snow Extent/, 'Extensión de nieve'], [/Ice Velocity/, 'Velocidad del hielo'],
  [/Cloud Effective Radius/, 'Tamaño de gota de nube'], [/Cloud Optical Thickness/, 'Espesor de nube'], [/Cloud Top Height/, 'Altura de las nubes'], [/Cloud Top Temperature/, 'Temperatura de las nubes'], [/Cloud Top Pressure/, 'Presión en lo alto de la nube'], [/Cloud Water Path/, 'Agua en las nubes'], [/Cloud Phase Optical Properties/, 'Fase de la nube, óptica'], [/Cloud Phase/, 'Fase de la nube'], [/Cloud Multi Layer Flag/, 'Nubes en capas'], [/Total Cloud Fraction|Cloud Fraction/, 'Fracción de nubes'],
  [/Surface Skin Temperature/, 'Temperatura del suelo'], [/Surface Air Temperature/, 'Temperatura del aire'], [/Surface Relative Humidity|Relative Humidity/, 'Humedad relativa'], [/^Temperature/, 'Temperatura'], [/Outgoing Longwave Radiative Flux/, 'Calor que sale al espacio'],
  [/Aerosol Optical Depth/, 'Aerosoles'], [/Aerosol Type/, 'Tipo de aerosol'], [/Aerosol Angstrom Exponent/, 'Tamaño de aerosol'], [/Dust Score/, 'Polvo'], [/Carbon Monoxide/, 'Monóxido de carbono'], [/Methane/, 'Metano'], [/Sulfur Dioxide.*Difference/, 'Dióxido de azufre'],
  [/Black Marble Nighttime Blue\/Yellow Composite/, 'Luces de la noche'], [/At Sensor Radiance/, 'Luz de la noche medida'], [/Shaded Relief and Bathymetry/, 'relieve y fondo'], [/Shaded Relief/, 'relieve'], [/Coastlines/, 'Costas'], [/Graticule/, 'Meridianos y paralelos'], [/Land Water Map/, 'Tierra y agua'], [/Land Mask/, 'Tierra'],
  [/True Color/, 'color real'], [/\bDay\b(?!\/)/, 'día'], [/\bNight\b/, 'noche'], [/\bDaily\b/, 'diario'], [/\bMonthly\b/, 'mensual'], [/\bAscending\b/, 'subiendo'], [/\bDescending\b/, 'bajando'], [/\bBands\b/, 'bandas'], [/\bBand\b/, 'banda']];
export const sensorName = (s: Sensor, english: boolean) => english ? s.title : WORDS.reduce((v, [from, to]) => v.replace(from, to), s.title);

let pending: Promise<{ sensors: Sensor[]; whole: boolean }> | null = null;
/** Todas las capas polares que publica GIBS hoy, con sus fechas. */
export const loadSensors = () => pending ??= (async () => {
  try {
    const r = await fetch(`${HOME}wmts/epsg3031/best/1.0.0/WMTSCapabilities.xml`); if (!r.ok) throw new Error();
    const doc = new DOMParser().parseFromString(await r.text(), 'text/xml'), text = (e: Element, tag: string) => [...e.children].find(c => c.localName === tag)?.textContent ?? '';
    const sensors = [...doc.getElementsByTagNameNS('*', 'Layer')].map((e): Sensor => {
      const id = text(e, 'Identifier'), dim = [...e.children].find(c => c.localName === 'Dimension'), ranges = dim ? [...dim.children].filter(c => c.localName === 'Value').map(c => { const [a, b = a, p = 'P1D'] = (c.textContent ?? '').trim().split('/'); return [a.slice(0, 10), b.slice(0, 10), p] as [string, string, string]; }) : [];
      const legend = [...e.getElementsByTagNameNS('*', 'LegendURL')].map(l => l.getAttribute('xlink:href') ?? '').find(h => h.endsWith('_H.svg'));
      return { id, title: text(e, 'Title'), theme: themeOf(id), ranges, latest: ranges.length ? ranges.map(q => q[1]).sort().pop()! : null, ...(legend ? { legend } : {}) };
    });
    if (sensors.length < 8) throw new Error(); return { sensors, whole: true };
  } catch {
    const r = await fetch(`${DATA}science/gibs_sensors.json`); if (!r.ok) { pending = null; throw new Error('gibs'); }
    const list = (await r.json())['3031'] as { id: string; title: string; date: string | null }[];
    return { sensors: list.map(l => ({ id: l.id, title: l.title, theme: themeOf(l.id), ranges: [], latest: l.date })), whole: false };
  }
})();

const at = (d: string) => Date.parse(`${d}T00:00:00Z`), iso = (n: number) => new Date(n).toISOString().slice(0, 10);
export const shift = (d: string, days: number) => iso(at(d) + days * DAY);
/** Fecha real de la imagen que cubre ese día, o null si el satélite no publicó ninguna. */
export function covering(s: Sensor, day: string): string | null {
  if (!s.latest) return '';
  if (!s.ranges.length) return day <= iso(Date.now()) ? day : null; // catálogo guardado: solo la imagen dirá si hay
  for (const [a, b, period] of s.ranges) {
    if (period === 'P1M') { if (day >= a && day.slice(0, 7) <= b.slice(0, 7)) return `${day.slice(0, 7)}-01`; continue; }
    const step = Number(/^P(\d+)D$/.exec(period)?.[1] ?? 1); if (day < a || at(day) >= at(b) + step * DAY) continue;
    // Las compuestas de 8 días vuelven a empezar cada 1 de enero.
    const from = step === 8 ? Math.max(at(a), at(`${day.slice(0, 4)}-01-01`)) : at(a); return iso(from + Math.floor((at(day) - from) / DAY / step) * step * DAY);
  }
  return null;
}
export const firstDay = (s: Sensor) => s.ranges.map(r => r[0]).sort()[0];

export function imageUrl(s: Sensor, date: string, box: Box, w: number, h: number, format = 'image/png') {
  const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', CRS: 'EPSG:3031', BBOX: box.map(Math.round).join(','), WIDTH: String(w), HEIGHT: String(h), FORMAT: format, TRANSPARENT: 'true', STYLES: '', LAYERS: s.id }); if (date) q.set('TIME', date); return `${WMS}?${q}`;
}
/** `image` queda en null si la respuesta viene vacía: ese día no hay datos en esa zona. */
export async function takeShot(s: Sensor, day: string, box: Box, w: number, h: number, signal?: AbortSignal): Promise<Shot> {
  const date = covering(s, day); if (date === null) return { image: null, box, date: day };
  const r = await fetch(imageUrl(s, date, box, w, h), { signal }), kind = r.headers.get('content-type') ?? ''; if (!r.ok || !kind.startsWith('image/')) throw new Error('gibs');
  const image = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0, 96, 96);
  const px = g.getImageData(0, 0, 96, 96).data; let seen = false; for (let i = 0; i < px.length && !seen; i += 4) seen = px[i + 3] > 8 && px[i] + px[i + 1] + px[i + 2] > 12; return { image: seen ? image : null, box, date };
}
/** Recorta la vista a lo que cubre el servicio. */
export const clip = (b: Box): Box | null => { const c: Box = [Math.max(-EDGE, b[0]), Math.max(-EDGE, b[1]), Math.min(EDGE, b[2]), Math.min(EDGE, b[3])]; return c[2] - c[0] > 1000 && c[3] - c[1] > 1000 ? c : null; };

/** Lámina 4K de la vista: la imagen y un pie con sensor, fecha, fuente y extensión. */
export async function plate4k(spec: SatSpec, box: Box, english: boolean): Promise<Blob> {
  const ratio = (box[3] - box[1]) / (box[2] - box[0]), w = Math.round(3840 * Math.min(1, 1 / ratio)), h = Math.round(w * ratio), foot = 150, days = spec.other ? [spec.date, spec.other] : [spec.date], shots = await Promise.all(days.map(d => takeShot(spec.sensor, d, box, w, h)));
  if (!shots.some(s => s.image)) throw new Error('vacía');
  const c = document.createElement('canvas'); c.width = w; c.height = h + foot; const g = c.getContext('2d')!; g.fillStyle = '#03040c'; g.fillRect(0, 0, w, h + foot); const edge = spec.other ? Math.round(w * spec.split) : w;
  shots.forEach((s, i) => { if (!s.image) return; g.save(); g.beginPath(); g.rect(i ? edge : 0, 0, i ? w - edge : edge, h); g.clip(); g.drawImage(s.image, 0, 0, w, h); g.restore(); }); if (spec.other) { g.fillStyle = '#fff'; g.fillRect(edge - 2, 0, 4, h); }
  g.fillStyle = '#fff'; g.font = `600 ${Math.min(44, w / 52)}px Jost, system-ui, sans-serif`; g.fillText(`${sensorName(spec.sensor, english)}  ${shots.map(s => (s.date || (english ? 'no date' : 'sin fecha')) + (s.image ? '' : english ? ' (no image)' : ' (sin imagen)')).join('  |  ')}`, 40, h + 62);
  g.fillStyle = '#c9cdf0'; g.font = `400 ${Math.min(30, w / 80)}px Jost, system-ui, sans-serif`; g.fillText(`NASA EOSDIS GIBS / Worldview · ${spec.sensor.id} · EPSG:3031 · ${box.map(v => Math.round(v / 1000)).join(', ')} km · OLEA`, 40, h + 112);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('png')), 'image/png'));
}
