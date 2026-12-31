// SPDX-License-Identifier: AGPL-3.0-or-later
// «Mi rostro»: video de verdad, grabado por la persona, con su propia voz. Aquí no se genera ni se retoca ninguna cara.
// Los cuadros se guardan como JPEG y se abren justo antes de dibujarlos: así un reel entero cabe en un celular.
import { spring } from './physics.ts';
export const FACE_W = 600, FACE_H = 800, MAX_TAKE = 20;
export interface FaceTake { times: number[]; frames: Blob[]; /** segundos de silencio que se le quitaron al audio */ head: number }
/** Último cuadro que ya había empezado en ese momento. */
export function frameAt(times: number[], t: number) { let a = 0, z = times.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (times[m] <= t + 1e-4) a = m; else z = m - 1; } return a; }
/** Recorte 3:4 que deja la cabeza adentro aunque el video venga acostado o parado. */
export function crop(w: number, h: number) { const k = Math.min(w / 3, h / 4), cw = k * 3, ch = k * 4; return { x: (w - cw) / 2, y: (h - ch) * .3, w: cw, h: ch }; }

/** Pasa el video una vez, sin sonido, y guarda sus cuadros con la hora exacta. */
export async function readFace(file: Blob): Promise<Omit<FaceTake, 'head'>> {
  const v = document.createElement('video'), url = URL.createObjectURL(file), c = document.createElement('canvas'), times: number[] = [], jobs: Promise<Blob | null>[] = []; c.width = FACE_W; c.height = FACE_H; const g = c.getContext('2d', { alpha: false })!; v.muted = true; v.playsInline = true; v.preload = 'auto';
  // Safari no entrega cuadros de un video que no está en la página, ni lo carga si nadie lo pide.
  v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none'; v.setAttribute('aria-hidden', 'true'); document.body.append(v); v.src = url; v.load();
  const wait = (ms: number, start: (ok: () => void, no: (e: unknown) => void) => void) => new Promise<void>((ok, no) => { const t = setTimeout(() => no(new Error('tardó')), ms); start(() => { clearTimeout(t); ok(); }, e => { clearTimeout(t); no(e); }); });
  try {
    await wait(12_000, (ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('video')); if (v.readyState >= 1) ok(); });
    const take = (at: number) => { if (!v.videoWidth || (times.length && at - times[times.length - 1] < .028)) return; const q = crop(v.videoWidth, v.videoHeight); g.drawImage(v, q.x, q.y, q.w, q.h, 0, 0, FACE_W, FACE_H); times.push(at); jobs.push(new Promise(r => c.toBlob(r, 'image/jpeg', .88))); };
    const roll = () => new Promise<void>((ok, no) => { let done = false, idle = 0; const end = () => { if (!done) { done = true; clearInterval(idle); v.pause(); ok(); } }, bad = (e: unknown) => { if (!done) { done = true; clearInterval(idle); no(e); } }, next = () => { if (done) return; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback((_, m) => { if (done) return; take(m.mediaTime); if (m.mediaTime >= MAX_TAKE) end(); else next(); }); else requestAnimationFrame(() => { if (done) return; take(v.currentTime); if (v.currentTime >= MAX_TAKE) end(); else next(); }); }; let seen = -1; idle = window.setInterval(() => { if (times.length === seen && !document.hidden) bad(new Error('quieto')); seen = times.length; }, 3500); v.onended = end; v.onerror = () => bad(new Error('video')); next(); v.play().catch(bad); });
    // Con la batería en ahorro, iPhone no reproduce solo: se salta de cuadro en cuadro.
    const step = async () => { times.length = 0; jobs.length = 0; v.pause(); const end = Math.min(MAX_TAKE, Number.isFinite(v.duration) ? v.duration : MAX_TAKE); for (let t = 0; t < end; t += 1 / 20) { await wait(4000, ok => { v.onseeked = ok; v.currentTime = t + .001; }); if (v.currentTime + .1 < t) break; take(t); } };
    await roll().catch(async e => { if ((e as Error).message === 'video') throw e; await step(); });
    const blobs = await Promise.all(jobs), keep = blobs.map((b, i) => [b, times[i]] as const).filter((q): q is readonly [Blob, number] => !!q[0]); if (!keep.length) throw new Error('sin cuadros'); return { frames: keep.map(q => q[0]), times: keep.map(q => q[1]) };
  } finally { v.onerror = null; v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
}

