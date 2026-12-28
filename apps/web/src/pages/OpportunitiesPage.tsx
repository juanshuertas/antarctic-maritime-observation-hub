// SPDX-License-Identifier: AGPL-3.0-or-later
// Convocatorias leídas en la página de cada institución. Lo vencido se cierra solo por fecha.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';

const CHECKED = '2026-12-27';
interface Call { name: string; who: string; note: string; url: string; end?: string; hour?: string; when?: string }
const CALLS: Call[] = [
  { name: 'SCAR Science Group Fellowship', who: 'SCAR', end: '2027-01-08', note: 'Hasta 10.000 dólares. Para estudiantes de doctorado o personas con menos de diez años desde el doctorado, de países miembros del SCAR. Colombia es miembro pleno desde agosto de 2024.', url: 'https://scar.org/fellowships-awards/scar-science-group-fellowship-programme' },
  { name: 'INSTANT Fellowship 2027', who: 'SCAR INSTANT', end: '2027-01-15', hour: '23:45, hora de Europa central', note: 'Hasta 5.000 dólares. Investigación sobre hielo antártico y nivel del mar.', url: 'https://scar.org/scar-news/programmes/instant-news/2027-instant-fellowship' },
  { name: 'Conferencia Científica Abierta del SCAR', who: 'SCAR e Instituto Antártico Búlgaro', when: '24 a 28 de julio de 2028', note: 'En Sofía, Bulgaria. Todavía no se publica el plazo de resúmenes. En Reportes hay una plantilla para prepararlo.', url: 'https://scar.org/events/osc' },
  { name: 'IAATO Antarctic Fellowship', who: 'IAATO, con COMNAP', when: 'Suele abrir de marzo a junio', note: 'Hasta 15.000 dólares, para investigación en otro país antártico.', url: 'https://iaato.org/supporting-science/the-iaato-antarctic-fellowship' },
  { name: 'Becas y premios COMNAP', who: 'COMNAP', when: 'Suele abrir de marzo a junio', note: 'Ciencia, tecnología y logística antártica.', url: 'https://www.comnap.aq/comnap-awards' },
  { name: 'Programa Antártico Colombiano', who: 'Comisión Colombiana del Océano', when: 'Consulta la página', note: 'Es la vía para participar en una expedición de Colombia. No encontramos una fecha publicada.', url: 'https://pac.cco.gov.co/' },
  { name: 'Instituto Antártico Chileno', who: 'INACH', when: 'Sin convocatoria abierta en su portada', note: 'Concursos nacionales con apoyo logístico desde Punta Arenas.', url: 'https://www.inach.cl' },
];
export default function OpportunitiesPage() {
  useEffect(() => { document.title = 'OLEA · Oportunidades'; }, []);
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), days = (d: string) => Math.round((+new Date(`${d}T00:00:00`) - +today) / 864e5), open = CALLS.filter(c => c.end && days(c.end) >= 0).sort((a, b) => a.end!.localeCompare(b.end!)), next = CALLS.filter(c => !c.end), past = CALLS.filter(c => c.end && days(c.end) < 0);
  const list = (calls: Call[]) => <ul className="calls">{calls.map(c => <li key={c.name}><time dateTime={c.end}>{c.end ? new Date(`${c.end}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }) : c.when}{c.end && days(c.end) >= 0 && <small>{days(c.end) === 0 ? 'Cierra hoy' : days(c.end) === 1 ? 'Falta un día' : `Faltan ${days(c.end)} días`}{c.hour ? `, ${c.hour}` : ''}</small>}</time><div><h3>{c.name}</h3><small>{c.who}</small><p>{c.note}</p></div><a className="plain-main plain-more" href={c.url} target="_blank" rel="noreferrer">Ver en su página</a></li>)}</ul>;
  return <div className="plain"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/passport">Mi pasaporte</Link><Link to="/observatory?ver=reportes">Crear un reporte</Link></nav>
    <h1>Oportunidades para investigadores</h1><p>Revisadas el {new Date(`${CHECKED}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })} en la página de cada institución. Confirma los requisitos allí antes de aplicar.</p>
    <h2>Abiertas</h2>{open.length ? list(open) : <p>Ninguna de las que seguimos está abierta hoy.</p>}<h2>Próximas y permanentes</h2>{list(next)}{past.length > 0 && <><h2>Cerradas</h2>{list(past)}</>}</div>;
}
