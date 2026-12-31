// SPDX-License-Identifier: AGPL-3.0-or-later
// Geometría de la vista cercana: marcos locales este-arriba-sur sobre una esfera, a escala real y sin temblor.
import * as THREE from 'three';
import type { Shape } from './fleet';
import { ahead } from './live-planes';
export type Mode = 'detras' | 'dentro' | 'oblicua';
export const MODES: Mode[] = ['detras', 'dentro', 'oblicua'];
export type TrackKind = 'plane' | 'ship' | 'satellite' | 'site';
export interface Target { /** el mismo identificador que viaja en el enlace */ key: string; kind: TrackKind; id: string; title: string; lon: number; lat: number; km: number; heading: number | null; speedKt: number | null; climbFpm?: number | null; time: string; props: Record<string, unknown>; layer: string; trail?: [number, number, number][] }
export const R = 6371, RAD = Math.PI / 180;
const good = (...v: number[]) => v.every(Number.isFinite);
/** Punto en kilómetros desde el centro de la Tierra. */
export const ecef = (lon: number, lat: number, km = 0, out = new THREE.Vector3()) => { const r = R + km, a = lon * RAD, b = lat * RAD; return out.set(r * Math.cos(b) * Math.cos(a), r * Math.cos(b) * Math.sin(a), r * Math.sin(b)); };
/** Columnas: este, arriba, sur. */
export const basis = (lon: number, lat: number, out = new THREE.Matrix4()) => { const a = lon * RAD, b = lat * RAD, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b); return out.set(-sa, cb * ca, sb * ca, 0, ca, cb * sa, sb * sa, 0, 0, sb, -cb, 0, 0, 0, 0, 1); };
/** De coordenadas al marco local de `o`: x este, y arriba, z sur, en km. */
export function local(o: [number, number, number], lon: number, lat: number, km = 0, out = new THREE.Vector3()) { const b = basis(o[0], o[1]).transpose(); return ecef(lon, lat, km, out).sub(ecef(o[0], o[1], o[2])).applyMatrix4(b); }
/** Lleva lo construido alrededor de `from` al marco de `to`. */
export function carry(from: [number, number, number], to: [number, number, number], out = new THREE.Matrix4()) { const back = basis(to[0], to[1]).transpose(), turn = back.clone().multiply(basis(from[0], from[1])), p = ecef(...from).sub(ecef(...to)).applyMatrix4(back); return out.copy(turn).setPosition(p); }
/** Dónde va ahora: avanza con su último rumbo y velocidad, hasta `limit` segundos. Nunca devuelve NaN. */
export function coast(t: Pick<Target, 'lon' | 'lat' | 'km' | 'heading' | 'speedKt' | 'climbFpm' | 'time'>, now: number, limit: number): [number, number, number] {
  const s = Math.min(limit, Math.max(0, (now - Date.parse(t.time)) / 1000)), v = t.speedKt ?? 0; if (!good(s, v) || t.heading === null || !Number.isFinite(t.heading) || v <= 0) return [t.lon, t.lat, t.km];
  const [lon, lat] = ahead([t.lon, t.lat], t.heading, v * 1.852 * s / 3600), km = Math.max(0, t.km + (t.climbFpm ?? 0) * Math.min(20, s) / 60 * .0003048); return good(lon, lat, km) ? [lon, lat, km] : [t.lon, t.lat, t.km];
}
export interface Rig { eye: THREE.Vector3; look: THREE.Vector3; hide: boolean }
/** Puesto de la cámara en el marco del objetivo, en km. `turn` y `tilt` son de la mano; `zoom` va en largos del modelo. */
export function rig(mode: Mode, kind: TrackKind, s: Shape, heading: number, turn: number, tilt: number, zoom: number): Rig {
  const size = Math.max(s.length, s.span) / 1000, a = heading * RAD + turn, eye = new THREE.Vector3(), look = new THREE.Vector3();
  if (mode === 'dentro') { const up = kind === 'ship' ? s.length * .055 + 17 : kind === 'site' ? 12 : kind === 'plane' ? s.length * .03 : -s.length * .3, front = kind === 'ship' ? s.length * .1 : kind === 'site' ? 0 : s.length * .48; eye.set(Math.sin(heading * RAD) * front / 1000, up / 1000, -Math.cos(heading * RAD) * front / 1000); const e = (kind === 'satellite' ? -.62 : kind === 'plane' ? -.09 : -.05) + tilt; look.copy(eye).add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))); return { eye, look, hide: true }; }
  const far = size * zoom; if (mode === 'oblicua') { const e = 55 * RAD; eye.set(0, Math.sin(e) * far, Math.cos(e) * far); return { eye, look, hide: false }; } // 35° desde la vertical y el norte arriba
  const e = Math.max(-.25, Math.min(1.45, (kind === 'satellite' ? .5 : kind === 'site' ? .38 : .2) + tilt)); eye.set(-Math.sin(a) * Math.cos(e) * far, Math.sin(e) * far, Math.cos(a) * Math.cos(e) * far); return { eye, look, hide: false };
}
/** La cámara no entra en la montaña: siempre queda `gap` km por encima del suelo que tiene debajo. */
export const clear = (eyeKm: number, groundKm: number, gap: number) => Math.max(eyeKm, (Number.isFinite(groundKm) ? groundKm : 0) + gap);
