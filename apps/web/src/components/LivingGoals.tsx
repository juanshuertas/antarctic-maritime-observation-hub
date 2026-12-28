// SPDX-License-Identifier: AGPL-3.0-or-later
// Los 17 ODS sobre las capas reales del mapa. Un objetivo sin capa propia lo dice.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SDG_GOALS } from '../lib/sdg-data';
import { actionsFor } from '../lib/actions';
import type { Catalog } from '../lib/living/catalog';

export const GOAL_LAYERS: Record<number, string[]> = {
  2: ['obis_krill', 'heat_krill_density', 'ccamlr_areas', 'krill_units', 'krill_closures'], 3: ['ozone', 'heat_microplastics_southern_ocean'], 4: ['photos', 'recent_media', 'pangaea', 'colombia'],
  6: ['ice_shelves', 'grounding', 'icefree'], 7: ['weather', 'era5_wind10m'], 9: ['cables', 'satellites', 'coverage', 'air_routes'], 10: ['colombia', 'treaty_presence'], 11: ['air_routes', 'bases', 'gpsjam'],
  12: ['heat_microplastics_southern_ocean', 'minerals', 'aspa'], 13: ['osi438_20250808', 'ice_edge', 'ice_median', 'cm_sst', 'era5_t2m', 'sealevel', 'gistemp'],
  14: ['migrations', 'penguins', 'obis_cetaceans', 'obis_krill', 'mpa', 'vme', 'chla'], 15: ['flora', 'icefree', 'iba', 'acbr', 'aspa'],
  16: ['treaty_presence', 'treaty_inspections', 'claims', 'grey_zones', 'sar_regions'], 17: ['bases', 'argo', 'pangaea', 'colombia', 'cameras'],
};

export default function LivingGoals({ catalog, on, english, apply, close }: { catalog: Catalog; on: string[]; english: boolean; apply: (ids: string[]) => void; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), [number, setNumber] = useState(() => { const n = Number(new URLSearchParams(location.search).get('ods')); return SDG_GOALS.some(g => g.number === n) ? n : 14; }), goal = SDG_GOALS.find(g => g.number === number)!;
  const layers = (GOAL_LAYERS[number] ?? []).map(id => catalog.layers.find(l => l.id === id)).filter(l => !!l);
  const todo = actionsFor(number);
  return <div className="living-data goals" role="dialog" aria-modal="true" aria-label={t('Objetivos de Desarrollo Sostenible', 'Sustainable Development Goals')} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    <header><h2>{t('Los ODS en la Antártida', 'The SDGs in Antarctica')}</h2><button type="button" autoFocus onClick={close}>{t('Volver al mapa', 'Back to the map')}</button></header>
    <div className="goals-body"><div className="goals-grid" role="group" aria-label={t('Elige un objetivo', 'Choose a goal')}>{SDG_GOALS.map(g => <button key={g.number} type="button" aria-pressed={g.number === number} onClick={() => setNumber(g.number)} title={`${g.number}. ${g.name}`}>
      <img src={`${import.meta.env.BASE_URL}sdg-icons/${g.number}.png`} alt={`ODS ${g.number}: ${g.name}`} loading="lazy" /></button>)}</div>
      <section style={{ borderColor: goal.color }}><h3>{goal.number}. {goal.name}</h3><p>{goal.antarcticRelevance}</p>
        {todo.length > 0 && <><h4>{t('Qué puedes hacer', 'What you can do')}</h4><ul lang="es">{todo.map(a => <li key={a.id}><b>{a.title}</b><small>{a.mins} · {t('meta', 'target')} {a.target}</small></li>)}</ul></>}
        <Link className="goals-do" to={todo.length ? `/acciones?ods=${number}` : '/acciones'}>{todo.length ? t('Ver cómo se hacen', 'See how to do them') : t('Ver todas las acciones', 'See every action')}</Link>
        {layers.length ? <><h4>{t('Capas del mapa', 'Map layers')}</h4><ul>{layers.map(l => <li key={l.id}><b>{english ? l.en : l.es}</b><small>{[l.source, l.time?.slice(0, 10)].filter(Boolean).join(' · ')}{on.includes(l.id) ? t(' · ya está en el mapa', ' · already on the map') : ''}</small></li>)}</ul>
          <button type="button" className="living-follow" onClick={() => apply(layers.map(l => l.id))}>{t('Ver solo estas en el mapa', 'Show only these on the map')}</button></>
          : <p>{t('OLEA aún no tiene una capa con datos propios para este objetivo.', 'OLEA has no data layer of its own for this goal yet.')}</p>}
        <p className="living-source">{t('La relación entre capas y objetivos la hizo OLEA.', 'OLEA linked the layers to the goals.')} <a href={`https://sdgs.un.org/goals/goal${goal.number}`} target="_blank" rel="noreferrer">{t('El objetivo en la ONU', 'The goal at the UN')}</a>. {t('Las Naciones Unidas no han aprobado el contenido de esta página, que no refleja su opinión ni la de sus funcionarios.', 'The content of this publication has not been approved by the United Nations and does not reflect the views of the United Nations or its officials or Member States.')}</p>
      </section></div></div>;
}
