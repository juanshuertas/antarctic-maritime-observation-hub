// SPDX-License-Identifier: AGPL-3.0-or-later
// Cuadros de fluidos: miles de trazos que siguen un campo real (corriente SMOC o viento GFS) en el
// plano polar. El rumbo y la rapidez son del dato; el color, el grosor y el fondo, decisiones de obra.
// La misma semilla da siempre el mismo cuadro. Versión de 8K y con bucle: art/render/fluids.py.
import { loadPolarSmoc, samplePolarSmoc, toPolar } from '../polar-smoc-field';
import { loadFrozenWind, sampleFrozenWind } from '../olea-frozen-gfs-preview';
import { planeField, samplePlane, type PlaneField } from './flow';

export type Medium = 'corriente' | 'viento';
export interface Ink { name: string; ground: string; strokes: string[]; land: number; blend: GlobalCompositeOperation; alpha: number }
export const INKS: Record<string, Ink> = {
  patina: { name: 'Pátina', ground: '#071a1c', strokes: ['#12494c', '#1f7a73', '#4fb39a', '#d08a4e', '#ffd9a0'], land: .5, blend: 'lighter', alpha: .2 },
  tinta: { name: 'Tinta', ground: '#f1ece0', strokes: ['#9fb0bd', '#5d7f9c', '#2f5a86', '#173a66', '#0b1c3d'], land: 1, blend: 'multiply', alpha: .3 },
  tricolor: { name: 'Tricolor', ground: '#050b2b', strokes: ['#123a9c', '#2b63d9', '#ffcd00', '#ffe27a', '#ef3340'], land: .42, blend: 'lighter', alpha: .2 },
  aurora: { name: 'Aurora', ground: '#070a1f', strokes: ['#25306e', '#3f6bb0', '#3fc7a0', '#a4f29b', '#f4c8ff'], land: .4, blend: 'lighter', alpha: .18 },
  bruma: { name: 'Bruma', ground: '#e9edf0', strokes: ['#c3cdd4', '#93a3ae', '#667985', '#3c4e5a', '#c4432b'], land: 1, blend: 'multiply', alpha: .28 },
};
export interface View { name: string; lon: number; lat: number; km: number }
export const VIEWS: Record<string, View> = {
  todo: { name: 'Todo el océano Austral', lon: 0, lat: -90, km: 8600 }, drake: { name: 'Paso Drake', lon: -62, lat: -58.5, km: 2300 }, scotia: { name: 'Mar de Scotia', lon: -45, lat: -58, km: 2600 },
  weddell: { name: 'Mar de Weddell', lon: -40, lat: -68, km: 2900 }, ross: { name: 'Mar de Ross', lon: -175, lat: -70, km: 3000 }, indico: { name: 'Sector índico', lon: 75, lat: -61, km: 3300 },
};
export interface Work { id: string; title: string; medium: Medium; view: string; ink: string; seed: number }
export const WORKS: Work[] = [
  { id: 'anillo', title: 'El anillo del sur', medium: 'corriente', view: 'todo', ink: 'patina', seed: 1959 }, { id: 'cincuenta', title: 'Los cincuenta aulladores', medium: 'viento', view: 'todo', ink: 'tinta', seed: 50 },
  { id: 'drake', title: 'Paso Drake', medium: 'corriente', view: 'drake', ink: 'tricolor', seed: 2014 }, { id: 'scotia', title: 'Arco de Scotia', medium: 'corriente', view: 'scotia', ink: 'aurora', seed: 1902 },
  { id: 'weddell', title: 'Giro de Weddell', medium: 'corriente', view: 'weddell', ink: 'bruma', seed: 1915 }, { id: 'ross', title: 'Viento de Ross', medium: 'viento', view: 'ross', ink: 'aurora', seed: 1841 },
];

const cache: Partial<Record<Medium, Promise<{ field: PlaneField; source: string; time: string }>>> = {};
export const loadMedium = (m: Medium) => cache[m] ??= (m === 'corriente'
  ? loadPolarSmoc().then(s => ({ field: planeField((lon, lat) => samplePolarSmoc(s, lon, lat), s.half, s.step), source: 'Corriente superficial SMOC, Météo-France, vía Open-Meteo (CC BY 4.0)', time: s.valid_time_utc }))
  : loadFrozenWind().then(() => ({ field: planeField(sampleFrozenWind, 4_600_000, 50_000), source: 'Viento a 10 m, NOAA GFS (dominio público)', time: '2026-12-18T12:00Z' })));

export function random(seed: number) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

let relief: Promise<HTMLImageElement> | null = null;
const loadRelief = () => relief ??= (async () => { const i = new Image(); i.src = import.meta.env.BASE_URL + 'data/science/antartida_hielo.webp'; await i.decode(); return i; })();
const RELIEF_HALF = 4_524_000;

