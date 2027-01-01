// SPDX-License-Identifier: AGPL-3.0-or-later
// El director: reparte el tiempo, corta al ritmo de la música, pone las palabras y dibuja cualquier cuadro del reel.
import { LOGO_BOX, MARK, WORD } from '../brand';
import { inkOn } from '../palette';
import { texture } from '../art';
import { boxFor, drawFace, type FaceTrack } from './face';
import { drawHost, enterAt, pose, type Host } from './host';
import { DT, ease, spring } from './physics';
import { PALETTES, buildScene, fade, picturesFor, type Env, type Palette, type Scene } from './scenes';
import { fmt, longDate, type Beat, type Fact, type Facts, type Lang, type Pile } from './stories';

export const BPM = 104, PULSE = 60 / BPM, FPS = 30;
/** Cierre con el logo: cinco pulsos después del último texto. */
export const END = PULSE * 5;
export const FORMATS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] } as const;
export type Format = keyof typeof FORMATS;
export interface Word { text: string; t0: number; t1: number }
export interface Reel { topic: string; lang: Lang; seconds: number; format: Format; palette: string; beats: Beat[]; fact: Fact; pile?: Pile; seed: number; voice?: Word[]; /** segundos de cada toma de voz, una por plano */ takes?: number[]; host?: Host; /** la voz es sintética: se dice en el cierre */ cloned?: boolean }
export interface Shot { beat: Beat; t0: number; t1: number; cuts: number[]; words: Word[] }

const plain = (s: string) => s.split(/\s+/).filter(Boolean);
/** Lo que pesa un texto en pantalla: una palabra larga pide más tiempo que una corta. */
const load = (b: Beat) => (b.kind === 'gancho' ? .7 : b.kind === 'remate' ? 1.9 : .75) + plain(b.text).reduce((s, w) => s + .2 + w.length * .026, 0) + (b.figure ? .7 : 0);
/** Con una toma por plano, la voz manda: cada plano dura lo que dura su frase. */
function planTakes(reel: Reel, takes: number[]): Shot[] {
  let at = 0; return reel.beats.map((beat, i) => {
    const t0 = at * PULSE, need = takes[i] + .12 + (beat.kind === 'remate' ? 1.5 : beat.kind === 'gancho' ? .2 : .32); at += Math.max(3, Math.ceil(need / PULSE)); const t1 = at * PULSE, cuts = [t0]; for (let c = t0 + PULSE * 3; c < t1 - PULSE * 1.4; c += PULSE * 3) cuts.push(c);
    const w = plain(beat.text), size = w.map(q => .5 + q.length * .09 + (/[.,;:?!]$/.test(q) ? .5 : 0)), all = size.reduce((a, b) => a + b, 0) || 1; let k = t0 + .12; return { beat, t0, t1, cuts, words: w.map((text, j) => { const a = k; k += size[j] / all * takes[i]; return { text, t0: a, t1: k }; }) };
  });
}
export function plan(reel: Reel): Shot[] {
  if (reel.takes && reel.takes.length >= reel.beats.length) return planTakes(reel, reel.takes);
  const loads = reel.beats.map(load), sum = loads.reduce((a, b) => a + b, 0) || 1, total = Math.round(reel.seconds / PULSE); let at = 0, acc = 0;
  return reel.beats.map((beat, i) => {
    acc += loads[i]; const left = reel.beats.length - 1 - i, end = i === reel.beats.length - 1 ? total : Math.min(total - left * 2, Math.max(at + 2, Math.round(acc / sum * total))), t0 = at * PULSE, t1 = end * PULSE, span = t1 - t0, cuts = [t0]; at = end;
    // Un corte cada tres pulsos (1,7 s): unos 35 por minuto. Las referencias editadas van de 27 a 60.
    for (let c = t0 + PULSE * 3; c < t1 - PULSE * 1.4; c += PULSE * 3) cuts.push(c);
    const w = plain(beat.text), size = w.map(q => .5 + q.length * .09 + (/[.,;:?!]$/.test(q) ? .5 : 0)), all = size.reduce((a, b) => a + b, 0) || 1, lead = beat.kind === 'gancho' ? 0 : .12, room = Math.max(.6, span - lead - (beat.kind === 'remate' ? Math.min(2, span * .4) : beat.kind === 'gancho' ? span * .3 : .3)); let k = t0 + lead;
    return { beat, t0, t1, cuts, words: w.map((text, j) => { const a = k; k += size[j] / all * room; return { text, t0: a, t1: k }; }) };
  });
}
export const bodyOf = (reel: Reel) => plan(reel).at(-1)?.t1 ?? 0;
export const lengthOf = (reel: Reel) => bodyOf(reel) + END;
/** Frases cortas: hasta cuatro palabras, y se parten donde hay un punto o una coma. */
export function phrases(words: Word[]) { const out: Word[][] = []; let now: Word[] = [], n = 0; for (const w of words) { if (now.length && (now.length >= 4 || n + w.text.length > 21)) { out.push(now); now = []; n = 0; } now.push(w); n += w.text.length + 1; if (/[.;:?!]$/.test(w.text) || (/,$/.test(w.text) && now.length > 1)) { out.push(now); now = []; n = 0; } } if (now.length) { if (now.length === 1 && out.length && out[out.length - 1].length < 4 && !/[.?!]$/.test(out[out.length - 1].at(-1)!.text)) out[out.length - 1].push(...now); else out.push(now); } return out; }

