// SPDX-License-Identifier: AGPL-3.0-or-later
// «Oleaje»: el mar en un punto, calculado con el espectro TMA y una FFT en la GPU. Es una simulación
// física a partir del viento del punto; no es una observación ni un pronóstico.
import { useEffect, useMemo, useRef, useState } from 'react';
import './one-ocean.css';
import { OceanRenderer } from '../lib/fluids/ocean-fft';
import { peakAngularFrequency, waveSummary, wavenumberFromOmega, WAVE_PRESETS } from '../lib/fluids/ocean-wave-spectrum';
import { fetchLiveWind } from '../lib/fluids/open-meteo-wind';
import { loadFrozenWind, sampleFrozenWind } from '../lib/olea-frozen-gfs-preview';
import { formatNumber } from '../lib/living/catalog';

type Wind = { speed: number; from: number; label: string } | null;

export default function OceanWaves({ english, lon, lat, onClose }: { english: boolean; lon: number; lat: number; onClose: () => void }) {
  const t = (es: string, en: string) => (english ? en : es);
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLElement>(null), renderer = useRef<OceanRenderer | null>(null);
  const [wind, setWind] = useState<Wind>(null), [manual, setManual] = useState<{ speed: number; from: number } | null>(null), [note, setNote] = useState('');
  const [fetchKm, setFetchKm] = useState(400), [depth, setDepth] = useState<number | null>(null), [ice, setIce] = useState(0), [failed, setFailed] = useState(false), [ready, setReady] = useState(false);
  const still = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches), [paused, setPaused] = useState(still.current);
  const run = useRef(!paused); run.current = !paused;
  const view = useRef({ yaw: .35, pitch: -.1, height: 9 });
  const speed = manual?.speed ?? wind?.speed ?? 0, from = manual?.from ?? wind?.from ?? 270, deep = Math.max(1, depth ?? 3000);

  useEffect(() => {
    const abort = new AbortController();
    box.current?.focus();
    fetchLiveWind(lat, lon, abort.signal).then(w => setWind({ speed: w.speedMs, from: w.directionDeg, label: `Open-Meteo · ${w.validAt.slice(0, 16).replace('T', ' ')} UTC` })).catch(async () => {
      if (abort.signal.aborted) return;
      await loadFrozenWind().catch(() => {});
      const w = sampleFrozenWind(lon, lat);
      if (abort.signal.aborted) return;
      if (w) setWind({ speed: w.speed_ms, from: (Math.atan2(-w.u, -w.v) * 180 / Math.PI + 360) % 360, label: 'NOAA GFS archivado · 2026-12-18 12:00 UTC' });
      else { setManual({ speed: 12, from: 270 }); setNote(t('No hay viento disponible para este punto. Ajusta el valor a mano.', 'No wind available for this point. Set it by hand.')); }
    });
    import('../lib/world-polar-twin').then(m => m.loadIbcsoElevation()).then(sample => { const z = sample(lon, lat); if (!abort.signal.aborted && z !== undefined && z < 0) setDepth(-z); }).catch(() => {});
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key);
    return () => { abort.abort(); window.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lon, lat]);

  const params = useMemo(() => ({ windSpeed: speed, fetch: fetchKm * 1000, depth: deep, iceFraction: ice, spread: 1, swell: .3, detail: 1 }), [speed, fetchKm, deep, ice]);
  const summary = useMemo(() => waveSummary(params), [params]);

  useEffect(() => {
    const c = canvas.current!; let frame = 0, last = performance.now(), ocean: OceanRenderer;
    try { ocean = new OceanRenderer(c, window.innerWidth < 768 ? 128 : 256); } catch { setFailed(true); return; }
    renderer.current = ocean; setReady(true);
    const fitTo = () => { const d = Math.min(window.devicePixelRatio || 1, 1.5), b = c.getBoundingClientRect(); c.width = b.width * d; c.height = b.height * d; };
    const observer = new ResizeObserver(fitTo); observer.observe(c); fitTo();
    let first = 3;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw); const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (document.hidden || !ocean.hs) return;
      if (run.current || first > 0) { ocean.step(dt, 1.05); first--; }
      ocean.draw(view.current);
    };
    frame = requestAnimationFrame(draw);
    let drag: [number, number] | null = null;
    const down = (e: PointerEvent) => { drag = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!drag) return; const v = view.current; v.yaw -= (e.clientX - drag[0]) * .004; v.pitch = Math.max(-1.2, Math.min(.35, v.pitch + (e.clientY - drag[1]) * .003)); drag = [e.clientX, e.clientY]; };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); view.current.height = Math.max(3, Math.min(400, view.current.height * Math.exp(e.deltaY * .001))); };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('wheel', wheel, { passive: false });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); ocean.dispose(); renderer.current = null; };
  }, []);
  useEffect(() => {
    if (!ready || !speed) return;
    const id = setTimeout(() => {
      view.current.height = Math.max(view.current.height, summary.hs * 1.4 + 2);
      // El oleaje va hacia donde sopla el viento. En la escena, norte = -z y este = +x.
      const to = (from + 180) * Math.PI / 180;
      renderer.current?.setSea({ ...params, heading: Math.atan2(-Math.cos(to), Math.sin(to)) }, wavenumberFromOmega(peakAngularFrequency(params.windSpeed, params.fetch), params.depth));
    }, 120);
    return () => clearTimeout(id);
  }, [ready, params, from, speed, summary.hs]);

  const n = (v: number) => formatNumber(Math.round(v * 10) / 10, english);
  const slider = (label: string, value: number, min: number, max: number, step: number, unit: string, set: (v: number) => void) => <label className="block py-1">{label}: <strong>{n(value)} {unit}</strong>
    <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} /></label>;
  return <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Oleaje', 'Waves')} className="ocean-waves" data-testid="ocean-waves">
    <canvas ref={canvas} aria-label={t('Superficie del mar simulada. Arrastra para mirar alrededor.', 'Simulated sea surface. Drag to look around.')} role="img" />
    {failed && <p role="alert" className="living-alert">{t('Este equipo no puede dibujar el oleaje. Las cifras sí son válidas.', 'This device cannot draw the waves. The figures are still valid.')}</p>}
    <button type="button" className="ocean-waves-close ocean-glass" onClick={onClose}>{t('Volver al mapa', 'Back to map')}</button>
    <div className="ocean-glass ocean-waves-panel">
      <h2>{t('Oleaje', 'Waves')} · {n(-lat)}° S, {n(Math.abs(lon))}° {lon < 0 ? t('O', 'W') : 'E'}</h2>
      <dl><div><dt>{t('Altura significativa', 'Significant height')}</dt><dd>{n(summary.hs)} m</dd></div><div><dt>{t('Periodo de pico', 'Peak period')}</dt><dd>{n(summary.tp)} s</dd></div>
        <div><dt>{t('Viento', 'Wind')}</dt><dd>{speed ? `${n(speed)} m/s ${t('desde', 'from')} ${Math.round(from)}°` : t('cargando…', 'loading…')}<small>{manual ? t('puesto a mano', 'set by hand') : wind?.label}</small></dd></div>
        <div><dt>{t('Fondo', 'Depth')}</dt><dd>{n(deep)} m<small>{depth ? 'IBCSO v2' : t('supuesto', 'assumed')}</small></dd></div></dl>
      {note && <p>{note}</p>}
      <p><strong>{t('Simulación física, no observación ni pronóstico.', 'Physical simulation, not an observation or forecast.')}</strong> {t('El alcance del viento y el hielo los eliges tú.', 'You choose wind fetch and ice.')}</p>
      <details><summary>{t('Ajustar', 'Adjust')}</summary>
        <div className="living-buttons">{Object.entries(WAVE_PRESETS).map(([k, p]) => <button key={k} type="button" onClick={() => { setManual({ speed: p.windSpeed, from }); setFetchKm(p.fetch / 1000); setIce(p.iceFraction); }}>{english ? p.label_en : p.label_es}</button>)}
          {manual && wind && <button type="button" onClick={() => { setManual(null); setIce(0); }}>{t('Usar el viento del punto', 'Use the point’s wind')}</button>}</div>
        {slider(t('Viento', 'Wind'), speed, 1, 35, .5, 'm/s', v => setManual({ speed: v, from }))}
        {slider(t('Viento desde', 'Wind from'), from, 0, 359, 1, '°', v => setManual({ speed: speed || 12, from: v }))}
        {slider(t('Alcance del viento sobre el agua', 'Wind fetch'), fetchKm, 10, 1000, 10, 'km', setFetchKm)}
        {slider(t('Hielo marino', 'Sea ice'), ice * 100, 0, 100, 1, '%', v => setIce(v / 100))}
      </details>
      <div className="living-buttons"><button type="button" aria-pressed={paused} onClick={() => setPaused(p => !p)}>{paused ? t('Reproducir', 'Play') : t('Pausar', 'Pause')}</button></div>
      <small>{t('Espectro TMA y cascadas FFT, según', 'TMA spectrum and FFT cascades, after')} <a href="https://github.com/2Retr0/GodotOceanWaves" target="_blank" rel="noreferrer">GodotOceanWaves</a> (MIT).</small>
    </div>
  </section>;
}
