// SPDX-License-Identifier: AGPL-3.0-or-later
// Cable OLEA: canales y programación. La parrilla no se guarda en ningún lado: sale del día y del canal,
// así que todo el mundo ve lo mismo a la misma hora. Los videos se comprueban con scripts/check_cable.mjs.
import list from './channels.json' with { type: 'json' };
import proof from './verified.json' with { type: 'json' };

export type Cat = 'vivo' | 'ciencia' | 'creadores' | 'barcos' | 'musica' | 'olea';
export const CATS: [Cat, string][] = [['vivo', 'En vivo'], ['ciencia', 'Ciencia'], ['creadores', 'Creadores'], ['barcos', 'Barcos'], ['musica', 'Música'], ['olea', 'OLEA']];
/** Un programa es un video, una lista, una cámara nuestra, la página de un operador o algo hecho aquí. */
export interface Show { t: string; min: number; yt?: string; list?: string; cam?: string; frame?: string; key?: string; own?: 'clima' | 'mapa' | 'arte' | 'radio' | 'noticias' | 'reels' | 'pintura' | 'redes'; arg?: string }
export interface Channel { n: number; id: string; name: string; cats: Cat[]; line: string; who?: string; url?: string; base: { name: string; tz: string }; shows: Show[] }
export interface Airing { show: Show; from: number; to: number }
export interface Proof { title: string; by: string; url: string; checked: string }

const PROOF = proof.items as Record<string, Proof>;
export const proofOf = (s: Show): Proof | undefined => PROOF[s.yt ?? s.list ?? ''];
export const proofOfId = (id: string): Proof | undefined => PROOF[id];
/** Un video sin comprobar no sale al aire. */
export const CHANNELS: Channel[] = (list as Channel[]).map(c => ({ ...c, shows: c.shows.filter(s => !(s.yt || s.list) || proofOf(s)) })).filter(c => c.shows.length).sort((a, b) => a.n - b.n);
export const VERIFIED = Object.values(PROOF).map(p => p.checked).sort()[0];

export const HALF = 30 * 60_000, DAY = 86_400_000;
const BOGOTA = 5 * 3_600_000; // Bogotá va cinco horas detrás de UTC todo el año
/** Número de día en Bogotá, y el instante en que empieza. */
export const dayOf = (t: number) => Math.floor((t - BOGOTA) / DAY);
export const dayStart = (d: number) => d * DAY + BOGOTA;

const dice = (seed: number) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const cache = new Map<string, Airing[]>();
/** Todo lo que pasa un canal en un día de Bogotá, de medianoche a medianoche. */
export function programme(c: Channel, day: number): Airing[] {
  const key = `${c.id}:${day}`, saved = cache.get(key); if (saved) return saved;
  const rnd = dice(day * 131 + c.n * 7919), out: Airing[] = [], end = dayStart(day + 1); let at = dayStart(day), last: Show | undefined;
  while (at < end) {
    const deck = [...c.shows]; for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    if (deck.length > 1 && deck[0] === last) deck.push(deck.shift()!);
    for (const show of deck) { if (at >= end) break; const to = Math.min(end, at + show.min * 60_000); if (show === last) out.at(-1)!.to = to; else out.push({ show, from: at, to }); at = to; last = show; }
  }
  if (cache.size > 400) cache.clear(); cache.set(key, out); return out;
}
export const airings = (c: Channel, from: number, to: number) => { const out: Airing[] = []; for (let d = dayOf(from); d <= dayOf(to - 1); d++) out.push(...programme(c, d).filter(a => a.to > from && a.from < to)); return out; };
export const nowOn = (c: Channel, t: number) => { const p = programme(c, dayOf(t)); return p.find(a => t >= a.from && t < a.to)!; };
export const nextOn = (c: Channel, t: number) => nowOn(c, nowOn(c, t).to);

