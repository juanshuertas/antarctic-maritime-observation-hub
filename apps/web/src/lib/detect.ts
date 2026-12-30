// SPDX-License-Identifier: AGPL-3.0-or-later
// Etiquetado automático en el propio aparato. La imagen no sale del teléfono.
// Etapas: características y cajas (D-FINE nano, Apache-2.0, COCO), memoria entre cuadros y decisión.
// COCO no conoce témpanos ni pingüinos: por eso un ave se anota como «ave» y nada más.
import { heavy } from './device';
export interface Box { label: string; score: number; x: number; y: number; w: number; h: number }
export interface Track extends Box { id: number; seen: number; missed: number; votes: Record<string, number> }
export interface Reading { tracks: Track[]; people: Box[]; ms: number }

const NAMES: Record<string, string> = { bird: 'ave', boat: 'barco', airplane: 'avión', car: 'vehículo', truck: 'vehículo', bus: 'vehículo', dog: 'animal', sheep: 'animal', bear: 'animal', cow: 'animal' };
export const KINDS: Record<string, [string, string]> = { ave: ['Fauna', 'Aves marinas'], barco: ['Actividad humana', 'Buque avistado'], avión: ['Actividad humana', 'Aeronave'], vehículo: ['Actividad humana', 'Base, refugio o campamento'] };
const iou = (a: Box, b: Box) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a.w * a.h + b.w * b.h - i); };

/** Memoria: une la caja nueva con la de antes, suaviza su lugar y vota el nombre. */
export class Memory {
  private next = 1; tracks: Track[] = [];
  /** Un objeto cuenta cuando se vio en tres cuadros. */
  get firm() { return this.tracks.filter(t => t.seen >= 3 && t.missed < 3); }
  update(boxes: Box[]): Track[] {
    const free = new Set(boxes);
    for (const t of [...this.tracks].sort((a, b) => b.seen - a.seen)) {
      let best: Box | null = null, top = .25; for (const b of free) { const v = iou(t, b); if (v > top) { top = v; best = b; } }
      if (!best) { t.missed++; continue; } free.delete(best); const k = .55; t.x += (best.x - t.x) * k; t.y += (best.y - t.y) * k; t.w += (best.w - t.w) * k; t.h += (best.h - t.h) * k; t.score += (best.score - t.score) * .4; t.seen++; t.missed = 0;
      t.votes[best.label] = (t.votes[best.label] ?? 0) + best.score; t.label = Object.entries(t.votes).sort((a, b) => b[1] - a[1])[0][0];
    }
    for (const b of free) this.tracks.push({ ...b, id: this.next++, seen: 1, missed: 0, votes: { [b.label]: b.score } });
    this.tracks = this.tracks.filter(t => t.missed < 6); return this.tracks;
  }
}
type Raw = { score: number; label: string; box: { xmin: number; ymin: number; xmax: number; ymax: number } }[];
let loading: Promise<(c: HTMLCanvasElement) => Promise<{ boxes: Box[]; people: Box[] }>> | null = null;
export const loadDetector = (progress?: (percent: number) => void) => loading ??= (async () => {
  const { pipeline, env } = await import('@huggingface/transformers'); env.allowLocalModels = false;
  const run = await pipeline('object-detection', 'onnx-community/dfine_n_coco-ONNX', { dtype: 'fp32', progress_callback: (p: { status: string; progress?: number }) => { if (p.status === 'progress' && p.progress) progress?.(Math.round(p.progress)); } });
  return async (c: HTMLCanvasElement) => {
    const out = await run(c.toDataURL('image/jpeg', .85), { threshold: .35 }) as unknown as Raw, all = out.map(o => ({ name: o.label, box: { label: NAMES[o.label] ?? '', score: o.score, x: o.box.xmin / c.width, y: o.box.ymin / c.height, w: (o.box.xmax - o.box.xmin) / c.width, h: (o.box.ymax - o.box.ymin) / c.height } }));
    return { boxes: all.filter(a => a.box.label && a.box.score >= .36).map(a => a.box), people: all.filter(a => a.name === 'person').map(a => a.box) };
  };
})().catch(e => { loading = null; throw e; });
const LINKS = new Set(['o', 'y', 'de', 'del', 'a']);
export const plural = (label: string) => label.split(' ').map(w => LINKS.has(w) ? w : w.replace(/ón$/, 'ones').replace(/([aeiouóé])$/, '$1s').replace(/([^aeiousé])$/, '$1es')).join(' ');
export const sayCounts = (counts: Iterable<[string, number]>) => [...counts].map(([k, n]) => `${n} ${n === 1 ? k : plural(k)}`);
export const countLabels = (tracks: { label: string }[]) => { const m = new Map<string, number>(); for (const t of tracks) m.set(t.label, (m.get(t.label) ?? 0) + 1); return sayCounts(m); };