const loaded = new Map<string, HTMLImageElement>();
export async function gather(reel: Reel, base: string) {
  await document.fonts.load('800 100px Jost').catch(() => undefined); await document.fonts.load('600 40px Jost').catch(() => undefined);
  if (!loaded.has('nacar')) { const im = new Image(); im.src = `data:image/svg+xml,${encodeURIComponent(texture('marea', 5, 600).replace('<svg', '<svg width="1200" height="1200"'))}`; await im.decode().then(() => loaded.set('nacar', im)).catch(() => undefined); }
  await Promise.all([...new Set(reel.beats.flatMap(b => picturesFor(b.scene)))].filter(f => !loaded.has(f)).map(async f => { const im = new Image(); im.src = base + f; try { await im.decode(); loaded.set(f, im); } catch { /* la escena sale sin foto */ } }));
}

type G = CanvasRenderingContext2D;
export class Stage {
  readonly shots: Shot[]; readonly w: number; readonly h: number; readonly length: number; readonly body: number; private pal: Palette; private env: Env; private run = -1; private scene: Scene | null = null; private steps = 0; private runs: number[]; private groups: { words: Word[]; t0: number; t1: number }[]; private reel: Reel; /** volumen de la voz a 60 por segundo: mueve la boca */ env60: Float32Array | null = null; /** video propio de quien presenta */ face: FaceTrack | null = null;
  constructor(reel: Reel, facts: Facts) {
    this.reel = reel; [this.w, this.h] = FORMATS[reel.format]; this.shots = plan(reel); this.body = bodyOf(reel); this.length = lengthOf(reel); this.pal = PALETTES.find(p => p.id === reel.palette) ?? PALETTES[0];
    this.env = { w: this.w, h: this.h, u: Math.min(this.w, this.h) / 1080, pal: this.pal, facts, before: 0, seed: reel.seed, lang: reel.lang, pile: reel.pile, img: n => loaded.get(n) ?? null };
    // Dos planos seguidos con la misma escena comparten simulación: cambia la cámara, no el mundo.
    this.runs = this.shots.map((s, i) => { let k = i; while (k > 0 && this.shots[k - 1].beat.scene === s.beat.scene) k--; return k; });
    const spoken = reel.voice?.length ? phrases(reel.voice) : this.shots.filter(s => s.beat.kind === 'dato' || s.beat.kind === 'cuerpo').flatMap(s => phrases(s.words)); this.groups = spoken.map((words, i) => ({ words, t0: words[0].t0, t1: Math.min(spoken[i + 1]?.[0].t0 ?? Infinity, words.at(-1)!.t1 + .45) }));
  }
  private shotAt(t: number) { let i = this.shots.length - 1; while (i > 0 && t < this.shots[i].t0 - 1e-6) i--; return i; }
  /** Todos los golpes de la física, con su hora en el reel. El sonido sale de aquí. */
  sounds() { const out: { t: number; v: number; kind: string }[] = []; this.shots.forEach((s, i) => { if (this.runs[i] !== i || !/^(bloques|tempano|mapa)/.test(s.beat.scene)) return; let j = i; while (j + 1 < this.shots.length && this.runs[j + 1] === i) j++; const span = this.shots[j].t1 - s.t0, q = buildScene(s.beat.scene, { ...this.env, before: s.t0, seed: this.env.seed + i * 97 }); for (let k = 0; k < span / DT; k++) q.step(DT); for (const h of q.hits?.() ?? []) if (h.t < span) out.push({ ...h, t: h.t + s.t0 }); }); return out; }
  draw(g: G, time: number, scale = 1) {
    const real = Math.min(this.length - 1e-4, Math.max(0, time)), t = Math.min(this.body - 1e-4, real); if (real >= this.body) { this.ending(g, real - this.body, scale); return; }
    const i = this.shotAt(t), shot = this.shots[i], run = this.runs[i], start = this.shots[run].t0, want = Math.round((t - start) / DT);
    if (run !== this.run || want < this.steps) { this.scene = buildScene(shot.beat.scene, { ...this.env, before: start, seed: this.env.seed + run * 97 }); this.run = run; this.steps = 0; } while (this.steps < want) { this.scene!.step(DT); this.steps++; }
    const scene = this.scene!; let cut = 0; for (let k = run; k <= i; k++) for (const c of this.shots[k].cuts) if (c <= t + 1e-6 && !(k === run && c === start)) cut++;
    const from = this.shots.slice(run, i + 1).flatMap(s => s.cuts).filter(c => c <= t + 1e-6).at(-1) ?? start, age = t - from, { w, h } = this, [z0, fx, fy, spin = 0] = scene.cams[cut % scene.cams.length], still = /^curva/.test(shot.beat.scene), z = z0 * (1 + (still ? .006 : .028) * age + (cut ? .045 * Math.exp(-age * 9) : 0));
    g.save(); g.setTransform(scale, 0, 0, scale, 0, 0); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.save(); const tilt = still ? 0 : spin, grow = 1 + Math.abs(tilt) * 1.9; g.translate(w / 2, h / 2); g.rotate(tilt); g.scale(z * grow, z * grow); g.translate(-(w / 2 / z + fx * (w - w / z)), -(h / 2 / z + fy * (h - h / z))); scene.draw(g, t - start, cut); g.restore();
    this.words(g, t, shot, scene, t - start); this.host(g, t, shot); g.restore();
  }
  private host(g: G, t: number, shot: Shot) {
    const who = this.reel.host; if (!who || who === 'nadie') return; if (who === 'camara') { this.selfie(g, t, shot); return; } const last = this.shots.at(-1)!, { w, h, pal } = this, tall = h > w, size = (tall ? 470 : 380) * this.env.u, speaking = this.shots.some(s => s.words.some(q => t >= q.t0 && t < q.t1)), p = pose(this.env60, t, speaking, shot.beat.kind === 'dato' ? Math.min(1, spring(t - shot.t0 - .2, 2, .6)) : 0, enterAt(t, .15, last.t0 - .1));
    drawHost(g, who, p, w * (tall ? .79 : .87), h + size * .1, size, loaded.get('nacar') ?? null, pal.accent);
  }
  private selfie(g: G, t: number, shot: Shot) {
    const pic = this.face?.picture(t); if (!pic) return; const i = this.shots.indexOf(shot), old = i > 0 && this.face!.has(this.shots[i - 1].t0) ? this.shots[i - 1] : null, to = boxFor(shot.beat.kind, this.w, this.h);
    drawFace(g, pic, old ? boxFor(old.beat.kind, this.w, this.h) : { ...to, y: this.h * 1.1 }, to, t - shot.t0, loaded.get('nacar') ?? null, i === 0);
  }
  /** La firma: la O se llena de nácar, entran las letras y queda la frase. */
  private ending(g: G, age: number, scale: number) {
    const { w, h, pal } = this, u = this.env.u, es = this.reel.lang === 'es', [bx, by, bw, bh] = LOGO_BOX.split(' ').map(Number), ls = w * (w > h ? .42 : .74) / bw, x = (w - bw * ls) / 2 - bx * ls, y = h * .45 - (by + bh / 2) * ls, tex = loaded.get('nacar'), grow = spring(age + .02, 1.7, .5), wipe = ease(age / .38);
    g.save(); g.setTransform(scale, 0, 0, scale, 0, 0); g.fillStyle = '#05050f'; g.fillRect(0, 0, w, h);
    // Una ola de nácar cruza la pantalla y se recoge dentro de la O.
    if (tex) { const r = Math.hypot(w, h) * .62 * (1 - wipe) + 50 * ls * Math.max(.02, grow); g.save(); g.translate(x, y); g.beginPath(); if (wipe >= 1) { const o = new Path2D(); o.addPath(new Path2D(MARK), new DOMMatrix().scale(ls * grow)); g.clip(o, 'evenodd'); } else { g.arc(0, 0, r, 0, 7); g.clip(); } g.filter = `hue-rotate(${Math.round(Math.sin(age * 1.7) * 45)}deg) saturate(1.3)`; const s = Math.max(r * 2.1, 130 * ls); g.drawImage(tex, -s / 2 + Math.sin(age * 1.4) * 14 * u, -s / 2, s, s); g.filter = 'none'; if (wipe < 1 && wipe > .45) { g.globalAlpha = (wipe - .45) / .55; g.fillStyle = '#05050f'; g.scale(r / 50, r / 50); g.beginPath(); g.fill(new Path2D(`${MARK.split('Z')[1]}Z`)); } g.restore(); }
    const on = ease((age - .3) / .4); g.save(); g.globalAlpha = on; g.translate(x + (1 - on) * -40 * u, y); g.scale(ls, ls); g.fillStyle = '#fff'; g.fill(new Path2D(WORD)); if (!tex) g.fill(new Path2D(MARK), 'evenodd'); g.restore();
    const lines = es ? ['La Antártida no es de nadie.', 'Cuidarla es de todos.'] : ['Antarctica belongs to no one.', 'Its care belongs to everyone.'], size = Math.min(58 * u, w * .062); this.font(g, size, 600); g.letterSpacing = '0px'; g.textAlign = 'center'; lines.forEach((q, i) => { const a = ease((age - .62 - i * .22) / .4); g.globalAlpha = a; g.fillStyle = i ? pal.accent : '#fff'; g.fillText(q, w / 2, y + (by + bh) * ls + size * (2.3 + i * 1.3) + (1 - a) * 26 * u); }); g.globalAlpha = ease((age - 1.1) / .4) * .8; this.font(g, size * .62, 500); g.letterSpacing = '0px'; g.fillStyle = '#fff'; g.fillText(es ? 'OLEA, observatorio polar' : 'OLEA, polar observatory', w / 2, h * .93); g.restore();
  }
  private font(g: G, size: number, weight = 800) { g.font = `${weight} ${size}px Jost, sans-serif`; g.letterSpacing = `${-size * .022}px`; }
  /** Reparte palabras en renglones y devuelve dónde va cada una. */
  private flow(g: G, words: Word[], size: number, wide: number) { this.font(g, size); const gap = size * .25, rows: { word: Word; x: number; w: number }[][] = [[]]; let x = 0; for (const word of words) { const w = g.measureText(word.text).width; if (x && x + w > wide) { rows.push([]); x = 0; } rows[rows.length - 1].push({ word, x, w }); x += w + gap; } return rows.map(r => ({ r, w: r.at(-1) ? r.at(-1)!.x + r.at(-1)!.w : 0 })); }
  /** Dos renglones parejos en vez de uno lleno y una palabra huérfana. */
  private lines(g: G, words: Word[], size: number, wide: number) { const one = this.flow(g, words, size, 1e9)[0].w; if (one <= wide) return this.flow(g, words, size, wide); for (let k = .5; k < 1; k += .04) { const q = this.flow(g, words, size, one * k); if (q.length <= 2 && q.every(r => r.w <= wide)) return q; } return this.flow(g, words, size, wide); }
  private words(g: G, t: number, shot: Shot, scene: Scene, inScene: number) {
    const { w, h, pal } = this, u = this.env.u, tall = h > w, { beat } = shot, age = t - shot.t0, big = beat.kind === 'gancho' || beat.kind === 'remate', left = w * .07, wide = w * (w > h ? .6 : .84); g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    if (big) {
      const shade = g.createLinearGradient(0, 0, 0, h * .55); shade.addColorStop(0, fade(pal.deep, .6)); shade.addColorStop(.45, fade(pal.deep, .34)); shade.addColorStop(.78, fade(pal.deep, 0)); g.fillStyle = shade; g.fillRect(0, 0, w, h * .55);
      let size = (tall ? 172 : 128) * u, rows = this.flow(g, shot.words, size, wide); const limit = h * (tall ? .4 : beat.kind === 'remate' ? .5 : .56); while (size > 60 * u && (rows.length * size * .98 > limit || rows.some(r => r.w > wide + 1))) { size *= .94; rows = this.flow(g, shot.words, size, wide); }
      let y = h * (tall ? .125 : .09) + size * .82; g.textAlign = 'left'; for (const { r } of rows) { for (const q of r) { const a = t - q.word.t0, on = beat.kind === 'gancho' ? 1 : spring(a + .09, 2.2, .5), live = a >= 0 && t < q.word.t1; if (on <= 0) continue; g.save(); g.globalAlpha = Math.min(1, on * 1.4); g.translate(left + q.x, y + (1 - on) * size * .42 - (live && beat.kind === 'gancho' ? Math.sin(Math.min(1, a * 5) * Math.PI) * size * .06 : 0)); g.fillStyle = live ? pal.accent : pal.ink; g.fillText(q.word.text, 0, 0); g.restore(); } y += size * .98; }
    }
    if (beat.figure) {
      const f = beat.figure, value = f.live ? Math.floor(f.live * t / 100) * 100 : f.value * ease((age - .05) / .95), text = fmt(value, this.reel.lang, f.digits), final = fmt(f.live ? f.live * shot.t1 : f.value, this.reel.lang, f.digits), pop = spring(age + .05, 2.4, .5); let size = (tall ? 330 : 230) * u; this.font(g, size); const cell = () => Math.max(...'0123456789'.split('').map(c => g.measureText(c).width)), broad = () => f.live ? final.split('').reduce((s, c) => s + (/\d/.test(c) ? cell() : g.measureText(c).width), 0) : g.measureText(final).width; while (broad() > w * (w > h ? .5 : .85)) { size *= .95; this.font(g, size); }
      const y = h * (tall ? .135 : .09) + size * .76, shade = g.createLinearGradient(0, 0, 0, y + size * .9); shade.addColorStop(0, fade(pal.deep, .85)); shade.addColorStop(.6, fade(pal.deep, .5)); shade.addColorStop(1, fade(pal.deep, 0)); g.fillStyle = shade; g.fillRect(0, 0, w, y + size * .9);
      g.save(); g.translate(left, y); g.scale(.86 + .14 * pop, .86 + .14 * pop); g.fontVariantCaps = 'normal'; g.textAlign = 'left'; g.fillStyle = pal.accent; let x = 0; const one = cell(); if (f.live) for (const c of text) { const cw = g.measureText(c).width; if (/\d/.test(c)) { g.fillText(c, x + (one - cw) / 2, 0); x += one; } else { g.fillText(c, x, 0); x += cw; } } else g.fillText(text, 0, 0); g.restore();
      const us = Math.min(66 * u, size * .34); this.font(g, us, 700); g.fillStyle = pal.ink; g.textAlign = 'left'; g.globalAlpha = Math.min(1, age * 5); g.lineWidth = us * .22; g.strokeStyle = fade(pal.deep, .8); g.strokeText(f.unit, left + size * .02, y + us * 1.55); g.fillText(f.unit, left + size * .02, y + us * 1.55); g.globalAlpha = 1;
    }
    const group = this.groups.find(q => t >= q.t0 - .1 && t < q.t1 - .1); if (group && !big) this.caption(g, t, group.words, group.t0);
    if (beat.kind === 'remate') this.credits(g, age, shot.t1 - shot.t0);
    if (scene.note && beat.kind !== 'remate') { this.font(g, 34 * u, 600); g.letterSpacing = '0px'; g.textAlign = 'left'; const y = h * (tall ? .79 : .955), tw = g.measureText(scene.note).width; g.fillStyle = fade(pal.deep, .78); g.beginPath(); g.roundRect(left - 18 * u, y - 40 * u, tw + 36 * u, 58 * u, 29 * u); g.fill(); g.fillStyle = pal.ink; g.fillText(scene.note, left, y); } scene.over?.(g, inScene);
  }
  /** Subtítulo que flota: lo dicho queda a flote, lo que falta se ve bajo el agua y una boya marca la palabra. */
  private caption(g: G, t: number, words: Word[], t0: number) {
    const { w, h, pal } = this, u = this.env.u, tall = h > w, wide = w * (w > h ? .62 : .8); let size = (tall ? 112 : 88) * u, rows = this.lines(g, words, size, wide); while (size > 50 * u && (rows.length > 2 || rows.some(r => r.w > wide + 1))) { size *= .95; rows = this.lines(g, words, size, wide); }
    const line = size * 1.12, y0 = h * (tall ? .665 : .8) - (rows.length - 1) * line / 2, place = rows.flatMap(({ r, w: rw }, j) => r.map(q => ({ ...q, x: (w - rw) / 2 + q.x, y: y0 + j * line }))), k = Math.max(0, place.findLastIndex(q => t >= q.word.t0)), now = place[k], before = place[Math.max(0, k - 1)], go = Math.min(1.06, spring(t - now.word.t0 + .06, 6, .72)), same = before.y === now.y, bx = same ? before.x + (now.x - before.x) * go : now.x, bw = same ? before.w + (now.w - before.w) * go : now.w, enter = spring(t - t0 + .1, 2.4, .55);
    g.save(); g.translate(0, (1 - enter) * 46 * u); g.globalAlpha = Math.min(1, (t - t0 + .12) * 9); g.textAlign = 'left'; this.font(g, size); const bob = (q: { x: number }) => Math.sin(t * 3.1 + q.x * .006) * 3.4 * u;
    for (const q of place) { g.lineWidth = size * .2; g.strokeStyle = fade(pal.deep, .82); g.strokeText(q.word.text, q.x, q.y + bob(q)); }
    g.fillStyle = pal.accent; g.beginPath(); g.roundRect(bx - size * .15, now.y - size * .83 + bob(now), bw + size * .3, size * 1.1, size * .28); g.fill();
    place.forEach((q, i) => { const lift = i === k ? -Math.sin(Math.min(1, (t - q.word.t0) * 5) * Math.PI) * 7 * u : 0; g.fillStyle = i === k ? inkOn(pal.accent) : i < k ? pal.ink : fade(pal.ink, .52); g.fillText(q.word.text, q.x, q.y + bob(q) + lift); }); g.restore();
  }
  private credits(g: G, age: number, span: number) {
    const { w, h, pal, reel } = this, u = this.env.u, tall = h > w, on = Math.min(1, Math.max(0, (age - Math.min(.9, span * .3)) * 3)), left = w * .07; if (on <= 0) return; g.save(); g.globalAlpha = on; const shade = g.createLinearGradient(0, h * .55, 0, h); shade.addColorStop(0, fade(pal.deep, 0)); shade.addColorStop(.5, fade(pal.deep, .85)); shade.addColorStop(1, pal.deep); g.fillStyle = shade; g.fillRect(0, h * .55, w, h * .45);
    const es = reel.lang === 'es', size = 40 * u, lines: string[] = []; this.font(g, size, 500); g.letterSpacing = '0px'; let line = `${es ? 'Fuente' : 'Source'}: `; for (const q of plain(reel.fact.source[es ? 0 : 1])) { if (g.measureText(line + q).width > w * .78) { lines.push(line.trim()); line = ''; } line += `${q} `; } lines.push(line.trim()); if (reel.fact.date.length >= 10) lines.push(`${es ? 'Dato al' : 'Data as of'} ${longDate(reel.fact.date, reel.lang)}`);
    if (reel.cloned) lines.push(es ? 'Voz de Sebastian Huertas, hecha con IA' : 'Voice of Sebastian Huertas, made with AI');
    const ls = (tall ? 1.55 : 1.2) * u, [bx, by] = LOGO_BOX.split(' ').map(Number); let y = h * (tall ? .69 : .7); g.save(); g.translate(left - bx * ls, y - by * ls); g.scale(ls, ls); g.fillStyle = pal.ink; g.fill(new Path2D(MARK), 'evenodd'); g.fill(new Path2D(WORD)); g.restore(); y += 100 * ls + size * 1.7; g.fillStyle = pal.ink; g.textAlign = 'left'; this.font(g, size, 500); g.letterSpacing = '0px'; for (const q of lines) { g.fillText(q, left, y); y += size * 1.3; } g.restore();
  }
}