const clocks = new Map<string, Intl.DateTimeFormat>();
export const hour = (t: number, tz = 'America/Bogota') => { let f = clocks.get(tz); if (!f) clocks.set(tz, f = new Intl.DateTimeFormat('es-CO', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })); return f.format(t); };

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function find(q: string, cat: Cat | '' | 'fav', fav: number[]) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  return CHANNELS.filter(c => (!cat || (cat === 'fav' ? fav.includes(c.n) : c.cats.includes(cat))) && words.every(w => plain([c.n, c.name, c.line, c.who ?? '', c.base.name, ...c.shows.flatMap(s => [s.t, proofOf(s)?.title ?? '', proofOf(s)?.by ?? ''])].join(' ')).includes(w)));
}

/** Cuentas públicas de creadores e instituciones, comprobadas con el buscador el 28 dic 2026. Solo el enlace. */
export interface Account { name: string; what: string; links: [string, string][] }
const ig = (u: string): [string, string] => ['Instagram', `https://www.instagram.com/${u}/`], tt = (u: string): [string, string] => ['TikTok', `https://www.tiktok.com/@${u}`], x = (u: string): [string, string] => ['X', `https://x.com/${u}`], yt = (u: string): [string, string] => ['YouTube', `https://www.youtube.com/@${u}`];
export const ACCOUNTS: Record<string, Account[]> = {
  creadores: [
    { name: 'Matty Jordan', what: 'Vida en Scott Base', links: [ig('mattykjordan'), tt('mattykjordan'), x('Mattykjordan'), yt('Mattykjordan')] },
    { name: 'Joe Spins the Globe', what: 'El Polo Sur por dentro', links: [ig('joespinstheglobe'), tt('joespinstheglobe'), yt('JoeSpinstheGlobe')] },
    { name: 'Peter Neff', what: 'Testigos de hielo. El del sonido que no parece hielo', links: [ig('icy_pete'), tt('icy_pete')] },
    { name: 'Simply Antarctica', what: 'Fotografía desde el continente', links: [ig('simplyantarctica'), tt('simplyantarctica')] },
    { name: 'Michael Meredith', what: 'Océano y hielo, por un oceanógrafo', links: [ig('oceans.and.ice')] },
    { name: 'Martin Berg', what: 'Biología marina en los dos polos', links: [ig('berg.at.sea')] },
    { name: 'The Antarctic Report', what: 'Noticias del sur, a diario', links: [ig('theantarcticreport')] },
    { name: 'Blockbuster Antarctica', what: 'Los VHS que quedaron en McMurdo. En serio', links: [ig('blockbusterantarctica')] },
  ],
  programas: [
    { name: 'British Antarctic Survey', what: 'Reino Unido', links: [ig('BritishAntarcticSurvey'), x('BAS_News'), yt('BritishAntarcticSurvey')] },
    { name: 'INACH', what: 'Chile', links: [ig('inach_gob'), x('inach_gob'), yt('comunicacionesinach')] },
    { name: 'U.S. Antarctic Program', what: 'Estados Unidos', links: [ig('usantarcticprogram'), yt('NSFScience')] },
    { name: 'Australian Antarctic Program', what: 'Australia', links: [x('AusAntarctic'), yt('AusAntarctic')] },
    { name: 'Antarctica New Zealand', what: 'Nueva Zelanda', links: [x('AntarcticaNZ'), yt('AntarcticaNewZealand')] },
    { name: 'Schmidt Ocean Institute', what: 'Fondo del mar', links: [ig('schmidtocean'), yt('SchmidtOcean')] },
    { name: 'Women in Polar Science', what: 'Mujeres en ciencia polar', links: [ig('polarwomen')] },
    { name: 'IAATO', what: 'Operadores de turismo antártico', links: [ig('iaato_org')] },
    { name: 'ASOC', what: 'Conservación del océano Austral', links: [ig('antarcticsouthernocean')] },
  ],
};
