// SPDX-License-Identifier: AGPL-3.0-or-later
// Las hojas de las revistas de análisis: notas escritas a mano, debates a dos voces, glosario y créditos. Van con la misma
// línea gráfica de las revistas por tema (edition-kit.ts), pero no se arman al azar: cada número sale igual siempre.
// Cada nota lleva su etiqueta (Hechos, Análisis, Opinión o Debate) y sus fuentes al pie. Aquí no hay red.
import { back, cover, e, kitCss, src, title, type CoverKind, type Photo, type Plate, type Tone } from './edition-kit';

export type Label = 'Hechos' | 'Análisis' | 'Opinión' | 'Debate' | 'Nota del editor';
export type Ref = [string, string];
export interface Kit { font: string; nacre: string; outline: string; living: string }
export interface Pages { kit: Kit; photos: Photo[]; pick: (file: string) => Photo }
/** Una revista de análisis. `photos` son nombres de public/revista/fotos sin extensión; la primera va en la portada. */
export interface Analysis {
  id: string; name: string; kicker: string; note: string; title: string; issue: string; cover: CoverKind; tone: Tone; nacre: number; photos: string[]; hooks: string[];
  /** Cuándo se revisaron las cifras, en palabras. */
  checked: string; author: string; limits: string; sources: Ref[];
  pages: (p: Pages) => Plate[];
}

