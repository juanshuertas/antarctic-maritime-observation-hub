// SPDX-License-Identifier: AGPL-3.0-or-later
// Presentadores del reel: personajes propios, dibujados aquí, que hablan con el volumen real de la voz.
// No imitan a nadie ni parecen una persona: quien mira sabe que es un dibujo.
import { spring } from './physics';
type G = CanvasRenderingContext2D;
export type Host = 'nadie' | 'pola' | 'tempano' | 'sebastian' | 'camara';
export const HOSTS: [Host, string, string][] = [['nadie', 'Sin presentador', 'No host'], ['pola', 'Pola', 'Pola'], ['tempano', 'Don Témpano', 'Mr. Berg'], ['sebastian', 'Sebastian', 'Sebastian'], ['camara', 'Mi rostro', 'My face']];
/** Volumen de la voz, 60 veces por segundo, de 0 a 1. */
export function loudness(b: AudioBuffer): Float32Array {
  const d = b.getChannelData(0), n = Math.floor(b.sampleRate / 60), out = new Float32Array(Math.ceil(d.length / n)); let top = 1e-4;
  for (let i = 0; i < out.length; i++) { let s = 0, k = 0; for (let j = i * n; j < Math.min(d.length, (i + 1) * n); j += 3) { s += d[j] * d[j]; k++; } out[i] = Math.sqrt(s / (k || 1)); top = Math.max(top, out[i]); }
  let v = 0; for (let i = 0; i < out.length; i++) { const w = Math.min(1, out[i] / top * 1.7); v += (w - v) * (w > v ? .62 : .3); out[i] = v; } return out;
}
export interface Pose { t: number; mouth: number; /** energía lenta: mueve la cabeza */ mood: number; point: number; enter: number }
export function pose(env: Float32Array | null, t: number, speaking: boolean, point: number, enter: number): Pose {
  const at = (q: number) => env ? env[Math.max(0, Math.min(env.length - 1, Math.round(q * 60)))] ?? 0 : speaking ? Math.max(0, Math.sin(q * 17) * .5 + Math.sin(q * 11.3 + 1) * .4) : 0;
  let mood = 0; for (let k = 0; k < 14; k++) mood += at(t - k * .045); return { t, mouth: at(t), mood: mood / 14, point, enter };
}
const blink = (t: number) => { const q = (t * .37 + Math.sin(Math.floor(t * .37) * 9.1) * .2) % 1; return q > .955 ? Math.abs(1 - (q - .955) / .0225) : 1; };
const oval = (g: G, x: number, y: number, a: number, b: number, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, Math.PI * 2); };
function eyes(g: G, p: Pose, gap: number, y: number, r: number, white: boolean) { const open = Math.max(.08, blink(p.t)), look = Math.sin(p.t * .7) * r * .22 - p.point * r * .3, up = -p.point * r * .35; for (const s of [-1, 1]) { if (white) { g.fillStyle = '#fff'; oval(g, s * gap, y, r, r * 1.12 * open); g.fill(); } g.fillStyle = '#0a0a24'; oval(g, s * gap + look, y + up * open, r * .62, r * .7 * open); g.fill(); g.fillStyle = '#fff'; if (open > .5) { oval(g, s * gap + look - r * .2, y + up - r * .24, r * .2, r * .2); g.fill(); } } }

