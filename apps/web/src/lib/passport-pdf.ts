// SPDX-License-Identifier: AGPL-3.0-or-later
// Libreta y tarjeta en PDF, a tamaño real. Los párrafos HTML del dibujo se vuelven texto SVG: Safari no
// deja leer un lienzo que los contenga.
import { pdf, sheet, type Sheet } from './pdf';

const NS = 'http://www.w3.org/2000/svg', SIZE: Record<string, [number, number]> = { small: [11.5, 1.5], card: [22, 1.42], note: [17, 1.94], declare: [16.5, 1.38], tongue: [16.5, 1.28], '': [14.5, 1.5] };
function flat(svg: SVGSVGElement, bleed = false): string {
  const copy = svg.cloneNode(true) as SVGSVGElement, pen = document.createElement('canvas').getContext('2d')!; copy.setAttribute('xmlns', NS);
  // Sangrado de imprenta: el fondo sigue 3 mm más allá del corte.
  if (bleed) { const [, , w, h] = copy.getAttribute('viewBox')!.split(' ').map(Number), b = w === 440 ? 15 : 30; copy.setAttribute('viewBox', `${-b} ${-b} ${w + 2 * b} ${h + 2 * b}`); copy.querySelectorAll('clipPath rect').forEach(r => { if (Number(r.getAttribute('width')) === w) { r.setAttribute('x', String(-b)); r.setAttribute('y', String(-b)); r.setAttribute('width', String(w + 2 * b)); r.setAttribute('height', String(h + 2 * b)); r.removeAttribute('rx'); } }); copy.querySelectorAll('rect,image').forEach(r => { if (Number(r.getAttribute('width')) === w && !r.closest('clipPath')) { r.setAttribute('x', String(-b)); r.setAttribute('y', String(-b)); r.setAttribute('width', String(w + 2 * b)); r.setAttribute('height', String(h + 2 * b)); } }); }
  copy.querySelectorAll('foreignObject').forEach(o => {
    const x = Number(o.getAttribute('x')), width = Number(o.getAttribute('width')), box = o.firstElementChild!, kind = Object.keys(SIZE).find(k => k && box.classList.contains(k)) ?? '', [size, high] = SIZE[kind], mid = box.classList.contains('center'), g = document.createElementNS(NS, 'g'); let y = Number(o.getAttribute('y')) + size * (kind === 'note' ? 1.3 : 1.12); pen.font = `400 ${size}px Jost`;
    const put = (text: string, at: number) => { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', String(mid ? x + width / 2 : at)); t.setAttribute('y', y.toFixed(1)); t.setAttribute('font-size', String(size)); t.setAttribute('fill', '#1b2b64'); if (mid) t.setAttribute('text-anchor', 'middle'); t.textContent = text; g.appendChild(t); };
    const flow = (text: string, at: number) => { let line = ''; for (const w of text.split(/\s+/)) { if (line && pen.measureText(`${line} ${w}`).width > width - (at - x)) { put(line, at); y += size * high; line = w; } else line = line ? `${line} ${w}` : w; } put(line, at); y += size * high; };
    if (box.tagName.toLowerCase() === 'ul') box.querySelectorAll('li').forEach(li => { put('•', x); flow(li.textContent ?? '', x + 14); y += 13; });
    else box.innerHTML.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').split('\n').forEach(p => { const t = document.createElement('i'); t.innerHTML = p; if (t.textContent) flow(t.textContent, x); else y += size * high; });
    o.replaceWith(g);
  });
  copy.querySelectorAll('.mono').forEach(t => t.setAttribute('style', 'font-family:ui-monospace,Menlo,Consolas,monospace')); return new XMLSerializer().serializeToString(copy);
}
/** Tapa: la foto y su franja de nácar, del mismo lado que en pantalla. */
const wrap = (cover: HTMLElement) => { const img = cover.querySelector('img')!, shell = /url\("?(data:[^"]+)"?\)/.exec(cover.querySelector<HTMLElement>('.nacar')?.style.backgroundImage ?? '')?.[1], x = /contraportada/.test(img.src) ? 374 : 0; return `<svg xmlns="${NS}" viewBox="0 0 440 625"><defs><clipPath id="lomo"><rect x="${x}" width="66" height="625"/></clipPath></defs><image href="${img.src}" width="440" height="625" preserveAspectRatio="xMidYMid slice"/>${shell ? `<g clip-path="url(#lomo)"><image href="${shell}" x="${x - 160}" y="0" width="387" height="387"/><image href="${shell}" x="${x - 160}" y="387" width="387" height="387"/></g><path d="M${x ? 374 : 66} 0V625" stroke="#d9b25a" stroke-width="1.4"/>` : ''}</svg>`; };
export async function passportPdf(root: Element, kind: 'book' | 'card', press = false): Promise<Blob> {
  const out: Sheet[] = []; await document.fonts.ready;
  for (const el of root.querySelectorAll<HTMLElement | SVGSVGElement>('span.leaf-svg,svg.leaf-svg')) out.push({ ...await sheet(el instanceof HTMLElement ? wrap(el) : flat(el as SVGSVGElement, press), (kind === 'book' ? [88, 125] : [85.6, 54]).map(v => v + (press ? 6 : 0)) as [number, number], 400), ...(press ? { bleed: 3 } : {}) });
  return pdf(out, kind === 'book' ? 'Pasaporte científico de campo · OLEA' : 'Tarjeta · OLEA');
}
