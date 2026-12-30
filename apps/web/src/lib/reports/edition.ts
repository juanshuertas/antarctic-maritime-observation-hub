// SPDX-License-Identifier: AGPL-3.0-or-later
// Arma la revista de un tema. La semana y una semilla deciden portada, titular, cifras, fotos y plantillas; con los
// mismos dos números sale siempre la misma revista. Aquí no hay red: los datos y las fotos llegan ya leídos.
import { back, bars, cover, date, dice, e, kitCss, lowSubject, mix, n, one, setEditionLocale, src, title, type CoverKind, type Photo, type Plate } from './edition-kit';
import { MORE } from './edition-jokes';
import { TOPICS12, type Topic } from './edition-topics';

export { TOPICS12, setEditionLocale, type Topic, type Photo };
export const topicById = (id: string) => TOPICS12.find(t => t.id === id);
/** Las visiones de antes, y a qué tema de ahora corresponden. */
export const ALIAS: Record<string, string> = { divulgacion: 'pinguinos', clima: 'clima', turismo: 'barcos', pesca: 'kril', oceanopolitica: 'tratado', conservacion: 'ballenas', geofisica: 'fondo', operacion: 'barcos', colombia: 'colombia' };
const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** El tema que se nombra primero en la idea. Un mar con nombre propio es un lugar, no el tema «corrientes». */
export function topicOf(idea: string): Topic | undefined {
  const s = plain(idea).replace(/\bmar(es)? (de |del )?(ross|weddell|bellingshausen|amundsen|scotia)|datos de|en el hielo/g, m => ' '.repeat(m.length));
  if (/colombia/.test(s)) return topicById('colombia');
  return TOPICS12.map(t => ({ t, at: s.search(t.words) })).filter(q => q.at >= 0).sort((a, b) => a.at - b.at)[0]?.t;
}
/** Semana ISO en UTC: 2026-W52. */
export function weekOf(d: Date) { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return `${t.getUTCFullYear()}-W${String(Math.ceil(((+t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0')}`; }
export interface Face { title: string; kind: CoverKind; photo: Photo; photos: Photo[] }
/** Lo que se ve en el quiosco: sale igual en la portada de la revista. */
export function faceOf(t: Topic, week: string, seed: number, photos: Photo[]): Face {
  const r = dice(`${t.id}|${week}|${seed}|cara`), own = photos.filter(p => p.tema === t.id), can = t.id === 'fondo' ? own.slice(0, 1) : own, kind = one(r, t.covers), fit = ['suelo', 'marco', 'franja'].includes(kind) ? can.filter(p => !lowSubject(p)) : can, photo = one(r, fit.length ? fit : can);
  return { title: one(r, t.titles), kind, photo, photos: own };
}
export interface Zone { name: string; rows: [string, number][]; image?: string; imageNote?: string; note: string }
export interface Sign { author: string; orcid?: string; licence: string; text?: string; title?: string; qr?: string; url?: string; key?: string; checksum?: string; sources?: [string, string][]; limits?: string }
export interface Kit { font: string; nacre: string; outline: string; relief: string; living: string }
/** Hoja de créditos. Es la única que se repite entre temas. */
export function credits(t: { name: string }, photos: Photo[], s: Sign, week: string, seed: number, when: string) {
  const mark = (q: string) => q.replace(/\.$/, '');
  return `<section class="page ed cred"><i class="nk"></i>${title('Créditos', 34)}<div class="two"><p><b>Quién la hizo.</b> ${e(s.author)}${s.orcid ? `. ORCID ${e(s.orcid)}` : ''}. ${/O\.L\.E\.A/.test(s.author) ? '' : 'Observatorio O.L.E.A., '}${e(when)}.</p><p><b>Cómo se arma.</b> OLEA elige entre los datos del tema según la semana y la semilla. Esta es ${e(week)}, semilla ${seed}. No se inventa ninguna cifra; las entrevistas son humor.</p><p><b>Límites.</b> ${e(s.limits ?? 'No apto para navegación ni para decisiones de seguridad. Que un lugar no tenga registros no significa que allí no haya nada.')}</p>${photos.map(p => `<p><b>${e(p.pre ?? 'Foto')}.</b> ${e(p.leyenda)}. ${e(p.autor)}. <a href="${e(p.enlace)}">${e(p.enlace.replace('https://', '').slice(0, 60))}</a>${/unsplash/.test(p.enlace) ? '. Licencia de Unsplash' : ''}</p>`).join('')}${(s.sources ?? []).slice(0, 14).map(([a, b]) => `<p><b>${e(a)}.</b> <span class="keep">${e(b)}</span></p>`).join('')}<p><b>Letra y color.</b> Jost (OFL). La paleta parte del manual de Marca País Colombia, sin su logotipo. No es una publicación oficial.</p></div>
<h3>Para citarla</h3><p>${e(mark(s.author))} (${week.slice(0, 4)}). ${e(s.title ?? t.name)}. ${/O\.L\.E\.A/.test(s.author) ? 'N' : 'Observatorio O.L.E.A., n'}úmero ${e(week)}. ${e(s.licence)}. Los datos conservan la licencia de cada fuente.</p>${s.qr ? `<div class="qr"><a href="${e(s.url)}"><img src="${s.qr}" alt="Código para verificar"></a><div><b>Verifica esta revista</b><p>El código lleva la huella y la firma de los datos de la zona.</p><code>${e(s.checksum)}</code></div></div>` : ''}</section>`;
}
const zonePage = (t: Topic, z: Zone) => { const rows = z.rows.filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 7); const h = 222 - Math.max(1, rows.length) * 12; return `<section class="page ed zona">${z.image ? `<img class="sky" style="height:${h + 1}mm" src="${z.image}" alt="${e(z.name)}">` : ''}<div class="z" style="top:${h}mm">${title(t.zone[0], 40)}<p><b>${e(z.name)}.</b> ${e(t.zone[1])}</p>${rows.length ? bars(rows.map(([a, b]) => [a, b])) : `<p>${e(z.note)}</p>`}${z.imageNote ? src(z.imageNote) : ''}</div></section>`; };

