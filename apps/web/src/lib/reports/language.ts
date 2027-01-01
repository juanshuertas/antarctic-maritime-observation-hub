// SPDX-License-Identifier: AGPL-3.0-or-later
// El reporte se compone en español y aquí se pasa a otro idioma, en el equipo de quien lo pide.
// Primero, los títulos fijos ya traducidos a mano; lo demás, el traductor del navegador (Chrome) o
// los modelos abiertos opus-mt (CC BY 4.0, Universidad de Helsinki). Ningún texto sale del equipo.
export type Lang = 'es' | 'en' | 'pt' | 'fr' | 'de' | 'it' | 'zh' | 'ja';
export const LANGS: Record<Lang, { name: string; locale: string; words: RegExp }> = {
  es: { name: 'Español', locale: 'es-CO', words: /\ben (español|castellano)\b/i }, en: { name: 'English', locale: 'en-US', words: /\b(en ingl[eé]s|in english)\b/i }, pt: { name: 'Português', locale: 'pt-BR', words: /\b(en portugu[eé]s|em portugu[eê]s)\b/i }, fr: { name: 'Français', locale: 'fr-FR', words: /\b(en franc[eé]s|en fran[cç]ais)\b/i },
  de: { name: 'Deutsch', locale: 'de-DE', words: /\b(en alem[aá]n|auf deutsch)\b/i }, it: { name: 'Italiano', locale: 'it-IT', words: /\b(en italiano|in italiano)\b/i }, zh: { name: '中文', locale: 'zh-CN', words: /\ben chino\b/i }, ja: { name: '日本語', locale: 'ja-JP', words: /\ben japon[eé]s\b/i } };
export const langIn = (text: string) => (Object.keys(LANGS) as Lang[]).find(l => LANGS[l].words.test(text));
export const withoutLang = (text: string) => Object.values(LANGS).reduce((s, l) => s.replace(l.words, ''), text).replace(/\s{2,}/g, ' ').trim();

/** Español | inglés | portugués | francés. */
const FIXED = `En esta edición|In this issue|Nesta edição|Dans ce numéro
Desde el espacio|From space|Do espaço|Depuis l’espace
Así se ve hoy|This is it today|É assim hoje|Aujourd’hui
Hace un año|One year ago|Há um ano|Il y a un an
Así se mueve el agua|How the water moves|Assim se move a água|Ainsi bouge l’eau
El mismo cielo, en calor|The same sky, in heat|O mesmo céu, em calor|Le même ciel, en chaleur
El océano|The ocean|O oceano|L’océan
Infrarrojo|Infrared|Infravermelho|Infrarouge
Toma un lápiz|Grab a pencil|Pegue um lápis|Prenez un crayon
Escribe el primer número que se te ocurra. No vale buscar.|Write the first number that comes to mind. No searching.|Escreva o primeiro número que vier à cabeça. Não vale pesquisar.|Écrivez le premier nombre qui vous vient. Interdit de chercher.
Pasa la página.|Turn the page.|Vire a página.|Tournez la page.
Antes de empezar|Before we start|Antes de começar|Avant de commencer
Las respuestas|The answers|As respostas|Les réponses
¿Qué tan cerca estuviste?|How close were you?|Chegou perto?|Vous étiez loin ?
Si fallaste las tres, bienvenido. A casi todos nos pasa.|If you missed all three, welcome. Most of us do.|Se errou as três, bem-vindo. Acontece com quase todos.|Trois erreurs ? Bienvenue. Presque tout le monde y passe.
Tendencia|Trend|Tendência|Tendance
Hacia dónde va|Where it is heading|Para onde vai|Vers où ça va
Te toca a ti|Your turn|Agora é com você|À vous de jouer
Detrás de estas páginas|Behind these pages|Por trás destas páginas|Derrière ces pages
Cómo lo sabemos|How we know|Como sabemos|Comment nous le savons
El método|The method|O método|La méthode
Los límites|The limits|Os limites|Les limites
Fuentes|Sources|Fontes|Sources
Autoría|Authorship|Autoria|Auteur
Verifica este reporte|Verify this report|Verifique este relatório|Vérifiez ce rapport
Verifica este documento|Verify this document|Verifique este documento|Vérifiez ce document
Cómo citarlo|How to cite it|Como citar|Comment le citer
Observatorio polar · Colombia|Polar observatory · Colombia|Observatório polar · Colômbia|Observatoire polaire · Colombie
Sumario|Contents|Sumário|Sommaire
Descubre|Discover|Descubra|Découvrez
En cifras|In figures|Em números|En chiffres
Para comparar|To compare|Para comparar|Pour comparer
Lado a lado|Side by side|Lado a lado|Côte à côte
El mapa|The map|O mapa|La carte
Auditoría|Audit|Auditoria|Audit
Datos|Data|Dados|Données
Semanal|Weekly|Semanal|Hebdomadaire
Ciencia|Science|Ciência|Science
Capa por capa|Layer by layer|Camada por camada|Couche par couche
Las huellas|The fingerprints|As impressões digitais|Les empreintes
Fuentes externas|External sources|Fontes externas|Sources externes
Quién publica los datos|Who publishes the data|Quem publica os dados|Qui publie les données
Registros|Records|Registros|Relevés
Capa|Layer|Camada|Couche
Tipo|Type|Tipo|Type
Fecha|Date|Data|Date
En la zona|In the area|Na área|Dans la zone
Fuente|Source|Fonte|Source
Estado|Status|Estado|État
sin fecha|no date|sem data|sans date
Cámaras en 4D|Cameras in 4D|Câmeras em 4D|Caméras en 4D
El lugar, desde tres lados|The place, from three sides|O lugar, de três lados|Le lieu, sous trois angles
Península Antártica y Livingston|Antarctic Peninsula and Livingston|Península Antártica e Livingston|Péninsule antarctique et Livingston
Mar de Ross|Ross Sea|Mar de Ross|Mer de Ross
Mar de Weddell|Weddell Sea|Mar de Weddell|Mer de Weddell
¿Quién vive en el hielo?|Who lives on the ice?|Quem vive no gelo?|Qui vit sur la glace ?
Lo más pequeño sostiene todo|The smallest holds up everything|O menor sustenta tudo|Le plus petit porte tout
Las que vienen de lejos|The ones from far away|As que vêm de longe|Celles qui viennent de loin`;
const fixed = (l: Lang) => { const at = ['es', 'en', 'pt', 'fr'].indexOf(l); return new Map(at < 1 ? [] : FIXED.split('\n').map(r => { const q = r.split('|'); return [q[0], q[at]] as [string, string]; })); };

