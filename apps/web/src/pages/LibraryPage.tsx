// SPDX-License-Identifier: AGPL-3.0-or-later
// La biblioteca: una portada por sector y una por cada tema del SCAR 2026. Cada revista se compone al
// abrirla, con los datos de ese momento y la zona que elija quien la lee.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import VisionCover from '../components/VisionCover';
import { VISIONS, type Vision } from '../lib/reports/magazine';
import { TOPICS, SCAR_PAGE } from '../lib/reports/scar';
import { angleOf, asks, loadTrends, type Trends } from '../lib/reports/trends';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export default function LibraryPage() {
  const [query, setQuery] = useState(''), [trends, setTrends] = useState<Trends | null>(null);
  useEffect(() => { document.title = 'OLEA · Revistas'; void loadTrends().then(setTrends); }, []);
  const bank = useMemo(() => trends ? asks(trends) : null, [trends]), hit = (v: Vision) => !query.trim() || plain(`${v.name} ${v.title} ${v.note} ${v.parts.map(p => p.title).join(' ')}`).includes(plain(query.trim()));
  const card = (v: Vision, i: number) => { const q = bank?.[angleOf(v.id).asks[0]]; return <li key={v.id}><Link to={`/observatory?ver=reportes&tema=${v.id}`}><VisionCover v={v} i={i} />
    <h4>{v.name}</h4><p>{q ? q.q : v.note}</p></Link></li>; };
  const sectors = VISIONS.filter(v => !v.group && hit(v)), topics = VISIONS.filter(v => v.group && hit(v));
  return <div className="plain library"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/observatory?ver=reportes">Crear la mía</Link><Link to="/verificar">Verificar</Link></nav>
    <h1>Revistas que se escriben con datos</h1><p>Elige un tema y una zona. OLEA arma la revista en ese momento, con lo último que haya, y te dice de dónde salió cada cifra.</p>
    <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Busca un tema: hielo, turismo, ballenas…" aria-label="Buscar un tema" />
    {sectors.length > 0 && <><h2>Por sector</h2><ul className="covers">{sectors.map(card)}</ul></>}
    {topics.length > 0 && <><h2>Los temas del SCAR 2026</h2><p>Salen de las sesiones de la conferencia de Oslo (<a href={SCAR_PAGE} target="_blank" rel="noreferrer">programa</a>). OLEA eligió las capas y escribió los textos: no resume los pósteres ni representa al SCAR.</p><ul className="covers">{topics.map((v, i) => card(v, i + 1))}</ul></>}
    {!sectors.length && !topics.length && <p>Nada con esa palabra. Prueba con otra.</p>}
    <h2>Lo que trae cada una</h2><ul className="steps"><li><b>Tres preguntas</b><small>Para ver qué tan cerca está lo que crees de lo que se midió.</small></li><li><b>Una tendencia</b><small>Hacia dónde va el sector, con la serie completa y su fecha de corte.</small></li><li><b>Tu zona</b><small>Mapas y gráficos con los registros que caen dentro.</small></li><li><b>En una hoja</b><small>Qué se sabe, qué falta y con qué se mide.</small></li><li><b>Te toca a ti</b><small>Tres cosas que se pueden hacer hoy.</small></li><li><b>Tu firma</b><small>Autor, ORCID, licencia y un código para comprobarla.</small></li></ul>
    <p>{TOPICS.length + VISIONS.filter(v => !v.group).length} temas. La letra y los colores parten del manual de Marca País Colombia. No es una publicación oficial.</p></div>;
}