/** Todas las parejas de plantillas, en un orden en que dos números seguidos repiten lo menos posible. */
function pairs(m: number) { const left: [number, number][] = []; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) left.push([i, j]); const out = [left.shift()!]; while (left.length) { const last = out[out.length - 1]; left.sort((p, q) => p.filter(v => last.includes(v)).length - q.filter(v => last.includes(v)).length); out.push(left.shift()!); } return out; }
export interface Made { html: string; title: string; kinds: string[] }
export function editionHtml(t: Topic, data: unknown, o: { week: string; seed: number; day: string; photos: Photo[]; kit: Kit; sign: Sign; zone?: Zone; /** hojas que dependen del momento: no cuentan para «misma semana, misma revista» */ live?: string; css?: string }): Made {
  o = { ...o, sign: { ...o.sign, author: o.sign.author.replace(/(O\.L\.E\.A)\.$|\.$/, '$1') } };
  const f = faceOf(t, o.week, o.seed, o.photos), r = dice(`${t.id}|${o.week}|${o.seed}|cuerpo`), k = o.kit, made = t.build(data, { r, photos: f.photos, outline: k.outline, day: o.day }), head = o.sign.title?.trim() || f.title, when = date(o.day), month = new Date(`${o.day}T12:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  // Siempre una foto con cifra. Las otras salen por turnos: el número siguiente trae las que no salieron en este.
  const photo = made.pool.filter(p => p.kind === 'giga'), other = mix(dice(t.id), made.pool.filter(p => p.kind !== 'giga')), turn = Number(o.week.slice(0, 4)) * 53 + Number(o.week.slice(-2)) + o.seed, [x, y] = pairs(other.length)[turn % (other.length * (other.length - 1) / 2)], free: Plate[] = [photo[0], other[x], other[y]];
  if (r() > .4) free.push(photo[1]);
  const [map, talk, wall] = made.must, open = one(r, [free[0], map]), rest = mix(r, [...free, map].filter(p => p !== open)), cut = Math.ceil(rest.length / 2), body = [open, ...rest.slice(0, cut), talk, ...rest.slice(cut), wall];
  for (let i = 1; i < body.length - 1; i++) if (body[i].kind === 'giga' && body[i - 1].kind === 'giga') [body[i], body[i + 1]] = [body[i + 1], body[i]];
  const hooks = mix(r, made.hooks).slice(0, 2), html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(head)}</title><meta name="author" content="${e(o.sign.author)}"><style>${kitCss(t.tone, k.font, k.nacre)}${o.css ?? ''}</style></head><body data-tema="${t.id}"><button class="go" onclick="print()">Imprimir</button>
${k.relief ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><image id="relieve" href="${k.relief}" x="-4.524" y="-4.524" width="9.048" height="9.048"/></defs></svg>` : ''}
${cover(f.kind, f.photo, { title: head, kicker: t.kicker, issue: `N.º ${Number(o.week.slice(-2))}, ${month}`, by: `Por ${o.sign.author}. ${f.photo.pre ?? 'Foto'}: ${f.photo.autor}${/unsplash/.test(f.photo.enlace) ? ', Unsplash' : ''}`, hooks, big: made.big })}
${o.sign.text?.trim() ? `<section class="page ed mine">${title(head, 50)}<div class="txt">${o.sign.text.split(/\n+/).filter(Boolean).map(q => `<p>${e(q)}</p>`).join('')}</div></section>` : ''}
${body.map(p => p.html).join('\n')}
${o.live ?? ''}
${o.zone ? zonePage(t, o.zone) : ''}
${credits(t, f.photos, { ...o.sign, title: head }, o.week, o.seed, when)}
${back(one(r, [t.end, ...MORE[t.id].ends]), o.sign.author)}${k.living}</body></html>`;
  return { html, title: head, kinds: body.map(p => p.kind.split(' ')[0]) };
}
export { n };