/** Una foto 360 (casi el doble de ancha que de alta, o más) se lee por ventanas que se solapan y dan la vuelta. */
export const isPanorama = (w: number, h: number) => w / h >= 1.9;
export interface Window { x: number; width: number }
/** `closed`: la foto da la vuelta. Una vista ancha de pantalla no la da, y sus bordes no se juntan. */
export const windowsOf = (w: number, h: number, closed = true): Window[] => { if (!isPanorama(w, h)) return [{ x: 0, width: w }]; const width = Math.min(w, Math.round(h * 1.2)); if (!closed) { const n = Math.max(2, Math.ceil((w - width) / (width * .7)) + 1); return Array.from({ length: n }, (_, i) => ({ x: Math.round(i * (w - width) / (n - 1)), width })); } const n = Math.max(1, Math.ceil(w / (width * .7))); return Array.from({ length: n }, (_, i) => ({ x: Math.round(i * w / n), width })); };
/** Pasa las cajas de cada ventana a la foto entera. La que quedó cortada en un borde se deja a la ventana vecina, que la ve completa. */
export function joinWindows(parts: { window: Window; boxes: Box[] }[], w: number, closed = true, same = .45): Box[] {
  const all = parts.flatMap(({ window: v, boxes }) => boxes.filter(b => v.width >= w || b.w >= .3 || (b.x > .004 || !closed && v.x <= w * .001) && (b.x + b.w < .996 || !closed && v.x + v.width >= w * .999)).map(b => { const x = (v.x + b.x * v.width) / w; return { ...b, x: closed && x >= 1 ? x - 1 : x, w: b.w * v.width / w }; })).sort((a, b) => b.score - a.score), kept: Box[] = [];
  for (const b of all) if (kept.every(k => k.label !== b.label || (closed ? [-1, 0, 1] : [0]).every(s => iou(k, { ...b, x: b.x + s }) < same))) kept.push(b);
  return kept;
}

/** Vocabulario del ojo grande (OWLv2, Apache-2.0): palabras sueltas, sin listas cerradas. Nunca personas. */
export const POLAR_WORDS: Record<string, [string, number]> = {
  'a photo of a penguin': ['pingüino', .3], 'a photo of a seal': ['foca', .34], 'a photo of a whale': ['ballena', .22], 'a photo of a flying bird': ['ave', .26], 'a photo of an iceberg': ['témpano', .26], 'a photo of a ship': ['barco', .3], 'a photo of a small boat': ['bote', .32], 'a photo of an airplane': ['avión', .36], 'a photo of a helicopter': ['helicóptero', .36], 'a photo of a truck': ['vehículo', .3],
  'a photo of a building': ['edificio', .27], 'a photo of a shipping container': ['contenedor', .27], 'a photo of a storage tank': ['tanque o domo', .27], 'a photo of a pier': ['muelle', .28], 'a photo of a snowy mountain': ['montaña nevada', .28], 'a photo of a hill': ['colina', .33], 'a photo of a rock': ['roca', .3], 'a photo of an antenna': ['antena', .28], 'a photo of a crane': ['grúa', .28], 'a photo of a flag': ['bandera', .32], 'a photo of a lifeboat': ['bote salvavidas', .3], 'a photo of a ship deck': ['cubierta', .3], 'a photo of a person': ['', .2] };
/** De cada diez fotos marcadas, cuántas eran. Medido con fotos que otra gente identificó (science/ojo_polar_calibracion.json). Los demás nombres no se han medido. */
export const TRUST: Record<string, number> = { pingüino: 8, foca: 9, ballena: 9, ave: 10 };
export const trustNote = (labels: Iterable<string>, english: boolean) => { const l = [...new Set(labels)].filter(k => TRUST[k]); return l.length ? `${english ? ' Tested on open photos: out of 10 marked, right in ' : ' Probado con fotos abiertas: de 10 marcadas, acierta en '}${l.map(k => `${TRUST[k]} (${k})`).join(', ')}.` : ''; };
export interface LookHow { closed?: boolean; step?: (done: number, all: number) => void; cover?: (person: Box) => void }
export type Look = ((c: HTMLCanvasElement, how?: LookHow) => Promise<Box[]>) & { /** Modelo chico: solo aves, barcos, aviones y vehículos. */ small: boolean };
let polar: Promise<Look> | null = null;
/** Lee por ventanas lo que sea más ancho que alto. Una foto 360 equirectangular se corta antes en vistas derechas.
 * `closed: false` es para una vista de pantalla. `cover` avisa dónde hay una persona solo para taparla: nunca se cuenta. */
