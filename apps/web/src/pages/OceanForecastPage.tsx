// OLEA · Pronóstico oceánico y monitoreo (océano Austral).
// Lee los productos que publica .github/workflows/ocean-forecasts.yml en data/live/ocean/.
// Nada se completa en el cliente: si un producto falta o una fuente cayó, se dice.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

const BASE = `${import.meta.env.BASE_URL}data/live/ocean/`;

type Json = Record<string, any>;

async function load(name: string): Promise<Json | null> {
  try {
    const r = await fetch(BASE + name, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v.toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d }));
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'UTC', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' UTC' : '—');
const METHOD_ES: Record<string, string> = {
  ml: 'ML', damped_persistence: 'persistencia amortiguada', persistence: 'persistencia', climatology: 'climatología',
  persistence_plus_barometer: 'persistencia + barómetro', inverse_barometer: 'barómetro invertido', tide_only: 'solo marea',
};
const methodEs = (m?: string) => (m ? m.split('+').map(x => METHOD_ES[x] ?? x).join(' + ') : '—');

function Section({ id, title, generated, children }: { id: string; title: string; generated?: string; children: React.ReactNode }) {
  return <section id={id} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <span className="text-xs text-slate-400">Generado {when(generated)}</span>
    </header>
    {children}
  </section>;
}

function Missing({ what }: { what: string }) {
  return <p className="text-sm text-amber-300" role="status">{what}: producto aún no publicado o fuente no disponible.</p>;
}

/** Nivel del mar: observado (72 h) + pronóstico con banda p10–p90, en un SVG simple. */
function LevelChart({ gauge }: { gauge: Json }) {
  const obs: Json[] = gauge.observed_last_72h ?? [];
  const fc: Json[] = gauge.forecast ?? [];
  const pts = [...obs.map(o => ({ t: Date.parse(o.time), y: o.level_m })), ...fc.flatMap(f => [
    { t: Date.parse(f.time), y: f.p10_m ?? f.level_m }, { t: Date.parse(f.time), y: f.p90_m ?? f.level_m }])];
  if (!pts.length) return null;
  const w = 560, h = 150, pad = 26;
  const t0 = Math.min(...pts.map(p => p.t)), t1 = Math.max(...pts.map(p => p.t));
  const y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const x = (t: number) => pad + (t - t0) / Math.max(1, t1 - t0) * (w - 2 * pad);
  const y = (v: number) => h - pad - (v - y0) / Math.max(1e-6, y1 - y0) * (h - 2 * pad);
  const line = (rows: { t: number; y: number }[]) => rows.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const band = fc.length ? line(fc.map(f => ({ t: Date.parse(f.time), y: f.p90_m ?? f.level_m }))) + 'L' +
    fc.slice().reverse().map(f => `${x(Date.parse(f.time)).toFixed(1)},${y(f.p10_m ?? f.level_m).toFixed(1)}`).join('L') + 'Z' : '';
  const now = fc.length ? Date.parse(fc[0].time) : t1;
  return <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={`Nivel del mar en ${gauge.name}`}>
    <line x1={x(now)} x2={x(now)} y1={pad / 2} y2={h - pad} stroke="#475569" strokeDasharray="3 3" />
    {band && <path d={band} fill="#38bdf833" stroke="none" />}
    {obs.length > 1 && <path d={line(obs.map(o => ({ t: Date.parse(o.time), y: o.level_m })))} fill="none" stroke="#e2e8f0" strokeWidth={1.5} />}
    {fc.length > 1 && <path d={line(fc.map(f => ({ t: Date.parse(f.time), y: f.level_m })))} fill="none" stroke="#38bdf8" strokeWidth={2} />}
    {fc.length > 1 && <path d={line(fc.map(f => ({ t: Date.parse(f.time), y: f.tide_m })))} fill="none" stroke="#a78bfa" strokeWidth={1} strokeDasharray="4 3" />}
    <text x={pad} y={12} fill="#94a3b8" fontSize={10}>{fmt(y1, 2)} m</text>
    <text x={pad} y={h - 8} fill="#94a3b8" fontSize={10}>{fmt(y0, 2)} m</text>
    <text x={x(now) + 4} y={12} fill="#94a3b8" fontSize={10}>ahora</text>
  </svg>;
}

