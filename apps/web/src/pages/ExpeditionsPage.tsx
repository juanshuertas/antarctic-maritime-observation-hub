// SPDX-License-Identifier: AGPL-3.0-or-later
// Las doce expediciones de Colombia, con lo que publicaron la CCO y el CIOH, y una lista propia para
// preparar la siguiente. Lo que la fuente no dice, no aparece.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import { earn } from '../lib/achievements';

interface Trip { id: string; name: string; season: string; ship?: string | null; projects?: number | null; researchers?: number | null; institutions?: number | null; window_note: string; places: { name: string }[]; sources: string[]; stations: unknown[]; casts?: number }
interface World { programs: { country: string; name: string; bases: number; year_round: number; expeditions: number }[]; expeditions: { from: number; to: number; name: string; countries: string[]; leader: string | null; ship: string | null; source: string; url?: string }[]; sources: { name: string; url: string; licence: string }[] }
const AGES: [string, number, number][] = [['1819 a 1899', 0, 1899], ['1900 a 1949', 1900, 1949], ['1950 a 1999', 1950, 1999], ['2000 en adelante', 2000, 9999]], fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Todos los programas de COMNAP y las expediciones que recogen Wikipedia, Wikidata y la CCO. */
function EveryOne() {
  const [w, setW] = useState<World | null>(null), [bad, setBad] = useState(false), [country, setCountry] = useState(''), [age, setAge] = useState(-1), [query, setQuery] = useState(''), [all, setAll] = useState(false), list = useRef<HTMLHeadingElement>(null);
  useEffect(() => { fetch(`${BASE}data/science/expeditions_world.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setW).catch(() => setBad(true)); }, []);
  if (!w) return <p role="status">{bad ? 'No se pudo cargar la lista mundial.' : 'Cargando…'}</p>;
  const found = w.expeditions.filter(e => (!country || e.countries.includes(country) || country === 'Rusia' && e.countries.includes('Unión Soviética')) && (age < 0 || e.from >= AGES[age][1] && e.from <= AGES[age][2]) && (!query.trim() || fold(`${e.name} ${e.leader ?? ''} ${e.ship ?? ''} ${e.countries.join(' ')} ${e.from}`).includes(fold(query.trim())))), shown = all ? found : found.slice(0, 40);
  return <><h2>Los {w.programs.length} programas antárticos</h2><p>Son los miembros del consejo que los reúne, COMNAP. Toca uno para ver sus expediciones.</p>
    <ul className="programs">{w.programs.map(p => <li key={p.country}><button type="button" aria-pressed={country === p.country} onClick={() => { setCountry(country === p.country ? '' : p.country); setAll(false); list.current?.scrollIntoView({ behavior: 'smooth' }); }}><b>{p.country}</b><span>{p.name}</span><small>{p.bases ? `${p.bases} ${p.bases === 1 ? 'instalación' : 'instalaciones'}${p.year_round ? `, ${p.year_round} todo el año` : ''}` : 'Sin instalaciones propias en la lista'}</small></button></li>)}</ul>
    <h2 ref={list}>{found.length} expediciones{country ? ` de ${country}` : ''}</h2><p>Desde 1819. No están todas: los programas grandes van cada año y la mayoría de esas campañas no tiene una lista abierta. Los nombres quedan como en la fuente.</p>
    <div className="world-find"><input type="search" value={query} onChange={e => { setQuery(e.target.value); setAll(false); }} placeholder="Busca un nombre, un barco o un año" aria-label="Buscar expedición" /><div role="group" aria-label="Época">{AGES.map(([n], i) => <button key={n} type="button" aria-pressed={age === i} onClick={() => { setAge(age === i ? -1 : i); setAll(false); }}>{n}</button>)}{country && <button type="button" aria-pressed="true" onClick={() => setCountry('')}>{country} ×</button>}</div></div>
    <ol className="world">{shown.map((e, i) => <li key={`${e.from}${e.name}${i}`}><time>{e.from}{e.to !== e.from && `–${String(e.to).slice(Math.floor(e.to / 100) === Math.floor(e.from / 100) ? 2 : 0)}`}</time><div><b>{e.name}</b><span>{[e.countries.join(', ') || 'País no indicado', e.leader && `Dirigida por ${e.leader}`, e.ship].filter(Boolean).join('. ')}</span></div></li>)}</ol>
    {!found.length && <p>Ninguna con ese filtro.</p>}{found.length > shown.length && <button type="button" className="plain-main" onClick={() => setAll(true)}>Ver las {found.length}</button>}
    <p className="world-src">Fuentes: {w.sources.map((q, i) => <span key={q.url}>{i > 0 && ', '}<a href={q.url} target="_blank" rel="noreferrer">{q.name}</a>{q.licence && ` (${q.licence})`}</span>)}. Revisado el 28 de diciembre de 2026.</p></>;
}
const BASE = import.meta.env.BASE_URL, KEY = 'olea:plan:v1';
const STEPS: [string, string][] = [['pregunta', 'Pregunta científica y método escritos'], ['agenda', 'Vínculo con la Agenda Científica Antártica de Colombia'], ['aval', 'Aval de tu institución'], ['pac', 'Contacto con el Programa Antártico Colombiano'], ['ambiental', 'Evaluación ambiental y permisos para zonas protegidas'], ['medico', 'Aptitud médica'], ['curso', 'Entrenamiento antártico'], ['equipos', 'Equipos probados en frío y con repuestos'], ['bioseguridad', 'Plan para no llevar semillas ni especies'], ['datos', 'Plan de datos: dónde y cuándo se publican']];
export default function ExpeditionsPage() {
  const [trips, setTrips] = useState<Trip[] | null>(null), [note, setNote] = useState(''), [plan, setPlan] = useState<Record<string, boolean | string>>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } });
  useEffect(() => { earn('doce'); document.title = 'OLEA · Expediciones'; fetch(`${BASE}studio/data/expeditions.json`).then(r => r.json()).then(d => setTrips(d.expeditions)).catch(() => setNote('No se pudieron cargar las expediciones.')); }, []);
  const put = (k: string, v: boolean | string) => { const next = { ...plan, [k]: v }; setPlan(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin guardar */ } };
  const done = STEPS.filter(([k]) => plan[k] === true).length;
  return <div className="plain"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/observatory?ver=obras">Obras 4D</Link><Link to="/opportunities">Oportunidades</Link></nav>
    <h1>Expediciones a la Antártida</h1><p>Primero las nuestras; después, las de todo el mundo.</p><h2>Colombia, doce veces</h2><p>Doce expediciones desde 2014, según la Comisión Colombiana del Océano y el CIOH. Un dato que falta es un dato que la fuente no publicó.</p>
    {note && <p role="alert">{note}</p>}<ul className="calls trips">{trips?.map(t => <li key={t.id}><img src={`${BASE}studio/galeria/exp-${t.id}.webp`} alt="" loading="lazy" /><div><h3>{t.name}</h3><small>{t.season}{t.ship ? `. ${t.ship}` : ''}</small>
      <p>{[t.projects && `${t.projects} proyectos`, t.researchers && `${t.researchers} investigadores`, t.institutions && `${t.institutions} instituciones`, t.stations.length > 0 && `${t.stations.length} estaciones con posición publicada`, t.casts && `${t.casts} lances oceanográficos`].filter(Boolean).join(', ')}.</p>{t.places.length > 0 && <p>{t.places.map(p => p.name).join(', ')}.</p>}</div>
      <div className="plain-row" style={{ margin: 0 }}><a className="plain-main plain-more" href={`${BASE}studio/index.html?expedition=${t.id}&t=0.7`}>Ver la obra 4D</a><a className="plain-main plain-more" href={t.sources[0]} target="_blank" rel="noreferrer">Fuente</a></div></li>)}</ul>
    <EveryOne />
    <h2>Prepara la siguiente</h2><p>Tu lista se guarda solo en este navegador. Llevas {done} de {STEPS.length}.</p>
    <label className="phone-field">Nombre de tu proyecto<input value={String(plan.nombre ?? '')} maxLength={140} onChange={e => put('nombre', e.target.value)} /></label>
    <ul className="steps">{STEPS.map(([k, label]) => <li key={k}><label><input type="checkbox" checked={plan[k] === true} onChange={e => put(k, e.target.checked)} />{label}</label></li>)}</ul>
    <p>Las fechas y requisitos los da el <a href="https://pac.cco.gov.co/" target="_blank" rel="noreferrer">Programa Antártico Colombiano</a>. También puedes abrir el <Link to="/expeditions/prototipo">prototipo de planeación</Link>, que trae datos de ejemplo y no describe una expedición real.</p></div>;
}