export const loadPolarEye = (progress?: (percent: number) => void) => polar ??= (async () => {
  const { pipeline, env } = await import('@huggingface/transformers'); env.allowLocalModels = false; const sizes = new Map<string, [number, number]>();
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => { if (p.status !== 'progress' || !p.file || !p.total) return; sizes.set(p.file, [p.loaded ?? 0, p.total]); const [a, b] = [...sizes.values()].reduce((q, v) => [q[0] + v[0], q[1] + v[1]], [0, 0]); if (b > 5e7) progress?.(Math.round(a / b * 100)); }, id = 'onnx-community/owlv2-base-patch16-ensemble-ONNX', adapter = await (navigator as unknown as { gpu?: { requestAdapter: () => Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null);
  // El archivo anterior del modelo (Xenova) ya no abre con el motor actual: por eso no reconocía nada. Este es el mismo OWLv2, exportado de nuevo.
  // Sin tarjeta gráfica compatible, OWLv2 no cabe o tarda minutos por cuadro: ahí lee el modelo chico, que sí conoce barcos, aves, aviones y vehículos.
  const words = Object.keys(POLAR_WORDS), light = heavy.failed('ojo'), opened = adapter && !light ? await (heavy.start('ojo'), pipeline('zero-shot-object-detection', id, { device: 'webgpu', dtype: adapter.features.has('shader-f16') ? 'q4f16' : 'q4', progress_callback })).catch(e => { console.warn('OLEA, ojo polar:', e); heavy.ok('ojo'); return null; }) : null; let run = opened; if (!run) await loadDetector(progress);
  /** Un pedazo de imagen, completado a un cuadrado como espera el modelo: así las cajas salen en la misma escala. */
  const read = async (from: HTMLCanvasElement, w: number, h: number, cover?: (b: Box) => void) => {
    // El chico confunde témpanos con barcos: se le exige más.
    const plain = async () => { const { boxes, people } = await (await loadDetector())(from); if (cover) people.forEach(cover); return boxes.filter(b => b.score >= .55); }; if (!run) return plain();
    const k = document.createElement('canvas'), side = k.width = k.height = Math.max(w, h), g = k.getContext('2d')!; g.fillStyle = '#808080'; g.fillRect(0, 0, side, side); g.drawImage(from, 0, 0);
    let out: Raw; try { out = await run(k.toDataURL('image/jpeg', .9), words, { threshold: .2 }) as unknown as Raw; heavy.ok('ojo'); } catch (e) { heavy.ok('ojo'); console.warn('OLEA, ojo polar:', e); run = null; look.small = true; return plain(); } const all: Box[] = [];
    for (const o of out) { const [label, min] = POLAR_WORDS[o.label] ?? ['', 1]; if (label && o.score < min) continue; const x = Math.max(0, o.box.xmin / w), y = Math.max(0, o.box.ymin / h), b = { label, score: o.score, x, y, w: Math.min(1, o.box.xmax / w) - x, h: Math.min(1, o.box.ymax / h) - y }; if (b.w > .004 && b.h > .004 && b.w * b.h < .9) all.push(b); }
    // Las personas compiten por la caja para que nada las llame de otra forma, y ahí se descartan.
    const kept: Box[] = []; for (const b of all.sort((p, q) => q.score - p.score)) if (kept.every(q => iou(q, b) < .5)) kept.push(b); if (cover) kept.filter(b => !b.label).forEach(cover);
    return kept.filter(b => b.label && kept.filter(q => q !== b && q.label === b.label && q.x >= b.x - .01 && q.y >= b.y - .01 && q.x + q.w <= b.x + b.w + .01 && q.y + q.h <= b.y + b.h + .01).length < 2);
  };
  const look: Look = Object.assign(async (c: HTMLCanvasElement, { closed = true, step, cover }: LookHow = {}) => {
    const { width: w, height: h } = c, parts: { window: Window; boxes: Box[] }[] = [];
    if (closed && isPanorama(w, h)) {
      const { EYES, boxToSphere, joinSphere, viewOf, wraps } = await import('./panorama'), px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data; closed = wraps(px, w, h);
      if (closed && w / h < 2.1) { const side = Math.min(960, Math.round(w * .3)), seen: Box[][] = []; for (const [i, e] of EYES.entries()) { step?.(i, EYES.length); const k = document.createElement('canvas'); k.width = k.height = side; k.getContext('2d')!.putImageData(new ImageData(viewOf(px, w, h, e.yaw, e.pitch, side), side, side), 0, 0); seen.push((await read(k, side, side, cover && (b => cover(boxToSphere(b, e.yaw, e.pitch))))).filter(b => b.w >= .3 || b.x > .004 && b.x + b.w < .996).map(b => boxToSphere(b, e.yaw, e.pitch))); } return joinSphere(seen.flat()); }
    }
    const windows = windowsOf(w, h, closed);
    for (const [i, v] of windows.entries()) {
      step?.(i, windows.length); const k = document.createElement('canvas'), cut = Math.min(v.width, w - v.x), g = k.getContext('2d'); k.width = v.width; k.height = h; g!.drawImage(c, v.x, 0, cut, h, 0, 0, cut, h); if (cut < v.width) g!.drawImage(c, 0, 0, v.width - cut, h, cut, 0, v.width - cut, h);
      parts.push({ window: v, boxes: await read(k, v.width, h, cover && (b => cover({ ...b, x: (v.x + b.x * v.width) / w % 1, w: b.w * v.width / w }))) });
    }
    return joinWindows(parts, w, closed);
  }, { small: !run }); return look;
})().catch(e => { polar = null; throw e; });