/** Pinta por tandas para que se vea crecer; `step` devuelve false al terminar. */
export async function prepare(canvas: HTMLCanvasElement, work: Pick<Work, 'medium' | 'view' | 'ink' | 'seed'>, size: number) {
  const [{ field, source, time }, image] = await Promise.all([loadMedium(work.medium), loadRelief()]), ink = INKS[work.ink], view = VIEWS[work.view], rnd = random(work.seed);
  canvas.width = canvas.height = size; const g = canvas.getContext('2d')!, [cx, cy] = toPolar(view.lon, view.lat), span = view.km * 1000, scale = size / span, X = (x: number) => (x - cx) * scale + size / 2, Y = (y: number) => size / 2 - (y - cy) * scale;
  g.fillStyle = ink.ground; g.fillRect(0, 0, size, size);
  const total = view.km > 5000 ? 15_000 : 9_000, whole = view.lat === -90, rim = whole ? (work.medium === 'viento' ? 3_420_000 : 4_250_000) : Infinity, steps = 90, out = new Float64Array(2), fast = work.medium === 'viento' ? 16 : .42, hop = span / 620; let done = 0;
  const land = () => {
    // Tierra y hielo: el relieve trazado, recortado donde el mar no llega.
    const c = document.createElement('canvas'); c.width = c.height = size; const q = c.getContext('2d', { willReadFrequently: true })!, k = 2 * RELIEF_HALF * scale; q.drawImage(image, X(-RELIEF_HALF), Y(RELIEF_HALF), k, k); const px = q.getImageData(0, 0, size, size), d = px.data;
    const light = ink.blend === 'multiply'; for (let i = 0; i < d.length; i += 4) { const x = i / 4 % size, y = Math.floor(i / 4 / size), wx = (x - size / 2) / scale + cx, wy = (size / 2 - y) / scale + cy, far = Math.hypot(wx, wy), pale = d[i] > 128 && far < 4_300_000; if (!pale) { d[i + 3] = 0; continue; } if (light) d[i + 3] = 235; else { d[i] *= ink.land; d[i + 1] *= ink.land * 1.02; d[i + 2] *= ink.land * 1.08; } }
    q.putImageData(px, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.drawImage(c, 0, 0);
  };
  const step = (batch: number): boolean => {
    g.globalCompositeOperation = ink.blend; g.lineCap = g.lineJoin = 'round';
    for (let n = 0; n < batch && done < total; n++, done++) {
      let x: number, y: number; if (whole) { const r = rim * Math.sqrt(rnd()), a = rnd() * 6.2831853; x = r * Math.sin(a); y = r * Math.cos(a); } else { x = cx + (rnd() - .5) * span * 1.1; y = cy + (rnd() - .5) * span * 1.1; }
      const mix = (rnd() + rnd() - 1) * 1.15, edge = rim * (1 - .1 * rnd() ** 2), weight = .35 + 1.5 * rnd() ** 3, length = steps * (.35 + rnd() * .65); let bin = -1, drawing = false;
      for (let k = 0; k < length; k++) {
        if (!samplePlane(field, x, y, out)) break; const v = Math.hypot(out[0], out[1]); if (v < fast * .02) break;
        const tint = Math.max(0, Math.min(ink.strokes.length - 1, Math.floor(Math.sqrt(v / fast) * ink.strokes.length * .82 + mix)));
        if (tint !== bin) { if (drawing) g.stroke(); bin = tint; g.beginPath(); g.moveTo(X(x), Y(y)); drawing = true; g.strokeStyle = ink.strokes[tint]; g.globalAlpha = ink.alpha * (1 + tint * .28); g.lineWidth = Math.max(.35, weight * size / 1500 * (.6 + tint * .22)); }
        x += out[0] / v * hop; y += out[1] / v * hop; if (Math.hypot(x, y) > edge) break; g.lineTo(X(x), Y(y));
      }
      if (drawing) g.stroke();
    }
    if (done < total) return true; land(); g.globalAlpha = 1; return false;
  };
  return { step, source, time, progress: () => done / total };
}

/** Lámina para imprimir: el cuadro con margen y su ficha. */
export function plate(canvas: HTMLCanvasElement, title: string, lines: string[], ground: string): HTMLCanvasElement {
  const s = canvas.width, m = Math.round(s * .07), foot = Math.round(s * .13), c = document.createElement('canvas'); c.width = s + 2 * m; c.height = s + m + foot; const g = c.getContext('2d')!;
  const dark = parseInt(ground.slice(1, 3), 16) < 128; g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); g.drawImage(canvas, m, m); g.fillStyle = dark ? '#f3efe6' : '#16232c';
  g.font = `400 ${Math.round(s * .034)}px 'DM Serif Display',Georgia,serif`; g.fillText(title, m, s + m + foot * .42); g.font = `400 ${Math.round(s * .0125)}px system-ui,sans-serif`; g.globalAlpha = .82; lines.forEach((l, i) => g.fillText(l, m, s + m + foot * (.6 + i * .15))); return c;
}
