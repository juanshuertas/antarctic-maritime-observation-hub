// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import { Badge } from '../components/GoalBadge';
import { GOALS, answer, earn, points, progress, rank, type Progress } from '../lib/achievements';
import { asks, loadTrends, type Ask, type Trends } from '../lib/reports/trends';

/** Una pregunta por día, la misma para todo el mundo. La respuesta sale de los datos del momento. */
function Daily({ trends, done }: { trends: Trends; done: (p: Progress) => void }) {
  const day = new Date().toLocaleDateString('sv'), [key, q] = useMemo(() => { const list = Object.entries(asks(trends)).filter((e): e is [string, Ask] => !!e[1] && e[1].value !== undefined), n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 864e5); return list[n % list.length]; }, [trends, day]);
  const saved = progress().answers[`${day}:${key}`], [told, setTold] = useState<number | undefined>(saved), lo = Math.log10(Math.max(1, q.value! / 40)), hi = Math.log10(Math.max(100, q.value! * 25)), small = q.value! < 101, [at, setAt] = useState(.5);
  const guess = told ?? (small ? Math.round(at * 100) : Number((10 ** (lo + at * (hi - lo))).toPrecision(2))), show = (v: number) => v.toLocaleString('es-CO', { maximumFractionDigits: v < 20 ? 1 : 0 }), miss = Math.abs(guess - q.value!) / q.value!;
  const say = () => { setTold(guess); answer(key, guess, day); if (miss < .2) earn('cerca'); done(progress()); };
  return <section className="day"><div><h2>{q.q}</h2>{told === undefined ? <p>Mueve la barra hasta donde creas. Hay una pregunta nueva cada día.</p> : <><p><b>{q.big} {q.unit}.</b> {q.say}</p><small><a href={q.url} target="_blank" rel="noreferrer">{q.source}</a></small></>}</div>
    <div><output>{show(guess)}</output>{told === undefined ? <><input type="range" min="0" max="1" step=".002" value={at} onChange={e => setAt(Number(e.target.value))} aria-label="Tu respuesta" aria-valuetext={show(guess)} /><button type="button" className="plain-main" onClick={say}>Esa es mi respuesta</button></> : <p>{miss < .2 ? '¡Qué buen ojo!' : miss < .6 ? 'Estuviste cerca.' : guess < q.value! ? 'Es más de lo que parece, ¿no?' : 'Es menos de lo que parece, ¿no?'}</p>}</div></section>;
}
export default function GoalsPage() {
  const [p, setP] = useState(progress), [trends, setTrends] = useState<Trends | null>(null); useEffect(() => { document.title = 'OLEA · Logros'; void loadTrends().then(setTrends); const f = () => setP(progress()); window.addEventListener('olea:logro', f); return () => window.removeEventListener('olea:logro', f); }, []);
  const n = points(p), r = rank(n), won = GOALS.filter(g => p.won[g.id]).length, shareOf = r.next ? (n - r.from) / (r.next[0] - r.from) : 1;
  return <div className="plain goals"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/passport">Mi pasaporte</Link><Link to="/acciones">Acciones</Link></nav><h1>Tus logros</h1><p>Se ganan mirando bien, comprobando y registrando con cuidado. Nunca por acercarse a un animal.</p>
    <div className="score"><b>{n}</b><div><h2>{r.name}</h2><p>{r.next ? `Te faltan ${r.next[0] - n} copos para ser ${r.next[1].toLowerCase()}.` : 'Llegaste al último rango.'} {won} de {GOALS.length} logros.</p><div className="bar" role="progressbar" aria-valuenow={Math.round(shareOf * 100)} aria-label="Avance al siguiente rango"><i style={{ width: `${Math.max(4, shareOf * 100)}%` }} /></div></div></div>
    {trends && <Daily trends={trends} done={setP} />}
    {(['Mirar', 'Registrar', 'Comprobar', 'Contar'] as const).map(g => <section key={g}><h2>{g}</h2><ul className="badges">{GOALS.filter(q => q.group === g).map(q => { const ok = !!p.won[q.id], some = q.need ? Math.min(q.need, p.seen[q.id]?.length ?? 0) : 0; return <li key={q.id}><Badge goal={q} won={ok} /><b>{!ok && q.secret ? 'Secreto' : q.name}</b><small>{ok ? `Desde el ${new Date(p.won[q.id]).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}` : q.how}{!ok && q.need ? `. Llevas ${some} de ${q.need}` : ''}. {q.points} copos</small></li>; })}</ul></section>)}
    <h2>Qué son los copos</h2><p>Puntos de este navegador. No son dinero, no se compran, no se venden y no se pasan a otra persona. Si borras tus datos, empiezas de cero.</p></div>;
}
