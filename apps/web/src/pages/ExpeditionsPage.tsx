// SPDX-License-Identifier: AGPL-3.0-or-later
// Las doce expediciones de Colombia, con lo que publicaron la CCO y el CIOH, y una lista propia para
// preparar la siguiente. Lo que la fuente no dice, no aparece.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import { earn } from '../lib/achievements';

interface Trip { id: string; name: string; season: string; ship?: string | null; projects?: number | null; researchers?: number | null; institutions?: number | null; window_note: string; places: { name: string }[]; sources: string[]; stations: unknown[]; casts?: number }
const BASE = import.meta.env.BASE_URL, KEY = 'olea:plan:v1';
const STEPS: [string, string][] = [['pregunta', 'Pregunta científica y método escritos'], ['agenda', 'Vínculo con la Agenda Científica Antártica de Colombia'], ['aval', 'Aval de tu institución'], ['pac', 'Contacto con el Programa Antártico Colombiano'], ['ambiental', 'Evaluación ambiental y permisos para zonas protegidas'], ['medico', 'Aptitud médica'], ['curso', 'Entrenamiento antártico'], ['equipos', 'Equipos probados en frío y con repuestos'], ['bioseguridad', 'Plan para no llevar semillas ni especies'], ['datos', 'Plan de datos: dónde y cuándo se publican']];
export default function ExpeditionsPage() {
  const [trips, setTrips] = useState<Trip[] | null>(null), [note, setNote] = useState(''), [plan, setPlan] = useState<Record<string, boolean | string>>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } });
  useEffect(() => { earn('doce'); document.title = 'OLEA · Expediciones de Colombia'; fetch(`${BASE}studio/data/expeditions.json`).then(r => r.json()).then(d => setTrips(d.expeditions)).catch(() => setNote('No se pudieron cargar las expediciones.')); }, []);
  const put = (k: string, v: boolean | string) => { const next = { ...plan, [k]: v }; setPlan(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin guardar */ } };
  const done = STEPS.filter(([k]) => plan[k] === true).length;
  return <div className="plain"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/observatory?ver=obras">Obras 4D</Link><Link to="/opportunities">Oportunidades</Link></nav>
    <h1>Colombia en la Antártida</h1><p>Doce expediciones desde 2014, según la Comisión Colombiana del Océano y el CIOH. Un dato que falta es un dato que la fuente no publicó.</p>
    {note && <p role="alert">{note}</p>}<ul className="calls trips">{trips?.map(t => <li key={t.id}><img src={`${BASE}studio/galeria/exp-${t.id}.webp`} alt="" loading="lazy" /><div><h3>{t.name}</h3><small>{t.season}{t.ship ? `. ${t.ship}` : ''}</small>
      <p>{[t.projects && `${t.projects} proyectos`, t.researchers && `${t.researchers} investigadores`, t.institutions && `${t.institutions} instituciones`, t.stations.length > 0 && `${t.stations.length} estaciones con posición publicada`, t.casts && `${t.casts} lances oceanográficos`].filter(Boolean).join(', ')}.</p>{t.places.length > 0 && <p>{t.places.map(p => p.name).join(', ')}.</p>}</div>
      <div className="plain-row" style={{ margin: 0 }}><a className="plain-main plain-more" href={`${BASE}studio/index.html?expedition=${t.id}&t=0.7`}>Ver la obra 4D</a><a className="plain-main plain-more" href={t.sources[0]} target="_blank" rel="noreferrer">Fuente</a></div></li>)}</ul>
    <h2>Prepara la siguiente</h2><p>Tu lista se guarda solo en este navegador. Llevas {done} de {STEPS.length}.</p>
    <label className="phone-field">Nombre de tu proyecto<input value={String(plan.nombre ?? '')} maxLength={140} onChange={e => put('nombre', e.target.value)} /></label>
    <ul className="steps">{STEPS.map(([k, label]) => <li key={k}><label><input type="checkbox" checked={plan[k] === true} onChange={e => put(k, e.target.checked)} />{label}</label></li>)}</ul>
    <p>Las fechas y requisitos los da el <a href="https://pac.cco.gov.co/" target="_blank" rel="noreferrer">Programa Antártico Colombiano</a>. También puedes abrir el <Link to="/expeditions/prototipo">prototipo de planeación</Link>, que trae datos de ejemplo y no describe una expedición real.</p></div>;
}