/** Pola: pingüina con gorro. Unidades propias: mide unos 300 de alto, con los pies en el origen. */
function pola(g: G, p: Pose, tex: CanvasImageSource | null, ink: string) {
  const nod = Math.sin(p.t * 2.1) * .025 + (p.mood - .2) * .09, breath = 1 + Math.sin(p.t * 2.4) * .012, body = () => { g.beginPath(); g.moveTo(-92, 40); g.bezierCurveTo(-112, -60, -86, -150, 0, -156); g.bezierCurveTo(86, -150, 112, -60, 92, 40); g.closePath(); };
  g.save(); g.scale(1, breath); for (const s of [-1, 1]) { const lift = s > 0 ? p.point * 1.75 + p.mood * .25 : .06 + p.mood * .3; g.save(); g.translate(s * 82, -112); g.rotate(-s * (.16 + lift)); g.fillStyle = '#11153f'; g.beginPath(); g.moveTo(-s * 16, -10); g.bezierCurveTo(s * 34, 8, s * 40, 84, s * 12, 122); g.bezierCurveTo(-s * 6, 92, -s * 20, 40, -s * 16, -10); g.fill(); g.restore(); }
  body(); g.fillStyle = '#171b4d'; g.fill(); g.save(); body(); g.clip(); g.fillStyle = '#fbf7ea'; oval(g, 0, -20, 66, 116); g.fill(); g.restore(); g.restore();
  // Bufanda de nácar: la punta se mece con lo que dice.
  g.save(); g.beginPath(); g.roundRect(-70, -170, 140, 34, 17); const tail = Math.sin(p.t * 2.7) * 7 + p.mood * 16; g.moveTo(28, -146); g.lineTo(62, -146); g.lineTo(58 + tail, -66); g.lineTo(24 + tail, -70); g.closePath(); g.clip(); g.fillStyle = '#05050f'; g.fillRect(-110, -190, 240, 160); if (tex) g.drawImage(tex, -130, -200, 260, 260); g.restore();
  g.save(); g.translate(0, -170); g.rotate(nod); g.fillStyle = '#11153f'; oval(g, 0, -62, 78, 74); g.fill(); g.fillStyle = '#ffc30c'; for (const s of [-1, 1]) { oval(g, s * 60, -44, 17, 34, s * .25); g.fill(); } g.fillStyle = '#fbf7ea'; for (const s of [-1, 1]) { oval(g, s * 27, -58, 32, 36, s * .1); g.fill(); }
  eyes(g, p, 27, -62, 15, false); const open = p.mouth * 24; g.fillStyle = '#8f1f3f'; oval(g, 0, -24 + open * .4, 15, 5 + open * .62); g.fill(); g.fillStyle = '#f26a1b'; g.beginPath(); g.moveTo(-24, -33); g.quadraticCurveTo(0, -52, 24, -33); g.quadraticCurveTo(0, -14, -24, -33); g.fill(); g.fillStyle = '#d9540f'; g.beginPath(); g.moveTo(-18, -24 + open * .5); g.quadraticCurveTo(0, -6 + open, 18, -24 + open * .5); g.quadraticCurveTo(0, -16 + open * .8, -18, -24 + open * .5); g.fill();
  g.fillStyle = ink; g.beginPath(); g.moveTo(-76, -88); g.bezierCurveTo(-70, -170, 70, -170, 76, -88); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-84, -104, 168, 30, 15); g.fill(); const pom = Math.sin(p.t * 5) * 2 + p.mood * 8; oval(g, pom, -158, 22, 22); g.fill(); g.restore();
}
/** Don Témpano: serio arriba, y casi todo lo que piensa va debajo. */
function tempano(g: G, p: Pose, tex: CanvasImageSource | null, ink: string) {
  const sway = Math.sin(p.t * 1.3) * .03 + (p.mood - .2) * .05; g.save(); g.rotate(sway); const top: [number, number][] = [[-120, -40], [-104, -128], [-58, -176], [-30, -262], [22, -286], [48, -214], [92, -166], [122, -84], [128, -40]];
  g.beginPath(); top.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = '#eef8ff'; g.fill(); g.save(); g.clip(); g.fillStyle = '#bfe2f5'; g.beginPath(); g.moveTo(48, -214); g.lineTo(20, -40); g.lineTo(140, -40); g.lineTo(122, -84); g.lineTo(92, -166); g.fill(); g.fillStyle = '#d8effb'; g.beginPath(); g.moveTo(-30, -262); g.lineTo(-58, -176); g.lineTo(-20, -120); g.lineTo(22, -286); g.fill(); g.restore();
  g.save(); g.beginPath(); g.moveTo(-128, -40); g.lineTo(134, -40); g.lineTo(108, 60); g.lineTo(-96, 60); g.closePath(); g.clip(); g.fillStyle = '#0b3f8e'; g.fillRect(-150, -50, 300, 130); if (tex) { g.globalAlpha = .85; g.drawImage(tex, -150, -60, 300, 300); } g.restore();
  g.save(); g.translate(0, -112); eyes(g, p, 34, -18, 20, true); g.strokeStyle = '#17306b'; g.lineWidth = 8; g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 16, -52 - p.mood * 12); g.lineTo(s * 54, -48 - p.mood * 20 - (s > 0 ? p.point * 14 : 0)); g.stroke(); } const o = p.mouth * 30; g.fillStyle = '#17306b'; g.beginPath(); g.roundRect(-26, 22 - o * .2, 52, 9 + o, 6 + o * .4); g.fill(); if (o > 9) { g.fillStyle = '#ff7f93'; oval(g, 0, 26 + o * .72, 15, o * .22); g.fill(); } g.restore();
  g.fillStyle = ink; g.save(); g.translate(0, -58); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 34, -17); g.lineTo(s * 34, 17); g.closePath(); g.fill(); } oval(g, 0, 0, 10, 10); g.fill(); g.restore(); g.restore();
}
/** Sebastian, dibujado: boina, bigote y camisa blanca. Es una caricatura a propósito: no pasa por un video suyo. */
function sebastian(g: G, p: Pose, tex: CanvasImageSource | null, ink: string) {
  const nod = Math.sin(p.t * 1.7) * .022 + (p.mood - .2) * .07, breath = Math.sin(p.t * 2.2) * 1.6, skin = '#d9a07c', shade = '#c18663', hair = '#1d1614', open = p.mouth;
  // Brazo que señala la cifra.
  if (p.point > .02) { g.save(); g.translate(-96, 6); g.rotate(.5 - p.point * .75); g.fillStyle = '#e6eaf5'; g.beginPath(); g.roundRect(-24, -104, 48, 120, 22); g.fill(); g.fillStyle = skin; oval(g, 0, -116, 23, 25); g.fill(); g.beginPath(); g.roundRect(-9, -172, 17, 56, 8.5); g.fill(); g.restore(); }
  // Camisa, cuello y pañuelo de nácar en el bolsillo.
  g.fillStyle = '#fbfcff'; g.beginPath(); g.moveTo(-138, 60); g.bezierCurveTo(-138, -22, -96, -46 + breath, -40, -60 + breath); g.lineTo(40, -60 + breath); g.bezierCurveTo(96, -46 + breath, 138, -22, 138, 60); g.closePath(); g.fill();
  g.fillStyle = shade; g.beginPath(); g.moveTo(-31, -106); g.lineTo(31, -106); g.lineTo(34, -56 + breath); g.lineTo(0, -16 + breath); g.lineTo(-34, -56 + breath); g.closePath(); g.fill();
  g.fillStyle = '#e6eaf5'; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(q * 32, -76 + breath); g.lineTo(q * 66, -52 + breath); g.lineTo(q * 36, -14 + breath); g.lineTo(0, -16 + breath); g.closePath(); g.fill(); } g.strokeStyle = '#cbd2e6'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -14 + breath); g.lineTo(0, 60); g.stroke();
  g.save(); g.beginPath(); g.moveTo(54, 10); g.lineTo(70, -14); g.lineTo(80, 4); g.lineTo(94, -10); g.lineTo(98, 10); g.closePath(); g.clip(); g.fillStyle = ink; g.fillRect(50, -20, 60, 40); if (tex) g.drawImage(tex, 40, -40, 120, 120); g.restore();
  g.save(); g.translate(0, -150); g.rotate(nod);
  g.fillStyle = shade; for (const q of [-1, 1]) { oval(g, q * 71, -8, 13, 21, q * .12); g.fill(); }
  g.fillStyle = hair; g.beginPath(); g.roundRect(-72, -62, 144, 60, 18); g.fill();
  const jaw = open * 7; g.fillStyle = skin; g.beginPath(); g.moveTo(-66, -56); g.lineTo(66, -56); g.bezierCurveTo(70, 4, 60, 44 + jaw, 26, 66 + jaw); g.quadraticCurveTo(0, 78 + jaw, -26, 66 + jaw); g.bezierCurveTo(-60, 44 + jaw, -70, 4, -66, -56); g.closePath(); g.fill();
  // Ojos y cejas.
  g.save(); g.translate(0, -12); eyes(g, p, 28, 0, 12, true); g.restore(); g.strokeStyle = hair; g.lineCap = 'round'; g.lineWidth = 6; for (const q of [-1, 1]) { const up = p.mood * 9 + p.point * 4; g.beginPath(); g.moveTo(q * 14, -35 - up * .8); g.quadraticCurveTo(q * 30, -42 - up, q * 48, -31 - up * .5); g.stroke(); }
  g.strokeStyle = shade; g.lineWidth = 5; g.beginPath(); g.moveTo(3, -8); g.quadraticCurveTo(13, 14, 7, 18); g.quadraticCurveTo(0, 22, -8, 18); g.stroke();
  // Boca y bigote.
  g.fillStyle = '#6e1f2a'; g.beginPath(); g.ellipse(0, 41 + open * 5, 17 - open * 2, 3 + open * 12, 0, 0, Math.PI * 2); g.fill(); if (open > .25) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-10, 34, 20, 4 + open * 2, 2); g.fill(); g.fillStyle = '#e2707d'; oval(g, 0, 47 + open * 10, 8, open * 4); g.fill(); }
  g.fillStyle = hair; for (const q of [-1, 1]) { g.beginPath(); g.globalAlpha *= .8; g.moveTo(q * 2, 28); g.quadraticCurveTo(q * 16, 26, q * 27, 39); g.quadraticCurveTo(q * 13, 35, q * 2, 33); g.closePath(); g.fill(); g.globalAlpha /= .8; }
  // Boina de lana.
  g.fillStyle = '#4b4642'; g.beginPath(); g.moveTo(-82, -56); g.bezierCurveTo(-104, -112, -52, -142, 6, -138); g.bezierCurveTo(66, -136, 100, -104, 82, -56); g.closePath(); g.fill(); g.save(); g.clip(); g.strokeStyle = '#5f5953'; g.lineWidth = 3; for (let q = -140; q < 140; q += 15) { g.beginPath(); g.moveTo(q, -150); g.lineTo(q + 44, -50); g.stroke(); g.beginPath(); g.moveTo(q + 44, -150); g.lineTo(q, -50); g.stroke(); } g.restore();
  g.fillStyle = '#35312e'; g.beginPath(); g.moveTo(-80, -58); g.quadraticCurveTo(0, -88, 80, -58); g.quadraticCurveTo(66, -36, 0, -46); g.quadraticCurveTo(-66, -36, -80, -58); g.fill(); g.fillStyle = '#4b4642'; oval(g, 4, -139, 9, 5); g.fill(); g.restore();
}
export function drawHost(g: G, who: Host, p: Pose, x: number, y: number, size: number, tex: CanvasImageSource | null, ink: string) {
  if (who === 'nadie' || who === 'camara' || p.enter <= 0) return; const k = size / 300; g.save(); g.translate(x, y + (1 - p.enter) * size * 1.15); g.scale(k, k * (1 + (1 - Math.min(1, p.enter)) * .1)); g.shadowColor = '#00001f88'; g.shadowBlur = 26 * k; g.shadowOffsetY = 8 * k; g.shadowColor = 'transparent'; (who === 'pola' ? pola : who === 'sebastian' ? sebastian : tempano)(g, p, tex, ink); g.restore();
}
export const enterAt = (t: number, from: number, to: number) => t < from ? 0 : t > to ? Math.max(0, 1 - (t - to) * 4) : Math.min(1.08, spring(t - from, 1.9, .5));
