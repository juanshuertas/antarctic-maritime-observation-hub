// SPDX-License-Identifier: AGPL-3.0-or-later
// Licitaciones: lo que el Estado colombiano compra en el mar, en vivo, y qué podría ofrecer OLEA. Sin armas.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadTenders, THEMES, type Tender } from '../lib/tenders';
import './plain.css';
import './tenders.css';

const cop = (v: number) => v > 1 ? v >= 1e9 ? `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 0 })} millones` : v >= 1e6 ? `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} millones` : `$${v.toLocaleString('es-CO')}` : 'Sin precio publicado';
const OFFER: [string, string, string, 'Hoy' | 'Prototipo' | 'Con aliado'][] = [
  ['Tablero de situación marítima', 'Barcos, hielo, viento, olas y áreas protegidas en un solo mapa, con fuente y hora en cada dato.', 'Datos abiertos. Los mensajes AIS cubren poco: no sirve para dirigir un rescate.', 'Hoy'],
  ['Reportes y auditoría de datos', 'Revista, auditoría o informe semanal con huella y firma verificables.', 'Sale de esta misma página.', 'Hoy'],
  ['Visor 3D de fondo marino', 'Batimetría, muestras y rutas para explicar un proyecto a la gente.', 'Hasta 100 m de resolución donde hay datos públicos.', 'Hoy'],
  ['Inspección con ROV Core 11', 'Cascos, muelles, emisarios, tuberías, arrecifes y búsqueda de objetos perdidos.', 'Diseño y simulación listos. Falta construirlo, probarlo en presión y certificarlo.', 'Prototipo'],
  ['Boya de deriva para rescate', 'Marca hacia dónde se va una persona o un bote en el agua. Se compara con el pronóstico.', 'Idea con diseño abierto. Falta fabricarla y probarla en el mar.', 'Prototipo'],
  ['Luces, chalecos y balizas', 'Equipo de seguridad con marca de quien ya está certificado.', 'Exige normas SOLAS y el visto bueno de DIMAR. Se hace con un fabricante, no solos.', 'Con aliado'],
  ['Batimetría con ecosonda', 'Levantamientos para puertos, embalses y humedales.', 'Hace falta un equipo hidrográfico calificado.', 'Con aliado']];
const NEED: [string, string][] = [['Una empresa o una unión temporal', 'Con NIT y actividad que corresponda. Una universidad también puede presentarse.'], ['Registro Único de Proponentes', 'Lo da la Cámara de Comercio. Lo piden en casi todas las licitaciones y no en mínima cuantía.'], ['Cuenta de proveedor en SECOP II', 'Gratis. Por ahí se pregunta y se entrega la oferta.'], ['Experiencia que se pueda probar', 'Contratos o actas. Se puede sumar la de un aliado.']];
const ABROAD: [string, string][] = [['UNGM, Naciones Unidas', 'https://www.ungm.org/Public/Notice'], ['TED, Unión Europea', 'https://ted.europa.eu/'], ['ChileCompra', 'https://www.mercadopublico.cl/'], ['SECOP II', 'https://community.secop.gov.co/Public/Tendering/ContractNoticeManagement/Index']];
export default function TendersPage() {
  const [rows, setRows] = useState<Tender[] | null>(null), [when, setWhen] = useState(''), [bad, setBad] = useState(false), [theme, setTheme] = useState(''), [only, setOnly] = useState(false);
  useEffect(() => { document.title = 'OLEA · Licitaciones'; const a = new AbortController(); loadTenders(a.signal).then(d => { setRows(d.rows); setWhen(d.checked); }).catch(() => { if (!a.signal.aborted) { setBad(true); setRows([]); } }); return () => a.abort(); }, []);
  const seen = useMemo(() => (rows ?? []).filter(r => (!theme || r.theme === theme) && (!only || r.open)), [rows, theme, only]), open = rows?.filter(r => r.open).length ?? 0;
  return <div className="plain tenders"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/core11">Core 11</Link><Link to="/opportunities">Becas y plazos</Link></nav>
    <header><h1>Lo que el mar necesita, y quién lo paga</h1><p>Contratos públicos de Colombia sobre robots, fondo marino, seguridad en el mar y costa. Sale de SECOP II, una vez al día.</p></header>
    <div className="tender-tools" role="group" aria-label="Filtros"><button type="button" aria-pressed={!theme} onClick={() => setTheme('')}>Todo</button>{THEMES.map(([k, n]) => <button key={k} type="button" aria-pressed={theme === k} onClick={() => setTheme(k)}>{n}</button>)}<label><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Solo con plazo abierto ({open})</label></div>
    <p role="status" className="tender-say">{rows === null ? 'Cargando…' : bad ? 'No se pudo cargar la lista. Entra directo a SECOP II.' : !seen.length ? 'Nada con ese filtro ahora.' : ''}</p>
    <ul className="tender-list">{seen.slice(0, 60).map(r => <li key={r.id} data-open={r.open || undefined} data-theme={r.theme}><div><small>{THEMES.find(q => q[0] === r.theme)![1]}</small><h3>{r.what.length > 190 ? `${r.what.slice(0, 187)}…` : r.what}</h3><p>{r.who}</p></div><div><strong>{cop(r.money)}</strong><span>{r.open ? `Cierra el ${r.closes}` : `Publicado el ${r.published}`}</span>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">Ver el proceso</a> : <span>{r.id}</span>}</div></li>)}</ul>
    <h2>Qué podríamos ofrecer</h2><ul className="tender-offer">{OFFER.map(([n, a, b, s]) => <li key={n} data-state={s}><b>{s}</b><h3>{n}</h3><p>{a}</p><p>{b}</p></li>)}</ul>
    <p>Todo es civil. OLEA no hace armas ni partes de armas, y no muestra esos procesos.</p>
    <h2>Qué hace falta para presentarse</h2><ol className="tender-need">{NEED.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ol>
    <h2>Fuera de Colombia</h2><p className="tender-links">{ABROAD.map(([n, u]) => <a key={n} href={u} target="_blank" rel="noreferrer">{n}</a>)}</p>
    <p className="tender-src">Datos: <a href="https://www.datos.gov.co/Gastos-Gubernamentales/SECOP-II-Procesos-de-Contrataci-n/p6dx-8zbt" target="_blank" rel="noreferrer">SECOP II, Procesos de Contratación</a>, Colombia Compra Eficiente. {when && `Leídos el ${when.replace('T', ' ').replace('Z', ' UTC')}. `}Muestra los de los últimos seis meses. El pliego manda: revísalo antes de decidir. Esto no es asesoría legal.</p></div>;
}
