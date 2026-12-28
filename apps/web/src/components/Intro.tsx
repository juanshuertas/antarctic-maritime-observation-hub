// SPDX-License-Identifier: AGPL-3.0-or-later
// Entrada: astillas de nácar que giran en la oscuridad dibujan el océano; el hueco del centro resulta ser la
// Antártida, y por ese hueco se entra al mapa. Dura siete segundos, sale una vez al día y se puede saltar.
import { useEffect, useRef, useState } from 'react';
import { MARK, WORD } from '../lib/brand';
import './intro.css';

const SEEN = 'olea:intro:v1', END = 8.1, HOLE = `M${MARK.split('M').slice(2).join('M')}`;
const SHELL = ['#7df5dc', '#74b4ff', '#b18cff', '#ff97cd', '#ffcf9a', '#b4ffd6'];
const day = () => new Date().toLocaleDateString('sv');
export const introDue = () => { try { return localStorage.getItem(SEEN) !== day() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const ease = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
export default function Intro({ english, done }: { english: boolean; done: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), finish = useRef(done), [line, setLine] = useState(-1); finish.current = done;
  const lines = english ? ['There is an ocean that goes all the way round the world.', 'At its centre, a void.', 'Come closer.'] : ['Hay un océano que le da la vuelta al mundo.', 'En el centro, un vacío.', 'Acércate.'];
  useEffect(() => {
    try { localStorage.setItem(SEEN, day()); } catch { /* sin guardar */ }
    const el = canvas.current!, g = el.getContext('2d')!, hole = new Path2D(HOLE), mark = new Path2D(MARK), word = new Path2D(WORD), test = document.createElement('canvas').getContext('2d')!;
    let frame = 0, start = 0, gone = false, said = -1; const leave = () => { if (gone) return; gone = true; cancelAnimationFrame(frame); finish.current(); };
    // Cada chispa vive en el agua: fuera del continente y dentro del disco.
    const spark = Array.from({ length: 2600 }, () => { let a = 0, r = 0; do { a = Math.random() * 6.283; r = 50 * Math.sqrt(Math.random()); } while (test.isPointInPath(hole, r * Math.cos(a), r * Math.sin(a))); return { a, r, v: (.16 + .5 * Math.random()) * (r > 34 ? 1 : .55), at: .3 + 3.4 * Math.random() ** 1.7, s: .35 + Math.random() * .9 }; });
    const colors = ['#ffc30c', '#e4154c', '#9a166f', '#0071bb', '#71b03c'];
    const draw = (now: number) => {
      start ||= now; const t = (now - start) / 1000; if (t >= END) { leave(); return; } frame = requestAnimationFrame(draw);
      const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(2, devicePixelRatio); if (el.width !== Math.round(w * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
      const next = t < 1 ? -1 : t < 3.1 ? 0 : t < 4.7 ? 1 : t < 6.6 ? -1 : 2; if (next !== said) { said = next; setLine(next); }
      const size = Math.min(w, h) * .0068, together = ease((t - 4.9) / .8) * (1 - ease((t - 6.5) / .7)), dive = ease((t - 6.75) / 1.3) ** 2.4, shift = -112 * together, scale = size * (1 - together * (1 - Math.min(.58, w * .84 / (324 * size)))) * (.8 + .2 * ease(t / 4)) * (1 + dive * 46);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#030309'; g.fillRect(0, 0, w, h);
      const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .62), blue = ease((t - 1) / 3) * (1 - .3 * together); glow.addColorStop(0, `rgba(0,0,120,${.62 * blue})`); glow.addColorStop(1, 'rgba(0,0,12,0)'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
      g.translate(w / 2 + shift * scale, h / 2); g.scale(scale, scale); const solid = ease((t - 3.7) / 1.1);
      if (solid < 1) { g.lineCap = 'butt'; for (const p of spark) { const k = ease((t - p.at) / .9); if (!k) continue; const turn = p.a + p.v * t * (1 - .5 * solid), wide = .05 + .3 * p.v * (1 - solid) * k; if (test.isPointInPath(hole, p.r * Math.cos(turn), p.r * Math.sin(turn))) continue; g.globalAlpha = k * (.35 + .65 * p.s) * (1 - solid * .4); const hue = (p.s * 3.7 + turn * .42 + t * .16) % 1 * SHELL.length, tone = SHELL[Math.floor(hue) % SHELL.length]; g.globalAlpha *= .45 + .55 * Math.abs(Math.sin(turn * 2.3 + p.s * 40 + t * 1.7)); g.strokeStyle = solid > .55 ? '#ffffff' : tone; g.lineWidth = p.s * (.62 + solid * 1.4); g.beginPath(); g.arc(0, 0, p.r, turn - wide, turn); g.stroke(); } g.globalAlpha = 1; }
      if (solid) { g.globalAlpha = solid; g.fillStyle = '#fff'; g.fill(mark, 'evenodd'); g.globalAlpha = 1; }
      if (together > .02) { g.save(); g.beginPath(); g.rect(54, -60, 300 * together, 120); g.clip(); g.globalAlpha = together; g.fillStyle = '#fff'; g.fill(word); g.restore(); const sweep = ease((t - 5.3) / .8); g.lineWidth = 3.4; g.lineCap = 'butt'; colors.forEach((c, i) => { const from = -50 + 320 * i / 5, to = -50 + 320 * Math.min(sweep, (i + 1) / 5); if (to > from) { g.globalAlpha = together; g.strokeStyle = c; g.beginPath(); g.moveTo(from, 68); g.lineTo(to + .2, 68); g.stroke(); } }); g.globalAlpha = 1; }
      // El hueco se abre y deja ver el mapa que ya está cargado detrás.
      const open = ease((t - 6.7) / .7); if (open) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = open; g.fill(hole); if (dive > .5) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = ease((dive - .5) / .5); g.fillRect(0, 0, el.width, el.height); } g.globalAlpha = 1; }
    };
    frame = requestAnimationFrame(draw); const key = () => leave(); window.addEventListener('keydown', key); return () => { gone = true; cancelAnimationFrame(frame); window.removeEventListener('keydown', key); };
  }, []);
  return <div className="intro" data-out={line === 2 || undefined} onClick={() => finish.current()}><canvas ref={canvas} aria-hidden="true" />{lines.map((text, i) => <p key={i} data-on={line === i || undefined} aria-hidden={line !== i}>{text}</p>)}<button type="button">{english ? 'Skip' : 'Saltar'}</button></div>;
}
