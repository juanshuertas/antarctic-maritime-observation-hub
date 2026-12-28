// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF, PNG y SVG hechos en el navegador, sin servicios externos. Cada hoja del PDF es una imagen JPEG a tamaño real.
export interface Sheet { jpeg: Uint8Array; px: [number, number]; mm: [number, number]; bleed?: number }
const utf16 = (s: string) => '<FEFF' + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';

export function pdf(sheets: Sheet[], title: string): Blob {
  const text = new TextEncoder(), parts: (Uint8Array<ArrayBuffer>)[] = [], at: number[] = []; let size = 0;
  const put = (d: string | Uint8Array) => { const b = Uint8Array.from(typeof d === 'string' ? text.encode(d) : d); parts.push(b); size += b.length; };
  const obj = (id: number, head: string, body?: Uint8Array) => { at[id] = size; put(`${id} 0 obj\n${head}\n`); if (body) { put('stream\n'); put(body); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${sheets.length}/Kids[${sheets.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`); obj(3, `<</Title${utf16(title)}/Producer${utf16('OLEA')}>>`);
  sheets.forEach((s, i) => {
    const [w, h] = s.mm.map(v => (v * 72 / 25.4).toFixed(3)), draw = text.encode(`q ${w} 0 0 ${h} 0 0 cm /I Do Q`), id = 4 + i * 3;
    obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]${s.bleed ? `/BleedBox[0 0 ${w} ${h}]/TrimBox[${[s.bleed, s.bleed, s.mm[0] - s.bleed, s.mm[1] - s.bleed].map(v => (v * 72 / 25.4).toFixed(3)).join(' ')}]` : ''}/Resources<</XObject<</I ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`);
    obj(id + 1, `<</Type/XObject/Subtype/Image/Width ${s.px[0]}/Height ${s.px[1]}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${s.jpeg.length}>>`, s.jpeg); obj(id + 2, `<</Length ${draw.length}>>`, draw);
  });
  const start = size; put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${at.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

const asUrl = (b: Blob) => new Promise<string>(ok => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(b); });
let font = '';
/** Letra del sitio dentro del dibujo: sin ella, la imagen saldría con otra. */
export async function fontCss(): Promise<string> {
  if (!font) { const r = await fetch(`${import.meta.env.BASE_URL}fonts/Jost-Variable.woff2`); if (r.ok) font = `@font-face{font-family:Jost;font-weight:100 900;src:url(${await asUrl(await r.blob())}) format('woff2')}`; }
  return font;
}
/** Vuelve autónomo un SVG de la página: letra e imágenes van adentro. */
export async function standalone(svg: string): Promise<string> {
  let out = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  for (const [, url] of [...out.matchAll(/(?:href|src)="((?!data:|#)[^"]+)"/g)]) out = out.replaceAll(`"${url}"`, `"${await fetch(url).then(r => r.blob()).then(asUrl)}"`);
  return out.replace(/<svg([^>]*)>/, `<svg$1><style>${await fontCss()} text{font-family:Jost,sans-serif}</style>`);
}
export async function paint(svg: string, px: [number, number], type = 'image/jpeg', quality = .92): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([await standalone(svg.replace(/^<svg/, `<svg width="${px[0]}" height="${px[1]}"`))], { type: 'image/svg+xml' })), image = new Image();
  try { await new Promise((ok, no) => { image.onload = ok; image.onerror = () => no(new Error('no se pudo dibujar')); image.src = url; }); await image.decode().catch(() => {}); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const c = document.createElement('canvas'); [c.width, c.height] = px; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, ...px); g.drawImage(image, 0, 0, ...px);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('imagen vacía')), type, quality));
}
export const sheet = async (svg: string, mm: [number, number], dpi = 300): Promise<Sheet> => { const px: [number, number] = [Math.round(mm[0] / 25.4 * dpi), Math.round(mm[1] / 25.4 * dpi)]; return { px, mm, jpeg: new Uint8Array(await (await paint(svg, px)).arrayBuffer()) }; };
export function download(blob: Blob, name: string) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 8000); }