type Engine = (texts: string[], step: (done: number, all: number) => void) => Promise<string[]>;
interface Native { create: (o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: EventTarget) => void }) => Promise<{ translate: (s: string) => Promise<string>; destroy: () => void }>; availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string> }
async function engine(to: Lang, say: (s: string) => void): Promise<{ run: Engine; name: string }> {
  const native = (globalThis as unknown as { Translator?: Native }).Translator, pair = { sourceLanguage: 'es', targetLanguage: to };
  // Algunos navegadores anuncian el traductor pero nunca responden: si pasa el plazo sin avance, se usan los modelos abiertos.
  let beat = Date.now(); const patient = <T,>(p: Promise<T>, ms: number) => new Promise<T>((ok, no) => { beat = Date.now(); const id = setInterval(() => { if (Date.now() - beat > ms) { clearInterval(id); no(new Error('sin respuesta')); } }, 500); p.then(v => { clearInterval(id); ok(v); }, x => { clearInterval(id); no(x); }); });
  if (native) try {
    if (await patient(native.availability(pair), 6000) !== 'unavailable') { const t = await patient(native.create({ ...pair, monitor: m => m.addEventListener('downloadprogress', e => { beat = Date.now(); say(`${Math.round((e as ProgressEvent).loaded * 100)} %`); }) }), 20_000); return { name: 'el traductor de Chrome', run: async (a, step) => { const out: string[] = []; for (const [i, s] of a.entries()) { out.push(await t.translate(s)); step(i, a.length); } t.destroy(); return out; } }; }
  } catch { /* sigue con los modelos abiertos */ }
  const { pipeline, env } = await import('@huggingface/transformers'); env.allowLocalModels = false; if (env.backends.onnx.wasm) env.backends.onnx.wasm.proxy = true;
  const load = async (id: string) => { const p = await pipeline('translation', `Xenova/opus-mt-${id}`, { dtype: 'q8', progress_callback: (q: { status: string; progress?: number }) => { if (q.status === 'progress' && q.progress) say(`${Math.round(q.progress)} %`); } }); return async (a: string[], pre = '') => { const out = await p(a.map(s => pre + s), { max_new_tokens: Math.min(220, 16 + Math.ceil(Math.max(...a.map(s => s.length)) * .6)) } as never) as unknown as { translation_text: string }[]; return out.map(o => o.translation_text); }; };
  const steps = ['en', 'fr', 'de', 'it'].includes(to) ? [[`es-${to}`, '']] : [['es-en', ''], to === 'pt' ? ['en-ROMANCE', '>>pt_br<< '] : to === 'zh' ? ['en-zh', ''] : ['en-jap', '']], runs = await Promise.all(steps.map(async ([id, pre]) => ({ go: await load(id), pre })));
  return { name: 'los modelos abiertos opus-mt', run: async (a, step) => { let now = a; const all = a.length * runs.length; // de a una: en tanda, las frases cortas salen con relleno al final
    let done = 0; for (const r of runs) { const out: string[] = []; for (let i = 0; i < now.length; i++) { out.push(...await r.go(now.slice(i, i + 1), r.pre)); step(done++, all); } now = out; } return now; } };
}

