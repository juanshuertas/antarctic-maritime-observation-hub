// SPDX-License-Identifier: AGPL-3.0-or-later
// Cuándo pasa un satélite sobre un punto: sale, llega a lo más alto y se pone. Calculado con SGP4; no tiene en cuenta montañas ni edificios.
import { degreesToRadians, ecfToLookAngles, eciToEcf, gstime, propagate, type twoline2satrec } from 'satellite.js';
export type Orbit = ReturnType<typeof twoline2satrec>;
export interface Moment { at: number; az: number; el: number }
export interface Pass { name: string; norad: number; epoch: string; rise: Moment; peak: Moment; set: Moment; km: number; /** iluminado por el sol con el cielo oscuro abajo: podría verse sin ayuda */ visible: boolean }
const DEG = 180 / Math.PI, DAY = 86_400_000;
/** Dirección del Sol en el marco inercial (error menor a 0,02°). */
export function sunAt(ms: number): [number, number, number] { const n = ms / DAY - 10957.5, L = (280.46 + .9856474 * n) / DEG, g = (357.528 + .9856003 * n) / DEG, l = L + (1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) / DEG, e = 23.439 / DEG; return [Math.cos(l), Math.cos(e) * Math.sin(l), Math.sin(e) * Math.sin(l)]; }
export const sunHeight = (lat: number, lon: number, ms: number) => { const s = sunAt(ms), t = gstime(new Date(ms)) + lon / DEG, a = lat / DEG; return Math.asin(Math.cos(a) * Math.cos(t) * s[0] + Math.cos(a) * Math.sin(t) * s[1] + Math.sin(a) * s[2]) * DEG; };
export function passesOf(o: { name: string; norad: number; epoch: string; orbit: Orbit }, lat: number, lon: number, from: number, hours: number, floor = 10, most = 3): Pass[] {
  const me = { latitude: degreesToRadians(lat), longitude: degreesToRadians(lon), height: 0 }, out: Pass[] = [], step = 60_000;
  const look = (ms: number) => { const s = propagate(o.orbit, new Date(ms)); if (!s?.position || !Number.isFinite(s.position.x)) return null; const q = ecfToLookAngles(me, eciToEcf(s.position, gstime(new Date(ms)))); return Number.isFinite(q.elevation) ? { at: ms, az: (q.azimuth * DEG + 360) % 360, el: q.elevation * DEG, km: q.rangeSat, r: s.position } : null; };
  const cross = (a: number, b: number) => { const up = (look(b)?.el ?? -90) > floor; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (((look(m)?.el ?? -90) > floor) === up) b = m; else a = m; } return look(b)!; };
  const round = (m: { at: number; az: number; el: number }): Moment => ({ at: Math.round(m.at), az: Math.round(m.az), el: Math.round(m.el * 10) / 10 }); let was = look(from), start = was && was.el > floor ? was : null;
  for (let t = from + step; t <= from + hours * 3_600_000 && out.length < most; t += step) {
    const now = look(t); if (!now) { was = null; start = null; continue; } if (was && was.el <= floor && now.el > floor) start = cross(t - step, t);
    if (start && was && was.el > floor && now.el <= floor) { const end = cross(t - step, t); let a = start.at, b = end.at; for (let i = 0; i < 24; i++) { const p = a + (b - a) / 3, q = b - (b - a) / 3; if ((look(p)?.el ?? -90) < (look(q)?.el ?? -90)) a = p; else b = q; } const top = look((a + b) / 2)!, s = sunAt(top.at), dot = top.r.x * s[0] + top.r.y * s[1] + top.r.z * s[2], off = Math.sqrt(Math.max(0, top.r.x ** 2 + top.r.y ** 2 + top.r.z ** 2 - dot * dot));
      out.push({ name: o.name, norad: o.norad, epoch: o.epoch, rise: round(start), peak: round(top), set: round(end), km: Math.round(top.km), visible: (dot > 0 || off > 6371) && sunHeight(lat, lon, top.at) < -6 }); start = null; }
    was = now;
  }
  return out;
}