const TAG: Record<Label, string> = { Hechos: 't-hechos', Análisis: 't-analisis', Opinión: 't-opinion', Debate: 't-debate', 'Nota del editor': 't-editor' };
/** Texto con **negritas**. Todo lo demás se escapa. */
export const rich = (t: string) => e(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const refs = (list: Ref[]) => `<div class="refs"><b>Fuentes</b>${list.map(([a, u]) => src(a, u)).join('')}</div>`;
const tag = (l: Label) => `<span class="tag ${TAG[l]}">${e(l)}</span>`;
/** Nota de una hoja: etiqueta, título, entrada, texto a dos columnas y, si hace falta, un recuadro. */
export function nota(label: Label, t: string, lead: string, body: string[], sources: Ref[], aside?: [string, string]): Plate {
  return { kind: 'nota', html: `<section class="page ed nota">${tag(label)}${title(t, 38)}<p class="lead">${rich(lead)}</p><div class="cols">${body.map(p => `<p>${rich(p)}</p>`).join('')}</div>${aside ? `<div class="aside"><b>${e(aside[0])}</b><p>${rich(aside[1])}</p></div>` : ''}${refs(sources)}</section>` };
}
/** Dos posturas lado a lado. La revista no da veredicto: lo dice arriba. */
export function debate(t: string, intro: string, a: { head: string; items: string[] }, b: { head: string; items: string[] }, close: string, sources: Ref[]): Plate {
  const side = (q: typeof a, k: string) => `<div class="${k}"><h3>${e(q.head)}</h3><ul>${q.items.map(i => `<li>${rich(i)}</li>`).join('')}</ul></div>`;
  return { kind: 'debate', html: `<section class="page ed debate">${tag('Debate')}${title(t, 36)}<p class="lead">${rich(intro)}</p><div class="sides">${side(a, 'yes')}${side(b, 'no')}</div><p class="close">${rich(close)}</p>${refs(sources)}</section>` };
}
/** Glosario: palabra y una o dos líneas. */
export const glosa = (t: string, lead: string, items: [string, string][], sources: Ref[]): Plate => ({ kind: 'glosa', html: `<section class="page ed glosa">${title(t, 44)}<p class="lead">${rich(lead)}</p><dl>${items.map(([a, b]) => `<div><dt>${e(a)}</dt><dd>${rich(b)}</dd></div>`).join('')}</dl>${refs(sources)}</section>` });

/** Créditos: quién la hizo, cuándo se revisó, qué no es, y todas las fuentes con enlace. */
function credits(a: Analysis, photos: Photo[]) {
  return `<section class="page ed cred"><i class="nk"></i>${title('Créditos y fuentes', 34)}<div class="two"><p><b>Quién la hizo.</b> ${e(a.author)}.</p><p><b>Cifras revisadas.</b> ${e(a.checked)}. Cada cifra lleva su fuente en la hoja donde aparece.</p><p><b>Cómo leerla.</b> «Hechos» se puede comprobar en la fuente citada. «Análisis» explica por qué importa. «Opinión» es una postura, y va con la contraria. «Debate» presenta dos lados sin veredicto.</p><p><b>Límites.</b> ${e(a.limits)}</p>${photos.map(p => `<p><b>${e(p.pre ?? 'Foto')}.</b> ${e(p.leyenda)}. ${e(p.autor)}. <a href="${e(p.enlace)}">${e(p.enlace.replace('https://', '').slice(0, 60))}</a>${/unsplash/.test(p.enlace) ? '. Licencia de Unsplash' : ''}</p>`).join('')}${a.sources.map(([t, u]) => `<p><b>${e(t)}.</b> <a class="keep" href="${e(u)}">${e(u.replace(/^https?:\/\//, '').slice(0, 80))}</a></p>`).join('')}<p><b>Letra y color.</b> Jost (OFL). La paleta parte del manual de Marca País Colombia, sin su logotipo. No es una publicación oficial.</p></div>
<h3>Para citarla</h3><p>${e(a.author)} (${e(a.issue.match(/\d{4}/)?.[0] ?? '')}). ${e(a.title)}. ${e(a.name)}, ${e(a.issue)}. CC BY 4.0. Los datos conservan la licencia de cada fuente.</p></section>`;
}

export const ANALYSIS_CSS = `.tag{display:inline-block;align-self:flex-start;font-size:9.5pt;font-weight:800;letter-spacing:.09em;text-transform:uppercase;padding:1.3mm 3.4mm 1.5mm;margin-bottom:5mm;background:var(--ink);color:var(--bg)}.t-analisis{background:var(--b);color:#fff}.t-opinion{background:var(--a);color:#fff}.t-debate{background:var(--c);color:#0b0b2c}.t-editor{background:#fff;color:#0b0b2c;border:.4mm solid currentColor}
.nota,.debate,.glosa{display:flex;flex-direction:column}.nota .lead,.debate .lead,.glosa .lead{font-size:13.5pt;max-width:168mm;margin-top:4mm!important;font-weight:600}.cols{columns:2;column-gap:8mm;font-size:11.4pt;line-height:1.45;margin-top:6mm}.cols p{margin:0 0 2.6mm;break-inside:avoid-column}.cols b{font-weight:800}
.aside{background:var(--ink);color:var(--bg);padding:4mm 5mm 4.6mm;margin-top:3mm;font-size:10.4pt;line-height:1.38}.aside b{display:block;font-size:12pt;margin-bottom:1.2mm}
.refs{margin-top:auto;border-top:.4mm solid currentColor;padding-top:2mm}.refs>b{display:block;font-size:8pt;text-transform:uppercase;letter-spacing:.08em;margin-bottom:.6mm}.refs .src{display:block}
.sides{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:7mm}.sides>div{padding:5mm 5mm 3mm}.sides .yes{background:var(--ink);color:var(--bg)}.sides .no{background:#fff;color:#0b0b2c;border:.5mm solid var(--ink)}.sides h3{margin:0 0 3mm;font-size:15pt;line-height:1.15}.sides ul{margin:0;padding:0 0 0 4.4mm;font-size:10.4pt;line-height:1.38}.sides li{margin:0 0 2.4mm}.debate .close{margin-top:5mm!important;font-size:11pt;font-weight:600}
.glosa dl{margin:7mm 0 0;display:grid;grid-template-columns:1fr 1fr;gap:0 8mm}.glosa dl div{border-top:.5mm solid var(--a);padding:2mm 0 3mm}.glosa dt{font-weight:800;font-size:13pt;line-height:1.15}.glosa dd{margin:.8mm 0 0;font-size:10.2pt;line-height:1.36}`;

/** El documento completo, listo para abrir, guardar o pasar a PDF. */
export function analysisHtml(a: Analysis, photos: Photo[], kit: Kit): { html: string; title: string } {
  const pick = (file: string) => photos.find(p => p.archivo.endsWith(`/${file}.webp`) || p.archivo === `${file}.webp`) ?? photos[0], face = pick(a.photos[0]), used = a.photos.map(pick).filter((p, i, all) => p && all.indexOf(p) === i);
  const body = a.pages({ kit, photos, pick }).map(p => p.html).join('\n');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(a.title)}</title><meta name="author" content="${e(a.author)}"><style>${kitCss(a.tone, kit.font, kit.nacre)}${ANALYSIS_CSS}</style></head><body data-tema="${e(a.id)}"><button class="go" onclick="print()">Imprimir</button>
${cover(a.cover, face, { title: a.title, kicker: a.kicker, issue: a.issue, by: `Por ${a.author}. ${face.pre ?? 'Foto'}: ${face.autor}${/unsplash/.test(face.enlace) ? ', Unsplash' : ''}`, hooks: a.hooks })}
${body}
${credits(a, used)}
${back(a.note, a.author)}${kit.living}</body></html>`;
  return { html, title: a.title };
}
