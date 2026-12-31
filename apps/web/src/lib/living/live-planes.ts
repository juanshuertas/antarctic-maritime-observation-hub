// SPDX-License-Identifier: AGPL-3.0-or-later
// Aviones ahora mismo (adsb.fi, por la función services/edge/aviones-en-vivo) y lo necesario para mirarlos: geometría, enlaces y búsqueda.
export interface LivePlane { icao24: string; callsign: string | null; registration: string | null; aircraft_type: string | null; lat: number; lon: number; on_ground: boolean; altitude_ft: number | null; speed_kts: number | null; heading: number | null; climb_fpm: number | null; observed_at: string }
export interface LiveAnswer { source: string; at: string; aircraft: LivePlane[] }
const URL_ = 'https://zzynhovjmgbfalfglgko.supabase.co/functions/v1/aviones-en-vivo', RAD = Math.PI / 180, R = 6371.009;
/** Cada cuánto se pregunta. La función comparte la respuesta entre quienes miran lo mismo. */
export const LIVE_EVERY = 10_000, LIVE_NORTH = -20;
export async function askLive(q: { lat: number; lon: number } | { hex: string }, signal?: AbortSignal): Promise<LiveAnswer> {
  const s = 'hex' in q ? `hex=${q.hex}` : `lat=${q.lat.toFixed(2)}&lon=${q.lon.toFixed(2)}`, r = await fetch(`${URL_}?${s}`, { signal, cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<LiveAnswer>;
}
export const apart = (a: [number, number], b: [number, number]) => { const p = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(p))); };
/** Rumbo desde `a` hacia `b`, en grados desde el norte. */
export const toward = (a: [number, number], b: [number, number]) => { const d = (b[0] - a[0]) * RAD, p = a[1] * RAD, q = b[1] * RAD; return (Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / RAD + 360) % 360; };
export const ahead = ([lon, lat]: [number, number], heading: number, km: number): [number, number] => { const d = km / R, h = heading * RAD, p = lat * RAD, q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(h)), l = lon * RAD + Math.atan2(Math.sin(h) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q)); return [((l / RAD + 540) % 360) - 180, q / RAD]; };
const WINDS: [string, string][] = [['norte', 'north'], ['noreste', 'northeast'], ['este', 'east'], ['sureste', 'southeast'], ['sur', 'south'], ['suroeste', 'southwest'], ['oeste', 'west'], ['noroeste', 'northwest']];
export const wind = (deg: number, english: boolean) => WINDS[Math.round(((deg % 360) + 360) % 360 / 45) % 8][english ? 1 : 0];

/** «-62.2, -58.9», «62.2 S 58.9 O» o «geo:-62.2,-58.9». Devuelve [lon, lat]; no pregunta a ningún servicio. */
export function readPlace(text: string): [number, number] | null {
  let s = text.trim().replace(/^geo:/i, '').split(';')[0].replace(/[°º]/g, ' '); if (/^-?\d+,\d+\s*[NS]?\s+-?\d+,\d+\s*[EWO]?$/i.test(s)) s = s.replace(/,/g, '.'); // decimales con coma: «-62,2 -58,9»
  const m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*([NS])?\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*([EWO])?\s*$/i); if (!m) return null;
  const lat = m[2] ? Math.abs(Number(m[1])) * (/s/i.test(m[2]) ? -1 : 1) : Number(m[1]), lon = m[4] ? Math.abs(Number(m[3])) * (/[wo]/i.test(m[4]) ? -1 : 1) : Number(m[3]); return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
}
export type Look = '' | 'noche' | 'termica' | 'crt' | 'noir';
export const LOOKS: [Look, string, string][] = [['', 'Natural', 'Natural'], ['termica', 'Térmica (FLIR)', 'Thermal (FLIR)'], ['noche', 'Nocturna (NVG)', 'Night (NVG)'], ['noir', 'Noir', 'Noir'], ['crt', 'Tubo', 'CRT']];
export interface Shared { at?: [number, number, number]; layers?: string[]; look: Look; boxes: boolean; follow: string; /** cámara de la vista cercana, si está abierta */ camera?: string; /** día del año en «Antártida en 4D» */ day?: number }
/** La vista entera cabe en la dirección: lugar, capas, mirada y a quién se sigue. */
export function writeShare(q: URLSearchParams, s: Shared) {
  if (s.at) q.set('lugar', `${s.at[1].toFixed(3)},${s.at[0].toFixed(3)},${s.at[2].toFixed(2)}`); if (s.layers) q.set('capas', s.layers.join('.'));
  for (const [k, v] of [['mirada', s.look], ['recuadros', s.boxes ? '1' : ''], ['sigue', s.follow], ['camara', s.camera ?? ''], ['dia', s.day === undefined ? '' : String(Math.floor(s.day))]] as const) if (v) q.set(k, v); else q.delete(k); return q;
}
export function readShare(q: URLSearchParams, known?: Set<string>): Shared {
  const p = (q.get('lugar') ?? '').split(',').map(Number), look = q.get('mirada') ?? '', follow = q.get('sigue') ?? '', layers = (q.get('capas') ?? '').split('.').filter(id => /^[\w-]{1,60}$/.test(id) && (!known || known.has(id)));
  return { at: p.length === 3 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && p[2] > 0 ? [p[1], p[0], Math.min(60, p[2])] : undefined, layers: layers.length ? layers.slice(0, 80) : undefined, look: LOOKS.some(l => l[0] === look) ? look as Look : '', boxes: q.get('recuadros') === '1', follow: /^(p[0-9a-f]{6}|[sv]\d{1,12}|b-[a-z0-9-]{1,60})$/.test(follow) ? follow : '', ...(/^(detras|dentro|oblicua)$/.test(q.get('camara') ?? '') ? { camera: q.get('camara')! } : {}), ...(/^\d{1,3}$/.test(q.get('dia') ?? '') && Number(q.get('dia')) < 365 ? { day: Number(q.get('dia')) } : {}) };
}
