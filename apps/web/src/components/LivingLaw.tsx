// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { answersAt, loadGovernance, type Governance } from '../lib/living/governance';

function useGovernance() {
  const [data, setData] = useState<Governance | null>(null);
  useEffect(() => { let gone = false; loadGovernance().then(g => { if (!gone) setData(g); }).catch(() => {}); return () => { gone = true; }; }, []);
  return data;
}
/** En la ficha del punto: quién responde aquí. */
export default function LivingLaw({ lon, lat, english }: { lon: number; lat: number; english: boolean }) {
  const g = useGovernance(), k = english ? 1 : 0;
  if (!g || lat > -60) return null;
  const list = answersAt(g, lon, lat), open = list.filter(a => a.open).length, known = list.filter(a => a.open !== null).length;
  return <section className="living-law"><h3>{english ? 'Who answers here' : 'Quién responde aquí'}</h3>
    <dl>{list.map(a => <div key={a.ask[0]}><dt>{a.ask[k]}</dt><dd className={a.open ? 'open' : ''}>{a.say[k]}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{english ? 'Source' : 'Fuente'}</a></>}</dd></div>)}</dl>
    <p className="living-source">{english ? `Grey zone: ${open} of ${known} questions have more than one answer, or none. It does not mean anything illegal.` : `Zona gris: ${open} de ${known} preguntas tienen más de una respuesta, o ninguna. No significa que haya algo ilegal.`}</p></section>;
}
/** En el panel de capas: el estado de las decisiones, con su fuente. */
export function LawFacts({ english }: { english: boolean }) {
  const g = useGovernance();
  return g && <details className="living-facts" open><summary>{english ? 'Where things stand' : 'En qué va'}</summary><ul>{g.facts.map(f => <li key={f.url + f.es.slice(0, 20)}>{english ? f.en : f.es} <a href={f.url} target="_blank" rel="noreferrer">{f.source}</a></li>)}</ul></details>;
}