/** El modelo abierto a veces cambia un año por otro. Se comparan las cifras de ida y de vuelta: si no son las mismas, la frase queda en español. */
const figures = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map(v => v.replace(/\D/g, '')).sort().join(' ');
const YEAR = /\b20(?:1[7-9]|2\d)\b/;
/** Los años recientes le cuestan más: se prestan otros que sí conoce y luego se devuelven. */
const swapYears = (s: string) => { const real = [...new Set(s.match(new RegExp(YEAR, 'g')))], loan = [2012, 2014, 2008, 2006, 2005, 2003, 2002, 2001].map(String).filter(y => !s.includes(y)), n = Math.min(real.length, loan.length); return { text: real.slice(0, n).reduce((v, y, i) => v.replaceAll(y, loan[i]), s), back: (v: string) => real.slice(0, n).reduce((q, y, i) => q.replaceAll(loan[i], y), v) }; };
const tidy = (from: string, v: string) => { const s = v.trim().replace(/([.?!…])[.?!…]+$/, '$1'); return /[.。]$/.test(s) && !/[.:]$/.test(from) ? s.slice(0, -1) : s; };

/** Traduce los textos de la página sin tocar números sueltos, nombres propios ni huellas. */
export async function translateHtml(html: string, to: Lang, known: Map<string, string>, say: (s: string) => void): Promise<string> {
  if (to === 'es') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html'), walk = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT), nodes: Text[] = []; let title = doc.title;
  for (let q = walk.nextNode() as Text | null; q; q = walk.nextNode() as Text | null) if (!q.parentElement?.closest('style,script,code,title,.keep,small.src,button,.cover h1,td:last-child') && /\p{L}{2,}/u.test(q.data) && !/^\s*(https?:|doi|OLEA ·)/.test(q.data)) nodes.push(q);
  const hand = fixed(to), dictionary = new Map([...known, ...hand]), need = [...new Set([...nodes.map(q => q.data.replace(/\s+/g, ' ').trim()), title])].filter(s => !dictionary.has(s) && !/^[A-Z0-9 .,/-]{2,}$/.test(s)), long = need.flatMap(s => s.length > 260 ? s.split(/(?<=[.;·])\s+/) : [s]), unique = [...new Set(long)].filter(s => /\p{L}{2,}/u.test(s)); // si cambia una cifra, no sirve
  let by = '';
  if (unique.length) { const { run, name } = await engine(to, say); by = name; const late = unique.filter(s => YEAR.test(s)), swaps = late.map(swapYears), out = await run([...unique, ...swaps.map(q => q.text)], (a, b) => say(`${Math.round(a / b * 100)} %`)), m = new Map<string, string>(); for (const [i, s] of unique.entries()) { const k = late.indexOf(s), tries = [out[i], k < 0 ? '' : swaps[k].back(out[unique.length + k] ?? '')].map(v => tidy(s, v ?? '')); m.set(s, tries.find(v => v && figures(v) === figures(s)) ?? s); } for (const s of need) dictionary.set(s, m.get(s) ?? s.split(/(?<=[.;·])\s+/).map(p => m.get(p) ?? p).join(' ')); }
  for (const q of nodes) { const s = q.data.replace(/\s+/g, ' ').trim(), a = q.data.match(/^\s*/)![0] && ' ', b = q.data.match(/\s*$/)![0] && ' ', r = dictionary.get(s); if (r) q.data = a + r + b; }
  // El título de portada va en dos franjas: se traduce entero y se vuelve a partir.
  title = dictionary.get(title) ?? title; const bands = [...doc.querySelectorAll('.cover h1 span')]; if (bands.length) { const w = title.split(' '), cut = bands.length > 1 && w.length > 1 ? Math.ceil(w.length / 2) : w.length; bands[0].textContent = w.slice(0, cut).join(' '); if (bands[1]) bands[1].textContent = w.slice(cut).join(' ') || ' '; if (!bands[1]?.textContent?.trim()) bands[1]?.remove(); }
  doc.title = title; doc.documentElement.lang = LANGS[to].locale;
  if (by) { const p = doc.createElement('p'), pages = doc.querySelectorAll('.page:not(.back)'); p.className = 'sat'; p.style.cssText = 'position:absolute;left:17mm;right:17mm;bottom:19mm;margin:0'; p.textContent = ({ en: 'Machine translation from Spanish, made on this device and not reviewed. The Spanish version prevails.', pt: 'Tradução automática do espanhol, feita neste aparelho e sem revisão. Vale a versão em espanhol.', fr: 'Traduction automatique de l’espagnol, faite sur cet appareil et non relue. La version espagnole fait foi.', de: 'Maschinelle Übersetzung aus dem Spanischen, ungeprüft. Maßgeblich ist die spanische Fassung.', it: 'Traduzione automatica dallo spagnolo, non rivista. Fa fede la versione spagnola.', zh: '由西班牙语机器翻译，未经审校。以西班牙语版本为准。', ja: 'スペイン語からの機械翻訳（未校閲）。スペイン語版が正本です。' } as Record<string, string>)[to]; pages[pages.length - 1]?.append(p); }
  return '<!doctype html>' + doc.documentElement.outerHTML;
}
