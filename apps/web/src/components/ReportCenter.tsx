// SPDX-License-Identifier: AGPL-3.0-or-later
// Centro de Reportes: elige zona y tipo, revisa el resumen y descarga. Todo ocurre en el navegador.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AREAS, NOTICE, buildReport, looksSecret, reportCsv, reportGeoJson, reportHtml, reportJson, type Area, type ReportKind, type Scene } from '../lib/reports/build';
import { DATA } from '../lib/living/store';
import { formatNumber, formatTime } from '../lib/living/catalog';

type Base = Omit<Scene, 'kind' | 'area' | 'institution' | 'author' | 'conditions' | 'image' | 'query' | 'layerId'>;
interface Weekly { week: string; period: [string, string]; generated_utc: string; institution: string; freshness: Record<string, number>; vessels: number; aircraft: number; needs_credentials: number }
const REPORTS = import.meta.env.BASE_URL + 'reports/';

export default function ReportCenter({ base, view, drawn, english, conditionsAt, capture, close, draw, activate }: {
  base: Base; view: Area; drawn: Area | null; english: boolean; conditionsAt: (area: Area) => Scene['conditions']; capture: (area: Area) => string; close: () => void; draw: () => void; activate: (id: string) => void;
}) {
  const t = (es: string, en: string) => (english ? en : es);
  const areas = [view, ...(drawn ? [drawn] : []), ...AREAS];
  const [kind, setKind] = useState<ReportKind>('operational'), [areaId, setAreaId] = useState(drawn ? drawn.id : view.id), [institution, setInstitution] = useState('Observatorio O.L.E.A.'), [author, setAuthor] = useState('');
  const [layerId, setLayerId] = useState('bases'), [query, setQuery] = useState(''), [note, setNote] = useState(''), [weekly, setWeekly] = useState<Weekly[] | null>(null), [tab, setTab] = useState<'new' | 'weekly'>('new'), [, again] = useState(0);
  const panel = useRef<HTMLElement>(null), area = areas.find(a => a.id === areaId) ?? view;
  useEffect(() => { panel.current?.focus(); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [close]);
  useEffect(() => { fetch(REPORTS + 'index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(d => setWeekly(d?.reports ?? [])).catch(() => setWeekly([])); }, []);
  const waiting = kind === 'data' && !base.loaded.has(layerId);
  useEffect(() => { if (!waiting) return; const id = setInterval(() => again(n => n + 1), 500); return () => clearInterval(id); }, [waiting]);
  const scene = (image = ''): Scene => ({ ...base, kind, area, institution, author, layerId, query, image, conditions: kind === 'data' ? [] : conditionsAt(area) });
  const ready = base.loaded.size;
  const built = useMemo(() => buildReport(scene()), [kind, areaId, institution, author, layerId, query, base, ready, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (text: string, name: string, type: string) => {
    if (looksSecret(text)) { setNote(t('El archivo parece contener una clave. No se descargó.', 'The file seems to contain a key. It was not downloaded.')); return; }
    const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = url; a.download = `OLEA_${kind === 'operational' ? 'operacional' : kind === 'audit' ? 'auditoria' : 'datos'}_${area.id}_${built.report.generated_utc.slice(0, 16).replace(/[:T]/g, '-')}.${name}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); setNote(t('Descargado.', 'Downloaded.'));
  };
  const html = () => { const s = scene(kind === 'data' ? '' : capture(area)), b = { ...built, report: { ...built.report } }; return reportHtml(s, b, JSON.parse(reportJson(b.report)).checksum.value); };
  const print = () => { const w = window.open('', '_blank'); if (!w) { save(html(), 'html', 'text/html'); return; } w.document.write(html()); w.document.close(); };
  const r = built.report, tables = base.catalog.layers.filter(l => !['tracer', 'animals', 'satellites', 'vessels'].includes(l.how) && l.id !== 'wind_arrows'), live = r.layers.filter(l => l.feed === 'en vivo').length;
  return <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Centro de Reportes', 'Report Centre')} className="living-data report-center">
    <header><h2>{t('Centro de Reportes', 'Report Centre')}</h2>
      <button type="button" aria-pressed={tab === 'new'} onClick={() => setTab('new')}>{t('Crear reporte', 'New report')}</button><button type="button" aria-pressed={tab === 'weekly'} onClick={() => setTab('weekly')}>{t('Informes semanales', 'Weekly reports')}</button>
      <button type="button" onClick={close} aria-label={t('Cerrar', 'Close')}>×</button></header>
    {tab === 'weekly' ? <div className="living-table report-weekly">{weekly === null ? <p role="status">{t('Cargando…', 'Loading…')}</p> : !weekly.length ? <p>{t('Todavía no hay informes semanales publicados.', 'No weekly reports published yet.')}</p>
      : <table><thead><tr><th>{t('Semana', 'Week')}</th><th>{t('Periodo (UTC)', 'Period (UTC)')}</th><th>{t('Frescura de las capas', 'Layer freshness')}</th><th>{t('Barcos', 'Vessels')}</th><th>{t('Aviones', 'Aircraft')}</th><th>{t('Descargar', 'Download')}</th></tr></thead>
        <tbody>{weekly.map(w => <tr key={w.week}><td><a href={`${REPORTS}${w.week}/report.html`} target="_blank" rel="noreferrer">{w.week}</a></td><td>{w.period.join(' – ')}</td><td>{Object.entries(w.freshness).map(([k, v]) => `${v} ${k}`).join(' · ')}{w.needs_credentials ? ` · ${w.needs_credentials} ${t('fuentes requieren credenciales', 'sources need credentials')}` : ''}</td><td>{w.vessels}</td><td>{w.aircraft}</td>
          <td><a href={`${REPORTS}${w.week}/report.html`} target="_blank" rel="noreferrer">{t('Informe', 'Report')}</a> · <a href={`${REPORTS}${w.week}/data.geojson`} download>GeoJSON</a> · <a href={`${REPORTS}${w.week}/summary.csv`} download>CSV</a> · <a href={`${REPORTS}${w.week}/audit.json`} download>JSON</a></td></tr>)}</tbody></table>}</div>
    : <div className="report-body"><form onSubmit={e => e.preventDefault()}>
      <fieldset><legend>{t('Tipo', 'Type')}</legend>{([['operational', 'Operacional', 'Capas activas, condiciones y tráfico'], ['audit', 'Auditoría', 'Todas las capas, fuente, fecha y huella'], ['data', 'Datos', 'Registros de una capa']] as const).map(([k, name, detail]) => <label key={k}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /><span><b>{name}</b><small>{detail}</small></span></label>)}</fieldset>
      <label className="report-field">{t('Zona', 'Area')}<select value={area.id} onChange={e => setAreaId(e.target.value)}>{areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <button type="button" className="living-all" onClick={draw}>{t('Dibujar otra zona en el mapa', 'Draw another area on the map')}</button>
      {kind === 'data' && <><label className="report-field">{t('Capa', 'Layer')}<select value={layerId} onChange={e => { setLayerId(e.target.value); if (!base.loaded.has(e.target.value)) activate(e.target.value); }}>{tables.map(l => <option key={l.id} value={l.id}>{english ? l.en : l.es}</option>)}</select></label>
        <label className="report-field">{t('Filtrar registros', 'Filter records')}<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label></>}
      <label className="report-field">{t('Institución en el encabezado', 'Institution in the header')}<input value={institution} maxLength={120} onChange={e => setInstitution(e.target.value)} /></label>
      <label className="report-field">{t('Elaboró (opcional)', 'Prepared by (optional)')}<input value={author} maxLength={120} onChange={e => setAuthor(e.target.value)} /></label>
      <div className="living-buttons"><button type="button" className="living-main" disabled={waiting} onClick={print}>{t('Imprimir o PDF', 'Print or PDF')}</button><button type="button" disabled={waiting} onClick={() => save(html(), 'html', 'text/html')}>HTML</button>
        <button type="button" disabled={waiting} onClick={() => { setNote(t('Preparando…', 'Preparing…')); void reportGeoJson(scene(), built, DATA).then(x => save(x, 'geojson', 'application/geo+json')); }}>GeoJSON</button><button type="button" disabled={waiting} onClick={() => save(reportCsv(scene(), built), 'csv', 'text/csv')}>CSV</button><button type="button" disabled={waiting} onClick={() => save(reportJson(r), 'json', 'application/json')}>JSON</button></div>
      <p role="status" className="living-source">{note}</p></form>
      <div className="report-preview"><p className="report-notice">{NOTICE}</p>
        <h3>{area.name}{r.area.north_south_km ? <small> {formatNumber(r.area.north_south_km, english)} × {formatNumber(r.area.east_west_km ?? 0, english)} km</small> : null}</h3>
        <p>{live} {t('capas en vivo', 'live layers')} · {r.layers.length - live} {t('copias con fecha', 'dated copies')} · {r.feeds.filter(f => /clave|key/.test(f.status)).length} {t('fuentes requieren credenciales', 'sources need credentials')}</p>
        {r.conditions.length > 0 && <table><tbody>{r.conditions.map(c => <tr key={c.name}><td>{c.name}</td><td>{c.value}</td><td>{c.source}</td></tr>)}</tbody></table>}
        {waiting ? <p role="status">{t('Cargando la capa…', 'Loading the layer…')}</p> : kind === 'data' ? <p>{(r.records?.count ?? 0).toLocaleString('es-CO')} {t('registros en la zona', 'records in the area')}</p> : <p>{r.tracks.length} {t('barcos y aviones observados en la zona', 'vessels and aircraft observed in the area')}</p>}
        <table><thead><tr><th>{t('Capa', 'Layer')}</th><th>{t('Tipo', 'Type')}</th><th>{t('Aptitud', 'Fitness')}</th><th>{t('Fecha del dato', 'Data date')}</th><th>{t('En la zona', 'In the area')}</th><th>{t('Rango', 'Range')}</th></tr></thead><tbody>
          {r.layers.map(l => <tr key={l.id}><td>{l.name}</td><td>{l.kind}</td><td>{l.feed}<small>{l.scale}</small></td><td>{formatTime(l.time) || '—'}</td><td>{l.count ?? '—'}{l.gap && <small>{l.gap}</small>}</td><td>{l.min !== undefined ? `${formatNumber(l.min, english)} – ${formatNumber(l.max!, english)} ${l.unit ?? ''}` : '—'}</td></tr>)}</tbody></table></div></div>}
  </section>;
}
