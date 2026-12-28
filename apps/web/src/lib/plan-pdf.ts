// SPDX-License-Identifier: AGPL-3.0-or-later
// El plan de acción en A4: una portada con el acuerdo y una ficha por acción para llenar a mano.
import { pdf, sheet, type Sheet } from './pdf';
import { A4, H, W, inkOn, logo, nacre, page, para, ready, xml } from './paper';
import { ACTIONS, GUIDE, HARD, TARGETS, goalOf, type Action, type Plan } from './actions';

const NAVY = '#000078', SOFT = '#4b4b98', day = (d: string) => d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const foot = (n: number, all: number) => `<text x="48" y="${H - 34}" font-size="11.5" fill="${SOFT}">Los colores identifican cada ODS. La meta la eligió OLEA; la ONU no ha revisado esta hoja.</text><text x="${W - 48}" y="${H - 34}" font-size="11.5" text-anchor="end" fill="${SOFT}">${n} de ${all}</text>`;
function card(a: Action, lead: string, y: number, extra = 0): { svg: string; y: number } {
  const g = goalOf(a.sdg), ink = inkOn(g.color), x = 212, w = W - 48 - x; let s = '', q = y + 6;
  const put = (t: string, style: Parameters<typeof para>[4], gap = 0, at = x, wide = w) => { const p = para(t, at, q, wide, style); s += p.svg; q = p.y + gap; };
  put(a.title, { size: 29, weight: 800, lead: 1.02, tight: -.6 }, 5); put(`${a.mins}. ${HARD[a.hard]}. ${a.who === 'grupo' ? 'En grupo' : a.who === 'solo' ? 'Una persona' : 'Solo o en grupo'}.`, { size: 13.5, fill: SOFT }, 11);
  for (const step of a.steps) { s += `<rect x="${x}" y="${q}" width="15" height="15" rx="4" fill="none" stroke="${NAVY}" stroke-width="1.6"/>`; put(step, { size: 15 }, 7, x + 26, w - 26); }
  if (a.care) put(`Ojo: ${a.care}`, { size: 13.5, weight: 600, fill: '#a30f36' }, 8);
  q += 3; put('¿Sirvió?', { size: 15, weight: 700 }, 1); put(a.proof, { size: 15 }, 14);
  const col = w / 2; s += `<text x="${x}" y="${q + 12}" font-size="13" fill="${SOFT}">Quién</text><text x="${x + 46}" y="${q + 12}" font-size="15" font-weight="600" fill="${NAVY}">${xml(lead.slice(0, 26))}</text><path d="M${x + 44} ${q + 18}H${x + col - 14}M${x + col + 56} ${q + 18}H${x + w}M${x + 78} ${q + 48}H${x + w}" stroke="#b9c0e2" stroke-width="1.3"/><text x="${x + col}" y="${q + 12}" font-size="13" fill="${SOFT}">Cuándo</text><text x="${x}" y="${q + 42}" font-size="13" fill="${SOFT}">Qué salió</text>`; q += 62; for (let i = 0; i < extra; i++) { s += `<path d="M${x} ${q + 16}H${x + w}" stroke="#b9c0e2" stroke-width="1.3"/>`; q += 30; }
  const high = q - y, tag = para(TARGETS[a.target], 62, y + 100, 118, { size: 13, weight: 600, fill: ink, lead: 1.18 });
  return { svg: `<rect x="48" y="${y}" width="144" height="${high.toFixed(1)}" rx="22" fill="${g.color}"/><text x="62" y="${y + 60}" font-size="58" font-weight="800" letter-spacing="-2.5" fill="${ink}">${a.sdg}</text><text x="62" y="${y + 86}" font-size="14" font-weight="600" fill="${ink}">Meta ${a.target}</text>${tag.svg}<g transform="translate(120 ${(y + high - 48).toFixed(1)}) scale(1.35)"><path d="${a.art}" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>${s}`, y: q };
}
export async function planPdf(plan: Plan, picked: string[]): Promise<Blob> {
  await ready(); const list = picked.map(id => ACTIONS.find(a => a.id === id)!).filter(Boolean), leaves: string[] = [], groups: Action[][] = [[]]; let y = 48; const end = H - 62, tall = (a: Action) => card(a, '', 0).y;
  for (const a of list) { const h = tall(a); if (y + h > end && y > 48) { groups.push([]); y = 48; } groups[groups.length - 1].push(a); y += h + 30; }
  // El espacio que sobra se vuelve renglones para escribir lo que pasó.
  for (const g of groups.filter(q => q.length)) { const free = end - 48 - g.reduce((n, a) => n + tall(a) + 30, -30), extra = Math.min(9, Math.max(0, Math.floor(free / g.length / 30))); let at = 48, body = ''; for (const a of g) { const c = card(a, plan.lead[a.id] ?? '', at, extra); body += c.svg; at = c.y + 30; } leaves.push(body); }
  const all = leaves.length + 1, title = plan.name.trim() || 'Nuestro plan'; let s = nacre('marea', 7, 0, 0, W, 330, 'top') + logo(62, 46, 28, '#ffffff'), q = 372;
  const size = title.length > 34 ? 44 : title.length > 18 ? 58 : 78, head = para(title, 48, q, W - 96, { size, weight: 800, lead: .98, tight: -size * .03, max: 2 }); s += head.svg; q = head.y + 12;
  const sub = para([plan.place.trim(), plan.from && `Empieza el ${day(plan.from)}`, `${list.length} ${list.length === 1 ? 'acción' : 'acciones'} por el mar y la Antártida`].filter(Boolean).join('. ') + '.', 48, q, W - 96, { size: 18, fill: SOFT, max: 2 }); s += sub.svg; q = sub.y + 22;
  const each = (W - 96) / Math.max(1, list.length); s += `<clipPath id="bar"><rect x="48" y="${q}" width="${W - 96}" height="64" rx="18"/></clipPath><g clip-path="url(#bar)">${list.map((a, i) => { const g = goalOf(a.sdg); return `<rect x="${48 + i * each}" y="${q}" width="${each + 1}" height="64" fill="${g.color}"/><text x="${48 + i * each + Math.min(18, each * .2)}" y="${q + 43}" font-size="${Math.min(32, each * .52).toFixed(1)}" font-weight="800" fill="${inkOn(g.color)}">${a.sdg}</text>`; }).join('')}</g>`; q += 92;
  for (const [k, v] of [['Qué problema vemos', plan.problem], ['A quién le toca', plan.people], ['Quién podría quedar por fuera', plan.left], ['Qué número va a cambiar', plan.goal]] as const) { s += para(k, 48, q, 210, { size: 17, weight: 700, lead: 1.1 }).svg; if (v.trim()) { const p = para(v.trim(), 272, q, W - 320, { size: 17, max: 4 }); s += p.svg; q = Math.max(p.y, q + 34) + 16; } else { s += `<path d="M272 ${q + 18}H${W - 48}M272 ${q + 46}H${W - 48}" stroke="#b9c0e2" stroke-width="1.3"/>`; q += 74; } }
  s += para(`Las cuatro preguntas vienen de una guía del PNUD para jóvenes (${GUIDE.name}, ${GUIDE.year}), contadas a nuestra manera.`, 48, H - 72, W - 96, { size: 11.5, fill: SOFT }).svg;
  const out: Sheet[] = []; for (const [i, b] of [s, ...leaves].entries()) out.push(await sheet(page(b + foot(i + 1, all)), A4, 200));
  return pdf(out, `${title} · Plan de acción OLEA`);
}
