// SPDX-License-Identifier: AGPL-3.0-or-later
// Etiquetado automático en el propio aparato. La imagen no sale del teléfono.
// Etapas: características y cajas (D-FINE nano, Apache-2.0, COCO), memoria entre cuadros y decisión.
// COCO no conoce témpanos ni pingüinos: por eso un ave se anota como «ave» y nada más.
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
export const windowsOf = (w: number, h: number): Window[] => { if (!isPanorama(w, h)) return [{ x: 0, width: w }]; const width = Math.min(w, Math.round(h * 1.2)), n = Math.max(1, Math.ceil(w / (width * .7))); return Array.from({ length: n }, (_, i) => ({ x: Math.round(i * w / n), width })); };
/** Pasa las cajas de cada ventana a la foto entera. La que quedó cortada en un borde se deja a la ventana vecina, que la ve completa. */
export function joinWindows(parts: { window: Window; boxes: Box[] }[], w: number): Box[] {
  const all = parts.flatMap(({ window: v, boxes }) => boxes.filter(b => v.width >= w || b.w >= .3 || b.x > .004 && b.x + b.w < .996).map(b => { const x = (v.x + b.x * v.width) / w; return { ...b, x: x >= 1 ? x - 1 : x, w: b.w * v.width / w }; })).sort((a, b) => b.score - a.score), kept: Box[] = [];
  for (const b of all) if (kept.every(k => k.label !== b.label || [-1, 0, 1].every(s => iou(k, { ...b, x: b.x + s }) < .45))) kept.push(b);
  return kept;
}
