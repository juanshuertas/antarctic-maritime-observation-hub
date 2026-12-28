// SPDX-License-Identifier: AGPL-3.0-or-later
// La hoja para aliados: una página con lo que se puede comprobar, lo que falta y lo que se pide.
// Sin cifras de mercado ni promesas de ganancia. Los conteos salen del catálogo público al descargarla.
import QRCode from 'qrcode';
import { pdf, sheet } from './pdf';
import { A4, H, W, logo, nacre, page, para, ready } from './paper';

export const REPO = 'https://github.com/juanshuertas/antarctic-maritime-observation-hub', SITE = 'https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/';
/** Contados en GitHub el día indicado. No se consultan solos para no enviar visitas a terceros. */
export const MERGED = { n: 86, day: '28 de diciembre de 2026' };
export interface Facts { layers: number; sources: number; sealed: number }
export async function facts(): Promise<Facts> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/science/living_catalog.json`); if (!r.ok) throw new Error('catálogo'); const { layers } = await r.json() as { layers: { source?: string; sha256?: string }[] };
  return { layers: layers.length, sources: new Set(layers.map(l => l.source).filter(Boolean)).size, sealed: layers.filter(l => l.sha256).length };
}
export const MISSING = ['Una fundación o empresa que firme, reciba y rinda cuentas.', 'Revisión científica externa de los modelos y los reportes.', 'Validación en campo de los modelos. Está propuesta, no hecha.', 'Una auditoría de seguridad y de protección de datos.'];
export const ASKS: [string, string][] = [['Tiempo', 'Horas de un abogado, una contadora o un científico que revise.'], ['Datos o equipos', 'Un sensor, una serie de datos o un puesto en una salida de campo.'], ['Un piloto pequeño', 'Un lugar, un número por cambiar y un tercero que lo mida.']];
export const NEVER = 'OLEA no vende monedas ni fichas y no promete ganancias. Esta hoja no es una oferta de valores ni una invitación a invertir.';

export async function allyPdf(): Promise<Blob> {
  await ready(); const f = await facts(), qr = await QRCode.toDataURL(REPO, { errorCorrectionLevel: 'M', margin: 0, width: 600, color: { dark: '#000078', light: '#ffffff' } }), today = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  const N = '#000078', S = '#3d3d8f', L = 48, w = W - 96; let s = nacre('tejido', 11, 0, 0, W, 170, 'top') + logo(62, 46, 28, '#ffffff'), y = 196;
  const put = (t: string, x: number, wide: number, style: Parameters<typeof para>[4], gap = 0) => { const p = para(t, x, y, wide, style); s += p.svg; y = p.y + gap; };
  put('Un observatorio abierto de la Antártida, hecho en Colombia', L, w, { size: 47, weight: 800, lead: .98, tight: -1.6 }, 12);
  put('OLEA reúne en un mapa datos públicos de hielo, mar, barcos y vida antártica, y dice de dónde sale cada uno. También sirve para registrar observaciones y hacer reportes. Es un proyecto independiente.', L, w, { size: 18.5, fill: S }, 24);
  const box = (w - 36) / 4; ([[f.layers, 'capas en el catálogo', '#ffc30c'], [f.sources, 'créditos de fuente distintos', '#ff8a73'], [f.sealed, 'capas con huella SHA-256', '#cfe8f5'], [MERGED.n, 'cambios unidos en GitHub', '#b9a5ee']] as [number, string, string][]).forEach(([n, t, c], i) => { const x = L + i * (box + 12); s += `<rect x="${x}" y="${y}" width="${box}" height="138" rx="24" fill="${c}"/><text x="${x + 18}" y="${y + 66}" font-size="60" font-weight="800" letter-spacing="-3" fill="${N}">${n}</text>${para(t, x + 18, y + 82, box - 30, { size: 14.5, weight: 600, lead: 1.15 }).svg}`; }); y += 156;
  put(`Capas, fuentes y huellas: catálogo del sitio, ${today}. Cambios: pull requests unidos en el repositorio, contados el ${MERGED.day}.`, L, w, { size: 11.5, fill: S }, 24);
  const half = (w - 40) / 2, top = y; put('Compruébalo', L, half, { size: 25, weight: 800, tight: -.5 }, 8); for (const [a, b] of [['El mapa', 'Abierto, sin cuenta.'], ['El código', 'Público en GitHub, con su historia completa.'], ['Las fuentes', 'Cada capa se abre y muestra la suya.'], ['El póster', 'Resumen 1820, conferencia del SCAR, Oslo, 2026.']]) { const at = y; put(a, L, 96, { size: 15, weight: 700 }); y = at; put(b, L + 104, half - 104, { size: 15 }, 8); }
  const left = y; y = top; put('Falta', L + half + 40, half, { size: 25, weight: 800, tight: -.5 }, 8); for (const m of MISSING) { s += `<path d="M${L + half + 40} ${y + 9}h12" stroke="#e4154c" stroke-width="4"/>`; put(m, L + half + 64, half - 24, { size: 15 }, 8); }
  y = Math.max(left, y) + 16; s += `<rect x="${L}" y="${y}" width="${w}" height="196" rx="28" fill="${N}"/>`; const deep = y; y += 24; put('Qué pedimos', L + 28, 380, { size: 29, weight: 800, fill: '#ffffff', tight: -.6 }, 12); const row = y; ASKS.forEach(([a, b], i) => { y = row; const third = (w - 56 - 40) / 3, x = L + 28 + i * (third + 20); put(a, x, third, { size: 18, weight: 700, fill: '#ffc30c' }, 5); put(b, x, third, { size: 15, fill: '#ffffff' }); }); y = deep + 196 + 22;
  s += `<image href="${qr}" x="${W - L - 104}" y="${y}" width="104" height="104"/>`; put(NEVER, L, w - 140, { size: 15, weight: 600 }, 8); put(`Sitio: ${SITE}`, L, w - 140, { size: 13, fill: S }, 3); put(`Código y contacto: ${REPO}`, L, w - 140, { size: 13, fill: S });
  if (Math.max(y, deep + 322) > H - 20) console.error('La hoja para aliados se sale por', Math.round(Math.max(y, deep + 322) - H + 20));
  return pdf([await sheet(page(s), A4, 220)], 'OLEA · Hoja para aliados');
}