/** Mapa polar simple (estereográfica sur) de oleaje del paso seleccionado. */
function WaveMap({ grid, step }: { grid: Json; step: number }) {
  const size = 320, c = size / 2, scale = c / 52;
  const xy = (lon: number, lat: number): [number, number] => {
    const r = (90 + lat) * scale, a = lon * Math.PI / 180;
    return [c + r * Math.sin(a), c + r * Math.cos(a)];
  };
  const color = (hs: number | null) => hs === null ? 'transparent' : hs >= 9 ? '#be123c' : hs >= 6 ? '#f97316' : hs >= 4 ? '#facc15' : hs >= 2.5 ? '#38bdf8' : '#1e3a8a';
  return <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-auto w-full max-w-sm" role="img" aria-label="Altura significativa de ola, océano Austral">
    <circle cx={c} cy={c} r={(90 - 45) * scale + 4} fill="#020617" stroke="#1e293b" />
    {[60, 70].map(lat => <circle key={lat} cx={c} cy={c} r={(90 - lat) * scale} fill="none" stroke="#1e293b" strokeDasharray="2 3" />)}
    {(grid.cells as Json[]).map((cell, i) => {
      const [px, py] = xy(cell.lon, cell.lat);
      return <circle key={i} cx={px} cy={py} r={4.2} fill={color(cell.hs_m[step])}><title>{`${cell.lat}°, ${cell.lon}° · Hs ${fmt(cell.hs_m[step])} m · viento ${fmt(cell.wind_kn[step], 0)} kn`}</title></circle>;
    })}
    <circle cx={c} cy={c} r={(90 - 63) * scale * 0.2} fill="#cbd5e1" opacity={0.15} />
  </svg>;
}

