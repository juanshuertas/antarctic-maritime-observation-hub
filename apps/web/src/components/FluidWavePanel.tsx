// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Panel «Fluidos / Oleaje»: ficha de Hs/Tp/dirección a partir del espectro TMA/JONSWAP real
// (apps/web/src/lib/fluids/ocean-wave-spectrum.ts), con viento de Open-Meteo (modelo) o preajustes
// y controles MANUAL. No dibuja todavía una superficie de oleaje FFT sobre el mapa ni acopla
// la deriva local del ROV: eso queda pendiente (ver AGENT_SYNC_STATE.md, «Fluidos / oleaje FFT»).
import { useEffect, useMemo, useState } from 'react';
import { fetchLiveWind } from '../lib/fluids/open-meteo-wind';
import { waveSummary, WAVE_PRESETS, type OceanStateLabel } from '../lib/fluids/ocean-wave-spectrum';

interface ReferencePoint { key: string; label_es: string; label_en: string; lat: number; lon: number }
const REFERENCE_POINTS: ReferencePoint[] = [
  { key: 'drake', label_es: 'Paso Drake', label_en: 'Drake Passage', lat: -58.5, lon: -65.0 },
  { key: 'mcmurdo', label_es: 'Mar de Ross (McMurdo)', label_en: 'Ross Sea (McMurdo)', lat: -76.5, lon: 168.0 },
  { key: 'weddell', label_es: 'Mar de Weddell', label_en: 'Weddell Sea', lat: -65.0, lon: -45.0 },
  { key: 'bellingshausen', label_es: 'Mar de Bellingshausen', label_en: 'Bellingshausen Sea', lat: -70.0, lon: -85.0 },
];

function round1(x: number): string { return x.toFixed(1); }

