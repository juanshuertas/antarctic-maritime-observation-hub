import { useEffect, useMemo, useState } from 'react';
import {
  observationDataPath, observationStatuses, readObservationPoints, selectObservationPoints, stationCameras,
  type ObservationFilter, type ObservationPoint,
} from '../lib/olea-observation-atlas';

const favoritesKey = 'olea-observation-atlas-favorites-v1';
const filters: [ObservationFilter, string][] = [
  ['catalog', 'Catálogo'], ['cameras', 'Cámaras'], ['evidence', 'Evidencia'], ['favorites', 'Favoritos'],
];
const button = 'rounded-lg border border-sky-400/30 px-3 py-1.5 text-xs font-medium hover:bg-sky-400/15 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-cyan-200';
function loadFavorites(): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(favoritesKey) ?? '[]');
    return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string') : [];
  } catch { return []; }
}
function sourceLink(url: unknown): string | undefined {
  return typeof url === 'string' && url.startsWith('https://') ? url : undefined;
}

export default function PolarObservationAtlas({ onClose, onLocate }: {
  onClose: () => void;
  onLocate: (coordinates: [number, number]) => void;
}) {
  const [points, setPoints] = useState<ObservationPoint[]>([]);
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<ObservationFilter>('cameras');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [favorites, setFavorites] = useState(loadFavorites);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${observationDataPath}`, { signal: ac.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => { if (!ac.signal.aborted) { setPoints(readObservationPoints(data)); setState('loaded'); } })
      .catch(() => { if (!ac.signal.aborted) setState('failed'); });
    return () => ac.abort();
  }, [retry]);

  const filtered = useMemo(
    () => selectObservationPoints(points, filter, query, new Set(favorites)), [points, filter, query, favorites],
  );
  const index = Math.max(0, filtered.findIndex((p) => p.id === selectedId));
  const point = filtered[index];
  const camera = point && Object.hasOwn(stationCameras, point.id) ? stationCameras[point.id] : undefined;
  const source = sourceLink(point?.source_url);
  const starred = !!point && favorites.includes(point.id);

  function toggleFavorite(id: string) {
    const value = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    setFavorites(value);
    try { localStorage.setItem(favoritesKey, JSON.stringify(value)); } catch { /* local storage may be disabled */ }
  }

  return (
    <aside id="olea-observation-atlas" aria-label="Atlas de observación polar"
      className="absolute bottom-[130px] right-3 z-[230] max-h-[min(60dvh,36rem)] w-96 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-cyan-400/35 bg-[#071622] p-4 text-slate-100 shadow-2xl md:bottom-[74px]">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div><p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">OLEA · Observatorio</p>
          <h2 className="text-lg font-semibold">Atlas de observación</h2></div>
        <button type="button" className={button} onClick={onClose} aria-label="Cerrar atlas">Cerrar</button>
      </header>
      {state === 'loading' && <p role="status" className="text-sm">Cargando catálogo…</p>}
      {state === 'failed' && <div role="alert" className="space-y-2 text-sm"><p>No se pudo abrir el catálogo de OLEA.</p>
        <button type="button" className={button} onClick={() => { setState('loading'); setRetry((v) => v + 1); }}>Reintentar</button></div>}
      {state === 'loaded' && <>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar observaciones">
          {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id}
            className={`${button} ${filter === id ? 'bg-cyan-300/20 text-cyan-100' : ''}`}
            onClick={() => { setFilter(id); setSelectedId(''); }}>{label}</button>)}
        </div>
        <label className="mt-3 block text-xs text-slate-300">Buscar en el filtro activo
          <input value={query} onChange={(e) => { setQuery(e.target.value); setSelectedId(''); }}
            placeholder="Ej. Davis, Neumayer, Cámara"
            className="mt-1 block w-full rounded-lg border border-slate-500 bg-slate-950 px-3 py-2 text-sm text-white" />
        </label>
        {!point ? <p role="status" className="mt-4 text-sm text-slate-300">
          {filter === 'favorites' && !query ? 'Guarda una ficha con la estrella para verla aquí.' : 'No hay coincidencias en este filtro.'}
        </p> : <>
          <div className="my-3 flex items-center justify-between gap-2">
            <button type="button" className={button} disabled={index === 0} aria-label="Ficha anterior"
              onClick={() => setSelectedId(filtered[index - 1].id)}>‹</button>
            <p aria-live="polite" className="text-xs text-slate-300">{index + 1} / {filtered.length}</p>
            <button type="button" className={button} disabled={index + 1 >= filtered.length} aria-label="Ficha siguiente"
              onClick={() => setSelectedId(filtered[index + 1].id)}>›</button>
          </div>
          <article className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/70 p-3">
            <div className="flex justify-between gap-2">
              <h3 className="font-semibold">{point.name}</h3>
              <button type="button" aria-pressed={starred} aria-label={starred ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                className={`${button} text-amber-200`} onClick={() => toggleFavorite(point.id)}>{starred ? '★' : '☆'}</button>
            </div>
            <p className="text-xs font-medium text-cyan-200">{observationStatuses[point.review_status ?? ''] ?? 'Referencia del catálogo'}</p>
            {point.description && <p className="text-xs leading-relaxed text-slate-300">{point.description}</p>}
            {point.audit_date && <p className="text-xs text-slate-400">Revisión del catálogo: {point.audit_date}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} onClick={() => onLocate(point.coordinates)}>Centrar en mapa</button>
              {camera && <a href={camera.url} target="_blank" rel="noreferrer" className={`${button} text-cyan-200`}>Abrir webcam oficial ↗</a>}
              {source && <a href={source} target="_blank" rel="noreferrer" className={`${button} text-cyan-200`}>Fuente de datos ↗</a>}
            </div>
            {camera && <p className="text-xs text-slate-400">Cámara de {camera.provider}. La hora y disponibilidad se consultan en la fuente.</p>}
          </article>
        </>}
        <p className="mt-3 text-xs leading-relaxed text-slate-400">Los puntos del catálogo no son coordenadas de cámara. Las cámaras se abren en sus portales; el Atlas no retransmite ni archiva imágenes.</p>
      </>}
    </aside>
  );
}