export default function OceanForecastPage() {
  const [d, setD] = useState<Record<string, Json | null>>({});
  const [step, setStep] = useState(0);
  useEffect(() => {
    let alive = true;
    Promise.all(['index.json', 'navigation_forecast.json', 'navigation_grid.json', 'sea_level_forecast.json',
      'sea_ice_forecast.json', 'cameras.json', 'open_media.json'].map(n => load(n).then(v => [n, v] as const)))
      .then(rows => { if (alive) setD(Object.fromEntries(rows)); });
    return () => { alive = false; };
  }, []);
  const nav = d['navigation_forecast.json'], grid = d['navigation_grid.json'], sl = d['sea_level_forecast.json'];
  const ice = d['sea_ice_forecast.json'], cams = d['cameras.json'], media = d['open_media.json'], index = d['index.json'];
  const loading = Object.keys(d).length === 0;
  const openWindows = useMemo(() => (nav?.drake?.windows ?? []).filter((w: Json) => w.complete === true && (w.max_hs_m ?? 99) < 4 && (w.max_wind_kn ?? 99) < 34), [nav]);

  return <main className="mx-auto max-w-5xl space-y-5 p-4 text-slate-200" data-testid="ocean-forecast-page">
    <header className="space-y-1">
      <Link to="/observatory" className="text-sm text-sky-300">← Observatorio</Link>
      <h1 className="text-2xl font-bold text-white">Pronóstico oceánico y monitoreo · océano Austral</h1>
      <p className="text-sm text-slate-400">Navegación (oleaje, viento, corrientes), nivel del mar y hielo marino con modelos que aprenden de datos reales, más monitoreo de cámaras y fotos con licencia abierta. Cada producto lleva su fuente, su método y su huella SHA-256. No sustituye los partes meteorológicos marinos oficiales.</p>
      {index?.errors && Object.keys(index.errors).length > 0 && <p className="text-sm text-amber-300">Última corrida con fallos en: {Object.keys(index.errors).join(', ')} (se muestra el producto anterior).</p>}
    </header>
    {loading && <p role="status">Cargando productos…</p>}

    {!loading && <Section id="navegacion" title="Navegación · Drake y océano Austral" generated={nav?.generated_utc}>
      {!nav ? <Missing what="Pronóstico de navegación" /> : <>
        <p className="text-sm">{nav.drake.from} → {nav.drake.to}: {nav.drake.distance_nm} mn a {nav.drake.speed_kn} nudos. Peor ola y viento en la ruta para cada salida (escala Douglas de la OMM y Beaufort). {openWindows.length ? `${openWindows.length} salidas con Hs < 4 m y viento < 34 kn.` : 'Ninguna salida con Hs < 4 m y viento < 34 kn en el horizonte.'}</p>
        <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="drake-windows">
          <thead><tr className="text-left text-slate-400"><th>Salida</th><th>Llegada</th><th>Hs máx.</th><th>Mar</th><th>Viento máx.</th><th>Beaufort</th></tr></thead>
          <tbody>{nav.drake.windows.map((w: Json) => <tr key={w.depart_utc} className={(w.max_hs_m ?? 0) >= 6 || (w.max_wind_kn ?? 0) >= 34 ? 'text-orange-300' : ''}>
            <td>{when(w.depart_utc)}</td><td>{when(w.arrive_utc)}</td>{w.complete !== true ? <td colSpan={4}>Cobertura sin confirmar</td> : <><td>{fmt(w.max_hs_m)} m</td><td>{w.wmo_sea_state} · {w.wmo_sea_state_es}</td><td>{fmt(w.max_wind_kn, 0)} kn</td><td>{w.beaufort}</td></>}</tr>)}</tbody>
        </table></div>
        {grid && <div className="grid gap-3 md:grid-cols-2">
          <div><WaveMap grid={grid} step={step} />
            <label className="block text-sm">Paso: {when(grid.times[step])}
              <input type="range" min={0} max={grid.times.length - 1} value={step} onChange={e => setStep(Number(e.target.value))} className="block w-full" aria-label="Paso del pronóstico" /></label>
            <p className="text-xs text-slate-400">Hs: azul &lt; 2,5 m · celeste 2,5–4 · amarillo 4–6 · naranja 6–9 · rojo ≥ 9 m.</p></div>
          <div className="text-sm">{nav.summary.steps[step] && <ul className="space-y-1">
            <li>Celdas oceánicas: {nav.summary.steps[step].cells}</li>
            <li>Ola máxima: {fmt(nav.summary.steps[step].max_hs_m)} m</li>
            <li>Celdas con Hs ≥ 6 m: {fmt(100 * nav.summary.steps[step].share_hs_ge_6m, 1)} %</li>
            <li>Celdas con viento ≥ 34 kn (temporal): {fmt(100 * nav.summary.steps[step].share_gale_ge_34kn, 1)} %</li></ul>}
            <p className="mt-2 text-xs text-slate-400">{nav.sources.waves_currents_sst}; viento: {nav.sources.wind}. {nav.disclaimer}</p></div>
        </div>}
      </>}
    </Section>}

    {!loading && <Section id="nivel-del-mar" title="Nivel del mar · mareógrafos del océano Austral" generated={sl?.generated_utc}>
      {!sl ? <Missing what="Pronóstico de nivel del mar" /> : <>
        <p className="text-xs text-slate-400">Marea armónica (UTide) + residuo meteorológico aprendido con ERA5 y validado en 2024–2026 (años que el modelo no vio). Cada hora usa el método con menor error en esa antelación. Línea blanca: observado IOC; azul: pronóstico; morada: solo marea; banda: 80 %. {sl.datum}.</p>
        <div className="grid gap-4 md:grid-cols-2">{(sl.gauges as Json[]).map(g => <article key={g.key} className="rounded-xl bg-slate-900/70 p-3" data-testid="sea-level-gauge">
          <h3 className="font-semibold text-white">{g.name}</h3>
          {g.status !== 'ok' ? <p className="text-sm text-amber-300">No disponible: {g.reason}</p> : <>
            <LevelChart gauge={g} />
            <p className="text-sm">Máximo 72 h: {fmt(g.peak_72h?.level_m, 2)} m ({when(g.peak_72h?.time)}) · residuo ahora {fmt(g.residual_now_m, 2)} m · método {methodEs(g.method)}</p>
            <p className="text-xs text-slate-400">Error medio en prueba: ML {fmt(100 * g.model.skill_test.ml.mae_m, 1)} cm · solo marea {fmt(100 * g.model.skill_test.tide_only.mae_m, 1)} cm · mejor referencia ({methodEs(g.model.best_baseline)}) {fmt(100 * g.model.skill_test[g.model.best_baseline].mae_m, 1)} cm.</p>
          </>}
        </article>)}</div>
      </>}
    </Section>}

    {!loading && <Section id="hielo-marino" title="Hielo marino · extensión por sector (NSIDC)" generated={ice?.generated_utc}>
      {!ice ? <Missing what="Pronóstico de hielo marino" /> : <>
        <p className="text-xs text-slate-400">{ice.source.name}. Crédito: {ice.source.credit}. Modelo: {ice.method.model}. Entrenado {ice.method.training_years}, evaluado {ice.method.test_years}. El valor publicado usa el método con menor error en prueba; la banda es el 80 %.</p>
        <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="sea-ice-table">
          <thead><tr className="text-left text-slate-400"><th>Sector</th><th>Último ({ice.sectors[0]?.latest_date})</th><th>Anomalía 1991–2020</th>{ice.horizons_days.map((h: number) => <th key={h}>+{h} d</th>)}</tr></thead>
          <tbody>{(ice.sectors as Json[]).map(s => <tr key={s.sector}>
            <td>{s.label_es}</td><td>{fmt(s.latest_extent_mkm2, 2)} M km²</td><td className={s.latest_anomaly_vs_1991_2020_mkm2 < 0 ? 'text-orange-300' : ''}>{fmt(s.latest_anomaly_vs_1991_2020_mkm2, 2)}</td>
            {(s.forecasts as Json[]).map(f => <td key={f.horizon_days} title={`${methodEs(f.method)} · error medio en prueba ${fmt(s.skill[String(f.horizon_days)].mae_mkm2[f.method], 3)} M km²`}>
              {fmt(f.extent_mkm2, 2)} <span className="text-xs text-slate-400">({fmt(f.p10_mkm2, 2)}–{fmt(f.p90_mkm2, 2)}) {f.method === 'ml' ? 'ML' : ''}</span></td>)}</tr>)}</tbody>
        </table></div>
      </>}
    </Section>}

    {!loading && <Section id="camaras" title="Cámaras de bases y buques" generated={cams?.generated_utc}>
      {!cams ? <Missing what="Monitoreo de cámaras" /> : <>
        <p className="text-xs text-slate-400">{cams.method.descriptors}. {cams.method.detection} {cams.method.caveat}</p>
        <div className="grid gap-3 md:grid-cols-2">{(cams.cameras as Json[]).map(c => {
          const det = c.analysis?.detection, desc = c.analysis?.descriptors;
          return <article key={c.key} className="rounded-xl bg-slate-900/70 p-3 text-sm" data-testid="camera-card">
            <h3 className="font-semibold text-white">{c.name} <span className="text-xs text-slate-400">· {c.operator}</span></h3>
            <p>Estado: {c.status}{c.reason ? ` (${c.reason})` : ''}{c.image_time_utc ? ` · imagen ${when(c.image_time_utc)}` : ''}</p>
            {desc && <p className="text-xs">Brillo {fmt(desc.brightness, 2)} · bruma {fmt(desc.haze_index_dark_channel, 2)} · píxeles blancos {fmt(100 * desc.white_pixel_share, 0)} %{desc.dark_frame ? ' · fotograma oscuro' : ''}</p>}
            {det?.status === 'ok' && <p className="text-xs">Candidatos de embarcación sin validar: {det.candidate_count}{det.candidate_count > 0 ? ((det.frames_compared ?? 0) >= 4 ? ` (${det.non_persistent_candidates} no fijos tras comparar ${det.frames_compared} fotogramas)` : ' (aún sin historial para descartar icebergs y estructuras fijas)') : ''}</p>}
            <a className="text-sky-300" href={c.page} target="_blank" rel="noreferrer">Ver en el sitio del operador ↗</a>
          </article>;
        })}</div>
      </>}
    </Section>}

    {!loading && <Section id="medios" title="Fotos abiertas y tomas de dron" generated={media?.generated_utc}>
      {!media ? <Missing what="Monitoreo de fotos abiertas" /> : <>
        <p className="text-xs text-slate-400">Licencias admitidas: {media.rules.licences_kept.join(', ')}. Excluidas: {media.rules.excluded}. Flickr: {media.rules.flickr}. FieldFly: {media.counts.fieldfly} · plataformas abiertas: {media.counts.open_platforms}.{Object.keys(media.source_errors ?? {}).length ? ` Fuentes con error en esta corrida: ${Object.keys(media.source_errors).join(', ')}.` : ''}</p>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">{(media.items as Json[]).filter(i => i.thumbnail).slice(0, 24).map(i => <li key={i.id} className="text-xs">
          <a href={i.page ?? undefined} target="_blank" rel="noreferrer"><img src={BASE + 'media/thumbs/' + i.thumbnail.file} alt={i.title ?? ''} loading="lazy" className="aspect-square w-full rounded object-cover" /></a>
          <p className="mt-1 text-slate-300">{i.title}</p>
          <p className="text-slate-500">{i.source} · {i.licence}{i.attribution ? ` · ${i.attribution}` : ''}</p>
        </li>)}</ul>
      </>}
    </Section>}
  </main>;
}
