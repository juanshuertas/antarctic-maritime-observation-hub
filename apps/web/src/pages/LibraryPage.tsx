// SPDX-License-Identifier: AGPL-3.0-or-later
// El quiosco: todas las portadas a la vista. Al tocar una, la revista se arma en el momento, con los datos del tema, y se
// abre aquí mismo. «Sorpréndeme» elige por ti. Los temas del SCAR 2026 van abajo, con la misma línea gráfica.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './plain.css';
import './library.css';
import EditionCover from '../components/EditionCover';
import { ALIAS, TOPICS12, topicById, weekOf } from '../lib/reports/edition';
import { freshWeekly, makeAnalysis, makeEdition, makeWeekly } from '../lib/reports/edition-web';
import AnalysisShelf from '../components/AnalysisShelf';
import { analysisById } from '../lib/reports/analisis';
import { LANGS, translateHtml, type Lang } from '../lib/reports/language';
import { VISIONS, type Vision } from '../lib/reports/magazine';
import { SCAR_PAGE } from '../lib/reports/scar';
import { angleOf, asks, loadTrends, type Trends } from '../lib/reports/trends';
import { htmlPdf, printHtml } from '../lib/page-pdf';
import { download } from '../lib/pdf';
import { earn } from '../lib/achievements';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), first = () => 1 + Math.floor(Math.random() * 9999);
const holder = () => { try { return (JSON.parse(localStorage.getItem('olea:passport-holder:v1') ?? '{}').name as string) || 'Observatorio O.L.E.A.'; } catch { return 'Observatorio O.L.E.A.'; } };
interface Open { id: string; seed: number; week: string; html: string; title: string }

