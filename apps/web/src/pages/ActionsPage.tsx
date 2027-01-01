// SPDX-License-Identifier: AGPL-3.0-or-later
// Acciones: qué puede hacer una persona, un grupo o un colegio hoy, y cómo saber si sirvió.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './plain.css';
import './actions.css';
import { ACTIONS, GUIDE, HARD, LETTER, TARGETS, TARGETS_URL, TIMES, goalOf, keepLog, readLog, type Action, type Log, type Plan } from '../lib/actions';
import { inkOn } from '../lib/palette';
import { earn } from '../lib/achievements';
import { planPdf } from '../lib/plan-pdf';
import { download } from '../lib/pdf';

const WHO: [string, string][] = [['solo', 'Solo'], ['grupo', 'En grupo']], who = (a: Action) => a.who === 'solo' ? 'Una persona' : a.who === 'grupo' ? 'En grupo' : 'Solo o en grupo';
const paint = (n: number) => { const c = goalOf(n).color; return { '--c': c, '--i': inkOn(c), '--s': inkOn(c) === '#ffffff' ? '#00000026' : '#ffffff40' } as CSSProperties; };
const BANDS = [...new Set(ACTIONS.map(a => a.sdg))].sort((a, b) => a - b).map(n => ({ n, all: ACTIONS.filter(a => a.sdg === n) }));
const Art = ({ d }: { d: string }) => <svg viewBox="-26 -26 52 52" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export default function ActionsPage() {
  const [params, setParams] = useSearchParams(), sdg = Number(params.get('ods')) || 0, [time, setTime] = useState(''), [group, setGroup] = useState(''), [log, setLog] = useState<Log>(readLog), [turn, setTurn] = useState(0), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'OLEA · Acciones'; }, []);
  const save = (next: Log) => { setLog(next); if (!keepLog(next)) setNote('Este navegador no deja guardar. Descarga el plan antes de cerrar.'); };
  const list = useMemo(() => ACTIONS.filter(a => (!sdg || a.sdg === sdg) && (!time || a.time === time) && (!group || a.who === group || a.who === 'ambos')), [sdg, time, group]);
  const open = list.filter(a => !log.done[a.id]), first = open.length ? open[turn % open.length] : undefined, count = Object.keys(log.done).length;
  const pick = (id: string) => save({ ...log, picked: log.picked.includes(id) ? log.picked.filter(q => q !== id) : [...log.picked, id] });
  const finish = (id: string) => { const done = { ...log.done }; if (done[id]) delete done[id]; else { done[id] = new Date().toISOString(); earn('accion'); } save({ ...log, done }); };
  const goal = (n: number) => setParams(p => { const q = new URLSearchParams(p); if (n && n !== sdg) q.set('ods', String(n)); else q.delete('ods'); return q; }, { replace: true });
  const write = (part: Partial<Plan>) => save({ ...log, plan: { ...log.plan, ...part } });
  const print = async () => { setBusy(true); setNote('Armando el PDF…'); try { download(await planPdf(log.plan, log.picked), 'OLEA_plan_de_accion.pdf'); setNote('Listo. Imprímelo y pégalo donde se vea.'); } catch { setNote('No se pudo armar el PDF aquí. Prueba en otro navegador.'); } finally { setBusy(false); } };
  const tools = (a: Action) => <div className="act-tools"><Link className="act-go" to={a.go[1]}>{a.go[0]}</Link><button type="button" aria-pressed={log.picked.includes(a.id)} onClick={() => pick(a.id)}>{log.picked.includes(a.id) ? 'En tu plan' : 'Al plan'}</button><button type="button" aria-pressed={!!log.done[a.id]} onClick={() => finish(a.id)}>{log.done[a.id] ? 'Hecha' : 'Ya la hice'}</button></div>;
  const chips = (name: string, value: string, set: (v: string) => void, all: [string, string][]) => <div role="group" aria-label={name}>{all.map(([id, label]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => { set(value === id ? '' : id); setTurn(0); }}>{label}</button>)}</div>;
  return <div className="plain act"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/logros">Mis logros</Link><Link to="/observatory?ver=ods">Los 17 objetivos</Link></nav>
    <header><h1>Haz algo hoy.</h1><p>{ACTIONS.length} acciones por el mar y la Antártida. Cada una dice cómo saber si sirvió.</p></header>
    <div className="act-band" role="group" aria-label="Filtrar por objetivo. El ancho es el número de acciones.">{BANDS.map(({ n, all }) => { const did = all.filter(a => log.done[a.id]).length; return <button key={n} type="button" aria-pressed={sdg === n} data-dim={(sdg && sdg !== n) || undefined} style={{ ...paint(n), flexGrow: all.length, '--n': all.length } as CSSProperties} onClick={() => { goal(n); setTurn(0); }} aria-label={`ODS ${n}, ${goalOf(n).name}: ${all.length} ${all.length === 1 ? 'acción' : 'acciones'}, ${did} hechas`}><b>{n}</b><i style={{ height: `${did / all.length * 100}%` }} /></button>; })}</div>
    <p className="act-key">{sdg && BANDS.some(b => b.n === sdg) ? <><b>ODS {sdg}. {goalOf(sdg).name}.</b> <button type="button" onClick={() => goal(0)}>Ver todos</button></> : <>Cada color es un objetivo. Más ancho, más acciones. {count ? `La parte clara es lo que ya hiciste: ${count} de ${ACTIONS.length}.` : 'Toca uno para filtrar.'}</>}</p>
    <div className="act-pick">{chips('Tiempo', time, setTime, TIMES)}{chips('Con quién', group, setGroup, WHO)}</div>
    {first ? <section className="act-first" style={paint(first.sdg)} aria-labelledby="act-first"><div><small>Empieza por esta</small><h2 id="act-first">{first.title}</h2><p>{first.what}</p><ol>{first.steps.map(s => <li key={s}>{s}</li>)}</ol>{first.care && <p className="act-care">{first.care}</p>}{tools(first)}</div>
      <aside><Art d={first.art} /><dl><div><dt>Toma</dt><dd>{first.mins}</dd></div><div><dt>Dificultad</dt><dd>{HARD[first.hard]}</dd></div><div><dt>Quién</dt><dd>{who(first)}</dd></div><div><dt>ODS {first.sdg}, meta {first.target}</dt><dd>{TARGETS[first.target]}</dd></div></dl><p><b>¿Sirvió?</b> {first.proof}</p>{open.length > 1 && <button type="button" onClick={() => setTurn(turn + 1)}>Dame otra</button>}</aside></section>
      : <p className="act-none">{list.length ? 'Ya hiciste todas las de este filtro. Descansa, o cambia el filtro.' : 'No hay acciones con esa mezcla. Quita un filtro.'}</p>}
    {first?.id === 'carta' && <Letter />}
    <ul className="act-list">{list.filter(a => a !== first).map(a => <li key={a.id} style={paint(a.sdg)} data-done={!!log.done[a.id] || undefined}><details><summary><span className="act-tag"><b>{a.sdg}</b><Art d={a.art} /></span><span className="act-name"><b>{a.title}</b><span>{a.what}</span></span><span className="act-meta"><b>{log.done[a.id] ? 'Hecha' : a.mins}</b><span>{HARD[a.hard]}. {who(a)}</span></span></summary>
      <div className="act-in"><ol>{a.steps.map(s => <li key={s}>{s}</li>)}</ol><div><p><b>¿Sirvió?</b> {a.proof}</p>{a.care && <p className="act-care">{a.care}</p>}<p className="act-goal">ODS {a.sdg}, meta {a.target}. {TARGETS[a.target]}.{a.more && <> <a href={a.more[1]} target="_blank" rel="noreferrer">{a.more[0]}</a></>}</p></div>{a.id === 'carta' && <Letter />}{tools(a)}</div></details></li>)}</ul>
    <section className="act-plan" aria-labelledby="act-plan"><h2 id="act-plan">Haz tu plan</h2><p>Para ti, tu grupo o tu colegio. Sale en PDF, listo para la pared.</p>
      <div className="act-form"><label>¿Quiénes son?<input value={log.plan.name} maxLength={48} placeholder="Los del caño" onChange={e => write({ name: e.target.value })} /></label><label>¿Dónde?<input value={log.plan.place} maxLength={60} onChange={e => write({ place: e.target.value })} /></label><label>¿Cuándo empiezan?<input type="date" value={log.plan.from} onChange={e => write({ from: e.target.value })} /></label>
        {([['problem', '¿Qué problema ven?', 'Uno solo. Con lugar.'], ['people', '¿A quién le toca?', 'Quien lo sufre y quien puede arreglarlo.'], ['left', '¿Quién podría quedar por fuera?', 'Y qué harán para que no pase.'], ['goal', '¿Qué número va a cambiar?', 'De 40 botellas a 20, en dos meses.']] as const).map(([k, q, h]) => <label key={k}>{q}<textarea rows={2} maxLength={260} placeholder={h} value={log.plan[k]} onChange={e => write({ [k]: e.target.value })} /></label>)}</div>
      {log.picked.length ? <ol className="act-picked">{log.picked.map(id => { const a = ACTIONS.find(q => q.id === id)!; return <li key={id} style={paint(a.sdg)}><b>{a.sdg}</b><span>{a.title}</span><input aria-label={`Quién se encarga de: ${a.title}`} placeholder="Quién se encarga" maxLength={26} value={log.plan.lead[id] ?? ''} onChange={e => write({ lead: { ...log.plan.lead, [id]: e.target.value } })} /><button type="button" onClick={() => pick(id)} aria-label={`Quitar ${a.title} del plan`}>Quitar</button></li>; })}</ol> : <p>Todavía no hay acciones. Toca «Al plan» en las que te gusten. Con dos basta.</p>}
      <div className="plain-row"><button type="button" className="act-print" disabled={busy || !log.picked.length} onClick={() => void print()}>Descargar el plan en PDF</button></div><p role="status">{note}</p><p className="act-small">Se guarda solo en este navegador. Si hay menores, usa nombres de pila.</p></section>
    <footer className="act-small"><p>Las preguntas del plan y la idea de empezar por uno mismo, seguir con su gente y llegar a las reglas vienen de {GUIDE.name}, {GUIDE.who}, {GUIDE.year}, partes 3 y 4. Las acciones las escribió OLEA.</p>
      <p>La relación entre cada acción y su meta también es de OLEA. <a href={TARGETS_URL} target="_blank" rel="noreferrer">El texto oficial de las metas</a> es de la ONU. Las Naciones Unidas no han aprobado el contenido de esta página, que no refleja su opinión ni la de sus funcionarios. <a href="https://www.un.org/sustainabledevelopment/" target="_blank" rel="noreferrer">Más en la ONU</a>.</p></footer></div>;
}
/** Carta lista para copiar. Los datos personales se ponen después, fuera del sitio. */
function Letter() {
  const [text, setText] = useState(LETTER), [said, setSaid] = useState('');
  return <div className="act-letter"><label>La carta<textarea rows={16} value={text} onChange={e => setText(e.target.value)} /></label><p><button type="button" className="act-go" onClick={() => { navigator.clipboard.writeText(text).then(() => setSaid('Copiada.'), () => setSaid('Selecciónala y cópiala a mano.')); }}>Copiar la carta</button> <span role="status">{said}</span></p><p className="act-small">Tu documento y tu dirección ponlos al enviarla: aquí no se guarda nada. Plazos: 10 días para información y 15 para lo demás, según la <a href="https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=65334" target="_blank" rel="noreferrer">Ley 1755 de 2015</a>.</p></div>;
}