interface Slot { t0: number; t1: number; take: FaceTake | null }
export class FaceTrack {
  private open = new Map<string, ImageBitmap>(); private wait = new Map<string, Promise<void>>(); private slots: Slot[];
  constructor(slots: Slot[]) { this.slots = slots; }
  private find(t: number) { const i = this.slots.findIndex(s => t >= s.t0 - 1e-6 && t < s.t1 - 1e-6), take = this.slots[i]?.take; return take ? { i, take, k: frameAt(take.times, t - this.slots[i].t0 - .1 + take.head) } : null; }
  has(t: number) { return !!this.find(t); }
  /** Abre el cuadro de ese instante. El exportador lo espera; la vista previa lo pide por adelantado. */
  ready(t: number): Promise<void> {
    const q = this.find(t); if (!q) return Promise.resolve(); const key = `${q.i}/${q.k}`; if (this.open.has(key)) return Promise.resolve(); const old = this.wait.get(key); if (old) return old;
    const job = createImageBitmap(q.take.frames[q.k]).then(b => { this.open.set(key, b); while (this.open.size > 14) { const [k, first] = this.open.entries().next().value!; this.open.delete(k); first.close(); } }).catch(() => undefined).finally(() => this.wait.delete(key)); this.wait.set(key, job); return job;
  }
  picture(t: number): ImageBitmap | null { const q = this.find(t); if (!q) return null; for (let k = q.k; k > q.k - 12 && k >= 0; k--) { const b = this.open.get(`${q.i}/${k}`); if (b) return b; } return null; }
  close() { for (const b of this.open.values()) b.close(); this.open.clear(); }
}

export interface Box { x: number; y: number; w: number; h: number }
/** Grande en el gancho, a un lado mientras corren los datos y en medio cuando sale la fuente. */
export function boxFor(kind: string, w: number, h: number): Box {
  const u = Math.min(w, h) / 1080, tall = h > w, at = (bw: number, cx: number, cy: number): Box => ({ w: bw * u, h: bw * u * 4 / 3, x: cx * w - bw * u / 2, y: cy * h - bw * u * 2 / 3 });
  if (tall) return kind === 'gancho' ? at(690, .5, .725) : kind === 'remate' ? at(330, .79, .638) : at(330, .8, .845);
  if (w > h) return kind === 'gancho' ? at(600, .8, .52) : at(400, .845, .42); return kind === 'gancho' ? at(400, .76, .7) : at(270, .83, .46);
}
export function drawFace(g: CanvasRenderingContext2D, pic: CanvasImageSource, from: Box, to: Box, age: number, tex: CanvasImageSource | null, first: boolean) {
  const k = first ? 1 : Math.min(1.04, spring(age + .05, 2.1, .72)), mix = (a: number, b: number) => a + (b - a) * k, x = mix(from.x, to.x), y = mix(from.y, to.y), w = mix(from.w, to.w), h = mix(from.h, to.h), r = w * .11, edge = Math.max(5, w * .022);
  g.save(); g.shadowColor = '#00001f99'; g.shadowBlur = w * .08; g.shadowOffsetY = w * .03; g.fillStyle = '#05050f'; g.beginPath(); g.roundRect(x - edge, y - edge, w + edge * 2, h + edge * 2, r + edge); g.fill(); g.restore();
  if (tex) { g.save(); g.beginPath(); g.roundRect(x - edge, y - edge, w + edge * 2, h + edge * 2, r + edge); g.clip(); g.drawImage(tex, x - edge, y - edge, h + edge * 2, h + edge * 2); g.restore(); }
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); g.drawImage(pic, x, y, w, h); g.restore();
}