export default function LibraryPage() {
  const [query, setQuery] = useState(''), [trends, setTrends] = useState<Trends | null>(null), [seed, setSeed] = useState(1), [lang, setLang] = useState<Lang>('es'), [open, setOpen] = useState<Open | null>(null), [busy, setBusy] = useState(''), [note, setNote] = useState(''), [weeks, setWeeks] = useState<{ week: string; period: [string, string] }[]>([]), [params, setParams] = useSearchParams();
  const week = useMemo(() => weekOf(new Date()), []), dialog = useRef<HTMLDivElement>(null), from = useRef<HTMLElement | null>(null), turn = useRef(0);
  useEffect(() => { document.title = 'OLEA · Revistas'; void loadTrends().then(setTrends); void freshWeekly().then(setWeeks); }, []);
  const make = useCallback(async (id: string, s: number, l: Lang) => {
    const mine = ++turn.current, weekly = id.startsWith('semana:') ? id.slice(7) : '', fixed = id.startsWith('analisis:') ? id.slice(9) : ''; from.current ??= document.activeElement as HTMLElement; setNote(''); setBusy(weekly ? 'Juntando la semana…' : fixed ? 'Abriendo…' : 'Armando…'); setOpen(q => q ?? { id, seed: s, week, html: '', title: '' });
    try { const m = weekly ? await makeWeekly(weekly, LANGS[l].locale) : fixed ? await makeAnalysis(fixed, LANGS[l].locale) : await makeEdition(id, { week, seed: s, locale: LANGS[l].locale, sign: { author: holder(), licence: 'CC BY 4.0' } }), html = await translateHtml(m.html, l, new Map(), q => mine === turn.current && setBusy(`${LANGS[l].name} ${q}`)); if (mine !== turn.current) return; setOpen({ id, seed: s, week: weekly || week, html, title: m.title }); earn('revista'); }
    catch { if (mine === turn.current) { setNote('No llegaron los datos. Revisa la conexión y prueba otra vez.'); setOpen(q => q?.html ? q : null); } } finally { if (mine === turn.current) setBusy(''); }
  }, [week]);
  const close = useCallback(() => { turn.current++; setOpen(null); setBusy(''); setParams(q => { q.delete('tema'); return q; }, { replace: true }); from.current?.focus?.(); from.current = null; }, [setParams]);
  // Un enlace con ?tema=kril abre esa revista de una vez.
  useEffect(() => { const want = params.get('tema'), fixed = want && analysisById(want), id = fixed ? `analisis:${fixed.id}` : want && (topicById(want) ? want : ALIAS[want]); if (id) void make(id, seed, lang); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = !!open; useEffect(() => { if (!shown) return; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', key); document.body.style.overflow = 'hidden'; dialog.current?.focus(); return () => { removeEventListener('keydown', key); document.body.style.overflow = ''; }; }, [shown, close]);
  const file = (ext: string) => `OLEA_${open!.id.startsWith('semana') ? `semanal_${open!.week}` : open!.id.startsWith('analisis:') ? open!.id.slice(9) : `${open!.id}_${open!.week}_${open!.seed}`}${lang === 'es' ? '' : `_${lang}`}.${ext}`;
  const pdf = async () => { if (!open?.html || busy) return; setBusy('PDF…'); try { download(await htmlPdf(open.html, open.title, (a, b) => setBusy(`Hoja ${Math.min(a + 1, b)} de ${b}`)), file('pdf')); setNote('PDF descargado.'); } catch { setNote('Este navegador no dibuja las hojas. Elige «Guardar como PDF».'); await printHtml(open.html); } finally { setBusy(''); } };
  const save = () => { const u = URL.createObjectURL(new Blob([open!.html], { type: 'text/html' })), a = document.createElement('a'); a.href = u; a.download = file('html'); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  const surprise = () => { const others = TOPICS12.filter(t => t.id !== open?.id), t = others[Math.floor(Math.random() * others.length)]; void make(t.id, first(), lang); };
  const bank = useMemo(() => trends ? asks(trends) : null, [trends]), q = plain(query.trim()), topics = TOPICS12.filter(t => !q || t.words.test(q) || plain(`${t.name} ${t.note} ${t.titles.join(' ')}`).includes(q)), scar = VISIONS.filter(v => v.group && (!q || plain(`${v.name} ${v.title} ${v.note} ${v.parts.map(p => p.title).join(' ')}`).includes(q))), last = weeks[0];
  const card = (v: Vision) => { const a = bank?.[angleOf(v.id).asks[0]]; return <li key={v.id}><Link to={`/observatory?ver=reportes&tema=${v.id}`}><EditionCover id={v.id} week={week} /><h4>{v.name}</h4><p>{a ? a.q : v.note}</p></Link></li>; };
  const frame = useMemo(() => open?.html.replace(/<button class="go"[^>]*>[^<]*<\/button>/, '') ?? '', [open?.html]);
  return <div className="plain library kiosk"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/observatory?ver=reportes">Hacer la mía con mi zona</Link><Link to="/verificar">Verificar</Link></nav>
    <header><h1>El quiosco</h1><p>Doce temas, cada uno con sus datos. Toca una portada y se arma ahora.</p>
      <div className="kiosk-do"><button type="button" className="main" onClick={surprise}>Sorpréndeme</button><button type="button" onClick={() => setSeed(s => s + 1)}>Cambiar portadas</button><label>Idioma<select value={lang} onChange={e => setLang(e.target.value as Lang)}>{(Object.keys(LANGS) as Lang[]).map(l => <option key={l} value={l}>{LANGS[l].name}</option>)}</select></label></div>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Busca: hielo, turismo, ballenas…" aria-label="Buscar un tema" />{note && !open && <p role="status">{note}</p>}</header>
    <ul className="covers racks">{topics.map(t => <li key={t.id}><button type="button" onClick={() => void make(t.id, seed, lang)} aria-label={`Abrir la revista de ${t.name}`}><EditionCover id={t.id} seed={seed} week={week} /><b>{t.name}</b></button></li>)}
      {last && !q && <li><button type="button" onClick={() => void make(`semana:${last.week}`, 1, lang)} aria-label={`Abrir la semana ${Number(last.week.slice(-2))}`}><EditionCover id="semanal" week={last.week} /><b>La semana</b></button></li>}</ul>
    {!q && <><h2>Revistas de análisis</h2><p>Escritas a mano, con fuente en cada cifra. Cada nota dice si es hecho, análisis u opinión.</p><AnalysisShelf open={id => void make(`analisis:${id}`, 1, lang)} busy={!!busy} /></>}
    {!topics.length && !scar.length && <p>Nada con esa palabra. Prueba con otra.</p>}
    {weeks.length > 1 && !q && <><h2>Semanas pasadas</h2><ul className="old-weeks">{weeks.slice(1, 13).map(w => <li key={w.week}><button type="button" onClick={() => void make(`semana:${w.week}`, 1, lang)}>Semana {Number(w.week.slice(-2))}, {w.week.slice(0, 4)}</button></li>)}</ul></>}
    {scar.length > 0 && <><h2>Los temas del SCAR 2026</h2><p>Salen de las sesiones de la conferencia de Oslo (<a href={SCAR_PAGE} target="_blank" rel="noreferrer">programa</a>). OLEA eligió las capas y escribió los textos: no resume los pósteres ni representa al SCAR.</p><ul className="covers">{scar.map(card)}</ul></>}
    <p className="kiosk-end">Fotos de Unsplash y de OLEA, con autor en cada hoja. Las entrevistas son inventadas. Las cifras, no.</p>
    {open && <div className="reader" role="dialog" aria-modal="true" aria-label={open.title || 'Revista'} ref={dialog} tabIndex={-1}><header><button type="button" onClick={close}>Cerrar</button><button type="button" onClick={surprise} disabled={!!busy}>Sorpréndeme</button>{!open.id.startsWith('semana') && !open.id.startsWith('analisis:') && <button type="button" disabled={!!busy} onClick={() => void make(open.id, first(), lang)}>Otra versión</button>}<button type="button" disabled={!open.html || !!busy} onClick={save}>HTML</button><button type="button" className="main" disabled={!open.html || !!busy} onClick={() => void pdf()}>{busy || 'Descargar PDF'}</button><p role="status" className={note ? '' : 'sr'}>{note || busy}</p></header>
      {frame ? <iframe key={frame.length + open.title} title={open.title} srcDoc={frame} allow="accelerometer; gyroscope" /> : open.id.startsWith('analisis:') ? <div className="making" /> : <div className="making"><EditionCover id={open.id.startsWith('semana') ? 'semanal' : open.id} seed={open.seed} week={open.id.startsWith('semana') ? open.id.slice(7) : week} /></div>}</div>}
  </div>;
}
