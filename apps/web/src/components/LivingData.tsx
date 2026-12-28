// SPDX-License-Identifier: AGPL-3.0-or-later
// Cajón «Datos y procedencia»: qué capas hay, de dónde salen y sus registros. Solo se pintan 50 filas a la vez.
import { useEffect, useMemo, useRef, useState } from 'react';
import { KIND_EN, formatNumber, formatTime, type Catalog, type CatalogLayer } from '../lib/living/catalog';
import { DATA, rowName, showKey, showValue, type Loaded } from '../lib/living/store';
import type { Hit } from './LivingCard';

type Column = 'name' | 'kind' | 'time' | 'source' | 'south' | 'bytes';
const PAGE = 50;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function LivingData({ catalog, loaded, on, times, english, close, show, activate }: {
  catalog: Catalog; loaded: Map<string, Loaded>; on: string[]; times: Record<string, string>; english: boolean;
  close: () => void; show: (hit: Hit, x: number, y: number) => void; activate: (id: string) => void;
}) {
  const t = (es: string, en: string) => (english ? en : es);
  const [query, setQuery] = useState(''), [sort, setSort] = useState<[string, 1 | -1]>(['name', 1]), [open, setOpen] = useState<CatalogLayer | null>(null), [page, setPage] = useState(0);
  const [, wait] = useState(0), panel = useRef<HTMLElement>(null);
  const name = (l: CatalogLayer) => (english ? l.en : l.es);
  useEffect(() => { panel.current?.focus(); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [close]);
  // Mientras la capa elegida termina de cargar, se vuelve a mirar cada medio segundo.
  const data = open ? loaded.get(open.id) : undefined;
  useEffect(() => { if (!open || data) return; const id = setInterval(() => wait(n => n + 1), 500); return () => clearInterval(id); }, [open, data]);
  const go = (next: CatalogLayer | null) => { setOpen(next); setQuery(''); setPage(0); setSort([next ? '' : 'name', 1]); if (next && !on.includes(next.id)) activate(next.id); };
  const by = (key: string) => { setPage(0); setSort(([k, d]) => [key, k === key ? (d === 1 ? -1 : 1) : 1]); };
  const compare = (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? ''), 'es', { numeric: true });
  const layers = useMemo(() => {
    const value: Record<Column, (l: CatalogLayer) => unknown> = { name: l => english ? l.en : l.es, kind: l => l.kind, time: l => times[l.id] ?? l.time, source: l => l.source, south: l => l.south ?? l.records ?? 0, bytes: l => l.bytes ?? 0 };
    const q = plain(query), list = catalog.layers.filter(l => plain(`${l.es} ${l.en} ${l.source} ${l.kind} ${l.file} ${l.sha256}`).includes(q));
    return open ? list : [...list].sort((a, b) => sort[1] * compare(value[sort[0] as Column](a), value[sort[0] as Column](b)));
  }, [catalog, query, sort, times, english, open]);
  const fields = open?.fields?.filter(f => !f.startsWith('_')) ?? (data ? Object.keys(data.rows[0]?.props ?? {}) : []);
  const rows = useMemo(() => {
    if (!data) return [];
    const q = plain(query); let list = q ? data.rows.filter(r => plain(Object.values(r.props).join(' ')).includes(q)) : data.rows;
    if (sort[0]) list = [...list].sort((a, b) => sort[1] * compare(a.props[sort[0]], b.props[sort[0]]));
    return list;
  }, [data, query, sort]);
  const head = (key: string, text: string) => <th key={key} aria-sort={sort[0] === key ? (sort[1] === 1 ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => by(key)}>{text}{sort[0] === key ? (sort[1] === 1 ? ' ↑' : ' ↓') : ''}</button></th>;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const noTable = open && ['tracer', 'animals', 'satellites', 'vessels'].includes(open.how) || open?.id === 'wind_arrows';
  return <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Datos y procedencia', 'Data and sources')} className="living-data">
    <header>
      {open && <button type="button" onClick={() => go(null)}>← {t('Todas las capas', 'All layers')}</button>}
      <h2>{open ? name(open) : t('Datos y procedencia', 'Data and sources')}</h2>
      <input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder={open ? t('Buscar en los registros', 'Search records') : t('Filtrar capas', 'Filter layers')} aria-label={t('Buscar', 'Search')} />
      <button type="button" onClick={close} aria-label={t('Cerrar', 'Close')}>×</button>
    </header>
    {open && <div className="living-facts">
      <p>{[english ? KIND_EN[open.kind] : open.kind, open.source, formatTime(times[open.id] ?? open.time), open.license].filter(Boolean).join(' · ')}</p>
      {open.note && <p>{open.note}</p>}{open.method && <p>{open.method}</p>}
      {open.min !== undefined && <p>{t('Rango real', 'Real range')}: {showValue('', open.min)} {t('a', 'to')} {showValue('', open.max)} {open.unit}</p>}
      {open.sha256 && <p>SHA-256 <code>{open.sha256}</code></p>}
      <p>{open.file && <a href={DATA + open.file} target="_blank" rel="noreferrer">{t('Abrir archivo', 'Open file')} ({open.file})</a>}{open.reference?.startsWith('https://') && <> · <a href={open.reference} target="_blank" rel="noreferrer">{t('Fuente original', 'Original source')}</a></>}</p>
    </div>}
    <div className="living-table">
      {!open ? <>
        <table><thead><tr>{head('name', t('Capa', 'Layer'))}{head('kind', t('Tipo', 'Type'))}{head('time', t('Fecha (UTC)', 'Date (UTC)'))}{head('source', t('Fuente', 'Source'))}<th>{t('Resolución', 'Resolution')}</th><th>{t('Rango y unidad', 'Range and unit')}</th>{head('south', t('Registros al sur de 50° S', 'Records south of 50° S'))}{head('bytes', 'KB')}<th>SHA-256</th></tr></thead>
          <tbody>{layers.map(l => <tr key={l.id}><td><button type="button" onClick={() => go(l)}>{name(l)}</button></td><td>{english ? KIND_EN[l.kind] : l.kind}</td><td>{formatTime(times[l.id] ?? l.time) || (l.live ? t('en vivo', 'live') : '—')}</td><td>{l.source ?? '—'}</td>
            <td>{l.resolution ?? (l.cell_deg ? `${l.cell_deg[0]}° × ${l.cell_deg[1]}°` : l.cell_km ? `${l.cell_km} km` : '—')}</td><td>{l.min !== undefined ? `${formatNumber(l.min, english)} – ${formatNumber(l.max!, english)} ${l.unit ?? ''}` : l.unit ?? '—'}</td>
            <td>{l.south ?? l.records ?? '—'}</td><td>{l.bytes ? Math.round(l.bytes / 1024) : '—'}</td><td>{l.sha256 ? <code title={l.sha256}>{l.sha256.slice(0, 12)}…</code> : '—'}</td></tr>)}</tbody></table>
        <h3>{t('Archivos que no se dibujan, y por qué', 'Files that are not drawn, and why')}</h3>
        <table><thead><tr><th>{t('Archivo', 'File')}</th><th>{t('Estado', 'Status')}</th><th>{t('Motivo', 'Reason')}</th><th>{t('Registros', 'Records')}</th></tr></thead>
          <tbody>{catalog.not_drawn.filter(d => plain(`${d.id} ${d.status} ${d.why}`).includes(plain(query))).map(d => <tr key={d.id}><td>{d.id}</td><td>{d.status}</td><td>{d.why}</td><td>{d.records}</td></tr>)}</tbody></table>
      </> : noTable ? <p className="living-facts">{t('Esta capa se calcula o se mueve en el mapa. Toca cualquier objeto para ver sus datos, o abre el archivo original.', 'This layer is computed or moves on the map. Tap any object to see its data, or open the original file.')}</p>
        : !data ? <p className="living-facts" role="status">{t('Cargando registros…', 'Loading records…')}</p> : <>
          <table><thead><tr><th>{t('Mapa', 'Map')}</th>{fields.map(f => head(f, showKey(f)))}<th>lat</th><th>lon</th></tr></thead>
            <tbody>{rows.slice(page * PAGE, (page + 1) * PAGE).map((r, i) => <tr key={page * PAGE + i}><td><button type="button" onClick={() => show({ layer: open, title: rowName(open, r.props, english), props: r.props, at: [r.lon, r.lat] }, r.x, r.y)}>{t('Ver', 'View')}</button></td>
              {fields.map(f => { const v = r.props[f]; return <td key={f}>{typeof v === 'string' && v.startsWith('https://') ? <a href={v} target="_blank" rel="noreferrer">{t('enlace', 'link')}</a> : showValue(f, v)}</td>; })}<td>{r.lat.toFixed(4)}</td><td>{r.lon.toFixed(4)}</td></tr>)}</tbody></table></>}
    </div>
    {open && data && !noTable && <footer><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>← {t('Anterior', 'Previous')}</button>
      <span>{t('Página', 'Page')} {page + 1} {t('de', 'of')} {pages} · {rows.length.toLocaleString(english ? 'en' : 'es-CO')} {t('registros', 'records')}</span><button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>{t('Siguiente', 'Next')} →</button></footer>}
  </section>;
}
