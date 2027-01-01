// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from 'react';
import { LawFacts } from './LivingLaw';
import { SEA, FluidView } from '../lib/living/fluid';
import { WHY_UNSEEN } from '../lib/living/airfields';
import { FLOW, GLYPHS, GROUPS, GUST, KIND_EN, formatNumber, formatTime, rampCss, type Catalog, type CatalogLayer } from '../lib/living/catalog';

import type { Preset } from '../lib/living/presets';

const LOOKS: [Preset, string, string, string, string][] = [['live', 'En vivo', 'Live', '#ff8a73', 'M0 0h.01M-5 5A7 7 0 0 1-5-5M5-5A7 7 0 0 1 5 5M-8 8A11 11 0 0 1-8-8M8-8A11 11 0 0 1 8 8'], ['balanced', 'Lo esencial', 'Essentials', '#ffffff', 'M-8-3L0-8L8-3L0 2ZM-8 3L0 8L8 3'], ['heat', 'Vida', 'Life', '#ef7fae', 'M-9 1C-5-6 4-6 8 0C4 6-5 6-9 1ZM8 0L10-4M8 0L10 4'], ['sky', 'Cielo y mar', 'Sky and sea', '#ffc30c', 'M-3-3H3V3H-3ZM-10-2H-3V2H-10ZM3-2H10V2H3Z'], ['seabed', 'Fondo', 'Seabed', '#12a7a7', 'M-10 6L-4-4L0 2L4-6L10 6Z'], ['geophysics', 'Geofísica', 'Geophysics', '#71b03c', 'M-10 0H-5L-2-8L2 8L5 0H10'], ['social', 'Redes', 'Social', '#b9a5ee', 'M-8-7H8V4H0L-5 8V4H-8Z'], ['geo', 'Tratado', 'Treaty', '#f26a1b', 'M-6 9V-9M-6-8H7L4-4L7 0H-6'], ['all', 'Todo', 'All', '#cfe8f5', 'M-8-8H-2V-2H-8ZM2-8H8V-2H2ZM-8 2H-2V8H-8ZM2 2H8V8H2Z'], ['none', 'Limpiar', 'Clear', '#dfe3ff', 'M-6-6L6 6M6-6L-6 6']];

/** El mismo dibujo que usa el mapa: glifo, línea, área, flecha o escala. */
function Mark({ layer }: { layer: CatalogLayer }) {
  if (layer.how === 'tracer') {
    const c = (layer.id === 'wind' ? GUST : FLOW).colors;
    return <svg viewBox="-10 -10 20 20" className="living-mark" aria-hidden="true"><path d="M-9 4C-4-6 3 7 9-3" fill="none" stroke={c[2]} strokeWidth="2.4" strokeLinecap="round" /></svg>;
  }
  if (layer.how === 'animals') return <svg viewBox="-10 -10 20 20" className="living-mark" aria-hidden="true"><path d="M-9 4L-2 1L5-3" fill="none" stroke={layer.color} strokeOpacity=".55" strokeWidth="2.6" strokeLinecap="round" /><circle cx="6" cy="-4" r="3" fill={layer.color} /></svg>;
  if (layer.how === 'arrow') return <svg viewBox="-10 -10 20 20" className="living-mark" aria-hidden="true"><path d="M-8 5L7-4M7-4L1-5M7-4L4 2" fill="none" stroke={layer.id === 'wind_arrows' ? GUST.colors[2] : '#a2d380'} strokeWidth="2" strokeLinecap="round" /></svg>;
  if (layer.how === 'line') return <svg viewBox="-10 -10 20 20" className="living-mark" aria-hidden="true"><path d="M-9 3L-3-3L3 2L9-4" fill="none" stroke={layer.color} strokeWidth="2.4" /></svg>;
  if (layer.how === 'area') return <svg viewBox="-10 -10 20 20" className="living-mark" aria-hidden="true"><path d="M-8-4L1-8L8-1L5 7L-6 6Z" fill={layer.color} fillOpacity=".25" stroke={layer.color} strokeWidth="1.6" /></svg>;
  if (layer.how === 'field' || layer.how === 'heat') return <span className="living-mark living-chip" style={{ background: rampCss(layer.how === 'heat' ? 'heat' : layer.ramp!) }} aria-hidden="true" />;
  const glyph = layer.how === 'dots' ? 'circle' : layer.glyph ?? 'circle';
  return <svg viewBox="-1.7 -1.7 3.4 3.4" className="living-mark" aria-hidden="true"><path d={GLYPHS[glyph]} fill={layer.color} fillRule="evenodd" stroke="#fff" strokeWidth=".22" strokeLinejoin="round" /></svg>;
}