export default function FluidWavePanel({ english }: { english: boolean }) {
  const [point, setPoint] = useState<ReferencePoint>(REFERENCE_POINTS[0]);
  const [syncLive, setSyncLive] = useState(true);
  const [liveWind, setLiveWind] = useState<{ speedMs: number; directionDeg: number; validAt: string } | null>(null);
  const [liveFailed, setLiveFailed] = useState(false);
  const [manualWindSpeed, setManualWindSpeed] = useState(10);
  const [manualWindDir, setManualWindDir] = useState(270);
  const [fetchKm, setFetchKm] = useState(400);
  const [depthM, setDepthM] = useState(2000);
  const [iceFraction, setIceFraction] = useState(0);
  const [spread, setSpread] = useState(1);
  const [swell, setSwell] = useState(0);
  const [detail, setDetail] = useState(1);

  useEffect(() => {
    if (!syncLive) return;
    const abort = new AbortController();
    setLiveFailed(false);
    setLiveWind(null);
    fetchLiveWind(point.lat, point.lon, abort.signal)
      .then(wind => { if (!abort.signal.aborted) setLiveWind(wind); })
      .catch(() => { if (!abort.signal.aborted) { setLiveWind(null); setLiveFailed(true); } });
    return () => abort.abort();
  }, [syncLive, point]);

  const wind = syncLive ? liveWind : null;
  const manual = !syncLive || liveFailed;
  const windSpeed = wind?.speedMs ?? manualWindSpeed;
  const windDir = wind?.directionDeg ?? manualWindDir;
  // Open-Meteo entrega un modelo, no una medición; fetch, profundidad y hielo siempre los pone el usuario.
  const stateLabel: OceanStateLabel = wind ? 'MODEL' : 'MANUAL';

  const summary = useMemo(() => waveSummary({
    windSpeed, fetch: fetchKm * 1000, depth: depthM, iceFraction, spread, swell, detail,
  }), [windSpeed, fetchKm, depthM, iceFraction, spread, swell, detail]);

  const applyPreset = (key: string) => {
    const preset = WAVE_PRESETS[key];
    if (!preset) return;
    setSyncLive(false);
    setManualWindSpeed(preset.windSpeed);
    setFetchKm(preset.fetch / 1000);
    setDepthM(preset.depth);
    setIceFraction(preset.iceFraction);
  };

  return <div className="pl-3 space-y-1" data-testid="fluid-wave-panel">
    <label className="block py-1">{english ? 'Reference point' : 'Punto de referencia'}{' '}
      <select value={point.key} onChange={e => setPoint(REFERENCE_POINTS.find(p => p.key === e.target.value) ?? REFERENCE_POINTS[0])}>
        {REFERENCE_POINTS.map(p => <option key={p.key} value={p.key}>{english ? p.label_en : p.label_es}</option>)}
      </select>
    </label>
    <div className="ocean-row" style={{ flexWrap: 'wrap' }} role="group" aria-label={english ? 'Presets' : 'Preajustes'}>
      {Object.entries(WAVE_PRESETS).map(([key, preset]) => (
        <button key={key} type="button" onClick={() => applyPreset(key)}>
          {english ? preset.label_en : preset.label_es}
        </button>
      ))}
      <button type="button" aria-pressed={syncLive} onClick={() => setSyncLive(true)}>
        {english ? 'Synced with Open-Meteo' : 'Sincronizado con Open-Meteo'}
      </button>
    </div>
    {manual && <>
      <label className="block py-1">{english ? 'Wind speed (m/s)' : 'Rapidez del viento (m/s)'}{' '}
        <input type="range" min="0" max="35" step="0.5" value={manualWindSpeed} onChange={e => setManualWindSpeed(Number(e.target.value))} /> {round1(manualWindSpeed)}
      </label>
      <label className="block py-1">{english ? 'Wind direction (°)' : 'Dirección del viento (°)'}{' '}
        <input type="range" min="0" max="359" value={manualWindDir} onChange={e => setManualWindDir(Number(e.target.value))} /> {manualWindDir}°
      </label>
    </>}
    <label className="block py-1">{english ? 'Fetch (km)' : 'Fetch (km)'}{' '}
      <input type="range" min="10" max="1000" step="10" value={fetchKm} onChange={e => setFetchKm(Number(e.target.value))} /> {fetchKm}
    </label>
    <label className="block py-1">{english ? 'Depth override (m)' : 'Profundidad manual (m)'}{' '}
      <input type="range" min="0.5" max="5000" step="0.5" value={depthM} onChange={e => setDepthM(Number(e.target.value))} /> {Math.round(depthM)}
    </label>
    <label className="block py-1">{english ? 'Sea-ice concentration' : 'Concentración de hielo marino'}{' '}
      <input type="range" min="0" max="1" step="0.01" value={iceFraction} onChange={e => setIceFraction(Number(e.target.value))} /> {Math.round(iceFraction * 100)}%
    </label>
    <label className="block py-1">{english ? 'Spread (μ)' : 'Reparto (μ)'}{' '}
      <input type="range" min="0" max="1" step="0.05" value={spread} onChange={e => setSpread(Number(e.target.value))} /> {spread.toFixed(2)}
    </label>
    <label className="block py-1">{english ? 'Swell (ξ)' : 'Mar de fondo (ξ)'}{' '}
      <input type="range" min="0" max="1" step="0.05" value={swell} onChange={e => setSwell(Number(e.target.value))} /> {swell.toFixed(2)}
    </label>
    <label className="block py-1">{english ? 'Detail (δ)' : 'Detalle (δ)'}{' '}
      <input type="range" min="0" max="1" step="0.05" value={detail} onChange={e => setDetail(Number(e.target.value))} /> {detail.toFixed(2)}
    </label>
    <div className="ocean-flow-legend" data-testid="fluid-wave-legend">
      <strong>{syncLive && !wind && !liveFailed ? (english ? 'LOADING WIND' : 'CARGANDO VIENTO') : english ? stateLabel : { MODEL: 'MODELO', MANUAL: 'MANUAL' }[stateLabel as 'MODEL' | 'MANUAL']}</strong>{' · '}
      {wind ? `${english ? 'Open-Meteo wind' : 'Viento de Open-Meteo'} ${round1(wind.speedMs)} m/s, ${wind.validAt.slice(0, 16).replace('T', ' ')} UTC` : (english ? 'Manual wind' : 'Viento manual')}
      {english ? ' + manual fetch, depth and ice' : ' + fetch, profundidad y hielo manuales'} → TMA Hs {round1(summary.hs)} m / Tp {round1(summary.tp)} s / {english ? 'wind from' : 'viento desde'} {Math.round(windDir)}°
      {iceFraction > 0 && <> · {english ? `ice damping ${Math.round(iceFraction * 100)}%` : `amortiguado por hielo ${Math.round(iceFraction * 100)}%`}</>}
    </div>
    {syncLive && liveFailed && <small className="block">
      {english ? 'Open-Meteo wind unavailable right now; the manual wind controls are in use.' : 'Viento de Open-Meteo no disponible ahora; se usan los controles manuales.'}
    </small>}
    <small className="block">
      {english
        ? 'TMA/JONSWAP spectrum with sea-ice damping, reimplemented from public equations (Hasselmann et al. 1973/1980, Bouws et al. 1985, Horvath 2015). This gives a rough estimate of significant wave height and peak period; it does not yet render an FFT wave surface, foam, spray or caustics on the map, and it is not coupled to the ROV simulator — see AGENT_SYNC_STATE.md.'
        : 'Espectro TMA/JONSWAP con amortiguación por hielo marino, reimplementado a partir de ecuaciones públicas (Hasselmann et al. 1973/1980, Bouws et al. 1985, Horvath 2015). Estima la altura significativa y el periodo de pico; no es un pronóstico de oleaje; todavía no dibuja una superficie de oleaje FFT, espuma, salpicadura ni cáusticas en el mapa, ni está acoplado al simulador del ROV — ver AGENT_SYNC_STATE.md.'}
    </small>
  </div>;
}
