// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import type { Catalog } from '../lib/living/catalog';

const REPO = 'https://github.com/juanshuertas/antarctic-maritime-observation-hub';
const CODE: [string, string, string][] = [['three.js', 'MIT', 'https://github.com/mrdoob/three.js'], ['Spark, visor de splats (World Labs)', 'MIT', 'https://github.com/sparkjsdev/spark'], ['satellite.js', 'MIT', 'https://github.com/shashwatak/satellite-js'], ['MapLibre GL', 'BSD-3-Clause', 'https://github.com/maplibre/maplibre-gl-js'], ['gods-eye-view, movimiento de satélites', 'MIT', 'https://github.com/bilawalsidhu/gods-eye-view'], ['GodotOceanWaves, método de oleaje', 'MIT', 'https://github.com/2Retr0/GodotOceanWaves'], ['wildflow-splat, en los cuadernos', 'MIT', 'https://github.com/wildflowai'], ['Depth Anything V2 Small, relieve de las cámaras', 'Apache-2.0', 'https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf'], ['Blender Cycles, relieve trazado', 'GPL', 'https://www.blender.org'], ['Jost y DM Serif Display, letras', 'OFL', 'https://github.com/indestructible-type/Jost']];
export default function Credits() {
  const [sources, setSources] = useState<[string, string[], string][]>([]);
  useEffect(() => { document.title = 'OLEA · Créditos'; fetch(`${import.meta.env.BASE_URL}data/science/living_catalog.json`).then(r => r.json()).then((c: Catalog) => { const m = new Map<string, [string[], string]>(); for (const l of c.layers) { if (!l.source) continue; const e = m.get(l.source) ?? [[], l.license ?? '']; e[0].push(l.es); m.set(l.source, e); } setSources([...m].map(([s, [n, l]]): [string, string[], string] => [s, n, l]).sort((a, b) => a[0].localeCompare(b[0], 'es'))); }).catch(() => {}); }, []);
  return <div className="plain" style={{ overflowWrap: 'anywhere' }}><nav><Link to="/observatory">Volver al mapa</Link><Link to="/observatory?ver=datos">Datos y huellas</Link></nav><h1>Créditos</h1>
    <p>OLEA es un proyecto de Juan Sebastian Huertas Olea. El código es libre, con licencia <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noreferrer">AGPL-3.0</a>, y está en <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>. No es una página oficial de ningún gobierno ni del Tratado Antártico.</p>
    <h2>Quién produjo los datos</h2><p>Cada dato conserva la licencia de su fuente.</p><ul className="steps">{sources.map(([s, n, l]) => <li key={s}><b>{s}</b><small>{n.slice(0, 4).join(', ')}{n.length > 4 ? ` y ${n.length - 4} más` : ''}{l ? `. ${l}` : ''}</small></li>)}</ul>
    <h2>Código y herramientas</h2><ul className="steps">{CODE.map(([n, l, u]) => <li key={n}><a href={u} target="_blank" rel="noreferrer">{n}</a><small>{l}</small></li>)}</ul>
    <p>La lista completa está en <a href={`${REPO}/blob/main/THIRD_PARTY_NOTICES.md`} target="_blank" rel="noreferrer">avisos de terceros</a>. Los íconos de los ODS son de las Naciones Unidas, que no han aprobado el contenido de esta página. Parte del desarrollo se hizo con asistencia de Claude.</p></div>;
}