function Scale({ layer, english }: { layer: CatalogLayer; english: boolean }) {
  const n = (v?: number) => v === undefined ? '' : formatNumber(v, english);
  if (layer.how === 'tracer' || layer.id === 'wind_arrows') {
    if (layer.id === 'currents' && !new URLSearchParams(location.search).get('marco') && FluidView.supported()) return <><span className="living-ramp" style={{ background: `linear-gradient(90deg,${SEA.colors.join(',')})` }} /><small className="living-ends"><span>{SEA.lo}</span><span>°C</span><span>{SEA.hi}</span></small><small>{english ? 'Colour is water temperature. Longer, brighter strands are faster water. Sped up.' : 'El color es la temperatura del agua. Hebra más larga y brillante, agua más rápida. Va acelerado.'}</small></>;
    const f = layer.id === 'currents' ? FLOW : GUST;
    return <><span className="living-bins">{f.colors.map((c, i) => <i key={c} style={{ background: c }}>{formatNumber(i * f.step, english)}{i === 4 ? '+' : ''}</i>)}</span><small>{f.unit}{layer.how === 'tracer' ? (english ? ' · sped up to be visible' : ' · acelerado para que se vea') : ''}</small></>;
  }
  if (layer.how === 'heat') return <><span className="living-ramp" style={{ background: rampCss('heat') }} /><small className="living-ends"><span>{english ? 'low' : 'poca'}</span><span>{english ? 'relative density in view' : 'densidad relativa a la vista'}</span><span>{english ? 'high' : 'mucha'}</span></small>
    {layer.value && <small>{english ? 'Real values' : 'Valores reales'}: {n(layer.min)}–{n(layer.max)} {layer.unit}</small>}</>;
  if (layer.ramp && layer.value) {
    return <><span className="living-ramp" style={{ background: rampCss(layer.ramp) }} /><small className="living-ends"><span>{(layer.min ?? 0) < (layer.lo ?? 0) ? '≤ ' : ''}{n(layer.lo)}</span><span>{layer.unit}{layer.log ? ' · log' : ''}</span><span>{(layer.max ?? 0) > (layer.hi ?? 0) ? '≥ ' : ''}{n(layer.hi)}</span></small>
      <small>{english ? 'Real range' : 'Rango real'}: {n(layer.min)} {english ? 'to' : 'a'} {n(layer.max)} {layer.unit}</small></>;
  }
  if (layer.id === 'aircraft') return <small className="block">{WHY_UNSEEN[english ? 1 : 0]}</small>;
  if (layer.id === 'bases') return <span className="living-keys">{([['square', '#f89533', 'todo el año', 'year-round'], ['summer', '#ffb87e', 'verano', 'summer'], ['closed', '#98a1b8', 'cerrada', 'closed']] as const).map(([g, c, es, en]) => <span key={g}><svg viewBox="-1.5 -1.5 3 3" aria-hidden="true"><path d={GLYPHS[g]} fill={c} fillRule="evenodd" /></svg>{english ? en : es}</span>)}<span><svg viewBox="-1.5 -1.5 3 3" aria-hidden="true"><circle r="1.1" fill="none" stroke="#84c3fe" strokeWidth=".4" /></svg>{english ? 'camera' : 'con cámara'}</span></span>;
  return null;
}

