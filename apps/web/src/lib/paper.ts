// SPDX-License-Identifier: AGPL-3.0-or-later
// Hojas en SVG con texto que se parte solo. Una unidad es un cuarto de milímetro: A4 mide 840 por 1188.
import { inkOn } from './palette';
import { LOGO_BOX, MARK, WORD } from './brand';
import { texture, type TEXTURES } from './art';

export const A4: [number, number] = [210, 297], W = 840, H = 1188;
export const xml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
let pen: CanvasRenderingContext2D | undefined;
export async function ready() { await Promise.all(['400 20px Jost', '600 20px Jost', '800 20px Jost'].map(f => document.fonts.load(f))).catch(() => {}); pen = document.createElement('canvas').getContext('2d')!; }
export function split(text: string, width: number, size: number, weight = 400): string[] {
  pen!.font = `${weight} ${size}px Jost`; const out: string[] = [];
  for (const part of text.split('\n')) { let line = ''; for (let w of part.split(/\s+/)) {
    while (pen!.measureText(w).width > width && w.length > 1) { let n = w.length - 1; while (n > 1 && pen!.measureText(w.slice(0, n)).width > width) n--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, n)); w = w.slice(n); }
    if (line && pen!.measureText(`${line} ${w}`).width > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w; } out.push(line); }
  return out;
}
export interface Style { size?: number; weight?: number; fill?: string; lead?: number; tight?: number; max?: number }
/** Escribe un párrafo desde su borde de arriba y dice dónde terminó. */
export function para(text: string, x: number, y: number, width: number, { size = 14, weight = 400, fill = '#000078', lead = 1.32, tight = 0, max = 99 }: Style = {}): { svg: string; y: number } {
  let lines = split(text, width, size, weight); if (lines.length > max) { lines = lines.slice(0, max); lines[max - 1] = lines[max - 1].replace(/\s*\S*$/, '…'); }
  return { svg: lines.map((l, i) => `<text x="${x}" y="${(y + size * .8 + i * size * lead).toFixed(1)}" font-size="${size}" font-weight="${weight}" fill="${fill}"${tight ? ` letter-spacing="${tight}"` : ''}>${xml(l)}</text>`).join(''), y: y + size * .8 + (lines.length - 1) * size * lead + size * .34 };
}
/** Marca blanca sobre una placa oscura, para que se lea encima del nácar. */
export const logo = (x: number, y: number, high: number, fill: string) => `<rect x="${x - high * .5}" y="${y - high * .5}" width="${(high * 4.484).toFixed(1)}" height="${high * 2}" rx="${high}" fill="#05050f"/><svg x="${x}" y="${y}" width="${(high * 3.484).toFixed(1)}" height="${high}" viewBox="${LOGO_BOX}"><path fill="${fill}" fill-rule="evenodd" d="${MARK}${WORD}"/></svg>`;
/** Franja de nácar recortada a una caja. */
export function nacre(kind: typeof TEXTURES[number][0], seed: number, x: number, y: number, w: number, h: number, id: string, round = 0): string {
  const k = Math.max(w, h) / 600, body = texture(kind, seed, 600).replace(/^<svg[^>]*>|<\/svg>$/g, '');
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}"/></clipPath><g clip-path="url(#${id})"><g transform="translate(${x} ${y}) scale(${k})">${body}</g></g>`;
}
export const page = (body: string, ground = '#ffffff') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Jost,sans-serif"><rect width="${W}" height="${H}" fill="${ground}"/>${body}</svg>`;
export { inkOn };
