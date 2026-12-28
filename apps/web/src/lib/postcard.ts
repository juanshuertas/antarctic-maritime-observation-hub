// SPDX-License-Identifier: AGPL-3.0-or-later
// La postal de un registro: foto, sello con el lugar y matasellos. Se dibuja en el aparato.
import { ANTARCTICA } from '../components/PassportArt';
import { MARK } from './brand';
import { toPolar } from './polar-smoc-field';

export interface Card { photo?: string; kind: string; when: string; lat: number | null; lon: number | null; notes: string; key: string }
const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
export async function postcard(c: Card): Promise<string> {
  await document.fonts.load('700 60px Jost').catch(() => {}); const W = 1500, H = 1000, el = document.createElement('canvas'); el.width = W; el.height = H; const g = el.getContext('2d')!, navy = '#000078';
  g.fillStyle = '#fffdf6'; g.fillRect(0, 0, W, H); const m = 44, pw = 930, ph = H - m * 2;
  if (c.photo) { const i = await load(c.photo), k = Math.max(pw / i.width, ph / i.height); g.save(); g.beginPath(); g.rect(m, m, pw, ph); g.clip(); g.drawImage(i, m + (pw - i.width * k) / 2, m + (ph - i.height * k) / 2, i.width * k, i.height * k); g.restore(); }
  else { const f = g.createLinearGradient(0, 0, pw, ph); f.addColorStop(0, '#0071bb'); f.addColorStop(1, navy); g.fillStyle = f; g.fillRect(m, m, pw, ph); g.save(); g.translate(m + pw / 2, m + ph / 2); g.scale(6.4, 6.4); g.fillStyle = '#fff'; g.fill(new Path2D(MARK), 'evenodd'); g.restore(); }
  const x = m + pw + 48, right = W - m; g.save(); g.translate(right - 210, m); g.fillStyle = navy; g.fillRect(0, 0, 210, 250); g.fillStyle = '#fffdf6'; for (let i = 0; i <= 10; i++) { for (const y of [0, 250]) { g.beginPath(); g.arc(i * 21, y, 6.4, 0, 7); g.fill(); } } for (let i = 0; i <= 12; i++) { for (const q of [0, 210]) { g.beginPath(); g.arc(q, i * 250 / 12, 6.4, 0, 7); g.fill(); } }
  g.translate(105, 112); g.scale(1.72, 1.72); g.fillStyle = '#cfe3ff'; g.fill(new Path2D(ANTARCTICA)); if (c.lat !== null && c.lon !== null) { let [px, py] = toPolar(c.lon, c.lat).map(v => v * 46 / 2_700_000); const r = Math.hypot(px, py); if (r > 47) { px *= 47 / r; py *= 47 / r; } g.fillStyle = '#ffc30c'; g.beginPath(); g.arc(px, -py, 4.2, 0, 7); g.fill(); } g.restore();
  g.fillStyle = '#fff'; g.font = '700 25px Jost'; g.textAlign = 'center'; g.fillText('OLEA', right - 105, m + 229);
  const when = new Date(c.when); g.save(); g.translate(right - 262, m + 214); g.rotate(-.2); g.strokeStyle = g.fillStyle = '#e4154ccc'; g.lineWidth = 4; for (const r of [80, 58]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } g.font = '700 25px Jost'; g.fillText(when.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace(/\.| de/g, '').toUpperCase(), 0, 2); g.font = '600 20px Jost'; g.fillText(String(when.getFullYear()), 0, 26); for (let i = 0; i < 4; i++) { g.beginPath(); for (let q = 0; q <= 60; q++) { const X = -86 - q * 1.9, Y = -30 + i * 19 + Math.sin(q / 5) * 5; if (q) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke(); } g.restore();
  g.textAlign = 'left'; g.fillStyle = navy; const wrap = (text: string, font: string, y: number, step: number, max: number) => { g.font = font; let line = '', n = 0; for (const w of text.split(/\s+/)) { const next = line ? `${line} ${w}` : w; if (g.measureText(next).width > right - x && line) { g.fillText(n === max - 1 ? `${line}…` : line, x, y); y += step; line = w; if (++n >= max) return y; } else line = next; } if (line) { g.fillText(line, x, y); y += step; } return y; };
  let y = wrap(c.kind, '700 47px Jost', 430, 50, 3) + 6; y = wrap(c.notes || '', '400 27px Jost', y, 37, 7);
  g.strokeStyle = '#b9c0e2'; g.lineWidth = 2; for (const q of [812, 862]) { g.beginPath(); g.moveTo(x, q); g.lineTo(right, q); g.stroke(); } g.font = '600 27px Jost'; g.fillText(c.lat !== null && c.lon !== null ? `${Math.abs(c.lat).toFixed(3)}° ${c.lat < 0 ? 'S' : 'N'}, ${Math.abs(c.lon).toFixed(3)}° ${c.lon < 0 ? 'O' : 'E'}` : 'Lugar sin declarar', x, 802); g.font = '400 25px Jost'; g.fillText(when.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }), x, 852);
  g.font = '400 20px Jost'; g.fillStyle = '#50509c'; g.fillText(c.key ? `Firmado por el aparato ${c.key}` : 'Sin firma', x, 902); const f = g.createLinearGradient(x, 0, right, 0); ['#ffc30c', '#e4154c', '#9a166f', '#0071bb', '#71b03c'].forEach((q, i) => f.addColorStop(i / 4, q)); g.fillStyle = f; g.fillRect(x, 940, right - x, 9);
  return el.toDataURL('image/jpeg', .92);
}