export default function LivingPanel({ catalog, on, status, times, english, toggle, options, setLabels, setPhotos, setMeasuring, feed, setFeed, preset, bring, note, openData, openReports, openStudio, openCameras, openGoals, satellites, openSatellites, heavy, extra, volume }: {
  catalog: Catalog; on: string[]; status: Record<string, string>; times: Record<string, string>; english: boolean; heavy: number;
  toggle: (ids: string[], value: boolean) => void; preset: (kind: Preset) => void; openData: () => void; openReports: () => void; openStudio: () => void; openCameras: () => void; openGoals: () => void; satellites: boolean; openSatellites: () => void; /** controles propios de este mapa */ extra?: React.ReactNode; /** el mapa tiene volumen */ volume?: boolean;
  options: { labels: boolean; photos: boolean; measuring: boolean; distance: string };
  setLabels: (v: boolean) => void; setPhotos?: (v: boolean) => void; setMeasuring?: (v: boolean) => void; feed?: boolean; setFeed?: (v: boolean) => void; bring: (f?: File) => void; note: string;
}) {
  const [query, setQuery] = useState('');
  const t = (es: string, en: string) => (english ? en : es);
  const name = (l: CatalogLayer) => (english ? l.en : l.es);
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const found = useMemo(() => query.trim() ? catalog.layers.filter(l => plain(`${l.es} ${l.en} ${l.source ?? ''} ${l.kind}`).includes(plain(query.trim()))) : null, [catalog, query]);
  const active = [...on].reverse().map(id => catalog.layers.find(l => l.id === id)).filter((l): l is CatalogLayer => !!l);
  const row = (l: CatalogLayer) => <label key={l.id} className="living-row">
    <input type="checkbox" checked={on.includes(l.id)} onChange={e => toggle([l.id], e.target.checked)} /><Mark layer={l} />
    <span><b>{name(l)}</b>{((l.bytes ?? 0) >= heavy || status[l.id] && on.includes(l.id)) && <small>{[(l.bytes ?? 0) >= heavy ? `${Math.round(l.bytes! / 1e6)} MB` : '', on.includes(l.id) ? status[l.id] : ''].filter(Boolean).join(' · ')}</small>}</span>
  </label>;
  return <details className="ocean-glass ocean-settings living-panel" >
    <summary>{t('Capas y leyenda', 'Layers and legend')}</summary>
    <div className="looks-grid" role="group" aria-label={t('Qué ver', 'What to see')}>{LOOKS.map(([k, es, en, color, d]) => <button key={k} type="button" onClick={() => preset(k)}><svg viewBox="-12 -12 24 24" style={{ color }} aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" /></svg>{t(es, en)}</button>)}</div>
    {extra}
    <button type="button" className="sat-open" aria-pressed={satellites} onClick={openSatellites}>{t('Satélites: elige sensor y día', 'Satellites: pick sensor and day')}</button>
    <div className="living-buttons">
      {setFeed && <button type="button" aria-pressed={feed} onClick={() => setFeed(!feed)}>{t('A la vista', 'In view')}</button>}<button type="button" aria-pressed={options.labels} onClick={() => setLabels(!options.labels)}>{t('Nombres', 'Labels')}</button>{setPhotos && <button type="button" aria-pressed={options.photos} onClick={() => setPhotos(!options.photos)}>{t('Fotos', 'Photos')}</button>}{setMeasuring && <button type="button" aria-pressed={options.measuring} onClick={() => setMeasuring(!options.measuring)}>{t('Medir', 'Measure')}</button>}
      <label className="cam-file">{t('Traer mi archivo', 'Bring my file')}<input type="file" accept=".geojson,.json,.csv,.gpx,.kml,.txt" onChange={e => { bring(e.target.files?.[0]); e.target.value = ''; }} /></label>
    </div>{note && <p className="living-note" role="status">{note}</p>}
    <details className="living-group living-open"><summary>{t('Abrir', 'Open')}</summary><div className="living-buttons"><button type="button" onClick={openReports}>{t('Reportes', 'Reports')}</button><button type="button" onClick={openCameras}>{t('Cámaras', 'Cameras')}</button><button type="button" onClick={openStudio}>{t('Obras 4D', '4D art')}</button><button type="button" onClick={openGoals}>{t('ODS', 'SDGs')}</button><button type="button" onClick={openData}>{t('Datos', 'Data')}</button></div></details>
    {options.measuring && <p className="living-note" role="status">{options.distance ? <><strong>{options.distance}</strong><br />{t('Arco más corto sobre una esfera de radio 6.371.008,8 m. No es una ruta de navegación.', 'Shortest arc on a sphere of radius 6,371,008.8 m. Not a navigation route.')}</> : t('Toca dos puntos del mapa.', 'Tap two points on the map.')}</p>}
    <input type="search" className="living-search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Buscar entre las capas', 'Search layers')} aria-label={t('Buscar capa', 'Search layer')} />
    {!found && on.includes('grey_zones') && <LawFacts english={english} />}
    {found ? <div>{found.length ? found.map(row) : <p className="living-note">{t('Ninguna capa coincide.', 'No layer matches.')}</p>}</div> : <>
      {active.length > 0 && <details open className="living-group"><summary>{t('Leyenda de lo visible', 'Legend of what is visible')} ({active.length})</summary>
        {active.map(l => <div key={l.id} className="living-legend">
          <Mark layer={l} /><div><b>{l.how === 'field' ? <button type="button" title={t('Traer al frente', 'Bring to front')} onClick={() => toggle([l.id], true)}>{name(l)}</button> : name(l)}</b><Scale layer={l} english={english} />
            <small><em>{english ? KIND_EN[l.kind] : l.kind}</em>{[formatTime(times[l.id] ?? l.time), l.source, status[l.id]].filter(Boolean).map(s => ` · ${s}`)}</small></div>
          <button type="button" onClick={() => toggle([l.id], false)} aria-label={`${t('Quitar', 'Remove')} ${name(l)}`}>×</button>
        </div>)}
        <small className="block">{volume ? t('El relieve está exagerado. Las capas tienen fechas distintas.', 'Relief is exaggerated. Layers have different dates.') : t('Mapa plano, sin exageración vertical: el relieve es solo sombreado. Las capas tienen fechas distintas.', 'Flat map, no vertical exaggeration: relief is shading only. Layers have different dates.')}</small>
      </details>}
      {GROUPS.map(([id, es, en]) => {
        const list = catalog.layers.filter(l => l.group === id), some = list.filter(l => on.includes(l.id)).length, ids = list.filter(l => (l.bytes ?? 0) < heavy).map(l => l.id);
        return list.length > 0 && <details key={id} className="living-group"><summary>{english ? en : es} <span>{some}/{list.length}</span></summary>
          <button type="button" className="living-all" onClick={() => toggle(ids, some === 0)}>{some ? t('Quitar el grupo', 'Remove group') : t('Mostrar el grupo', 'Show group')}</button>{list.map(row)}</details>;
      })}
    </>}
  </details>;
}
