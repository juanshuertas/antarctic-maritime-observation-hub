import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import tierra from '../assets/fallback-land.json';

/*
 * Cobertura y comparación AIS–radar (Livingston) calculada en el navegador con
 * el núcleo en Rust (crates/olea-cobertura, compilado a WebAssembly).
 *
 * La página no trae datos: el usuario carga la salida de su propio cuaderno de
 * Colab (olea_salidas/tablas/panel_celda_semana.csv y, si ya congeló el método,
 * olea_salidas/parametros_congelados.json). Nada sale del navegador.
 */

type Json = Record<string, unknown>;
type Estado = 0 | 1 | 2;

type Metricas = {
  celda_semanas_marinas: number;
  celda_semanas_con_radar: number;
  acuerdo: number | null;
  kappa_cohen: number | null;
  categorias: Record<string, number>;
  proporcion_radar_positivo_sin_ais: number;
  celda_semanas_trafico_ais: number;
  celda_semanas_trafico_ais_mas_radar: number;
  aumento_relativo_al_sumar_radar: number;
  proporcion_celda_semanas_sin_radar: number | null;
  proporcion_area_sin_radar_en_el_verano: number | null;
  detecciones_sar: number;
  detecciones_sar_sin_emparejar_gfw: number | null;
};

type Cobertura = {
  verano: string;
  semanas_con_algun_paso: number;
  semanas_totales: number;
  celdas: number;
  fraccion_celda_semanas_con_radar: number;
  celda_semanas_comparables: number;
  detecciones_sar: number;
  horas_ais: number;
  fraccion_area_nunca_cubierta: number;
  motivos: string[];
};

type Capa = { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; geometry: Json; properties: Json }> };

type Verano = {
  verano: string;
  rol: 'desarrollo' | 'reservado';
  semanas: string[];
  comparacion_visible: boolean;
  motivo_oculto: string | null;
  metricas: Metricas | null;
  capa: Capa;
};

type Analisis = {
  version: number;
  parametros: { umbral_horas_ais: number; min_detecciones_sar: number; resolucion_grados: number };
  umbrales: { fraccion_cubierta: number; min_celda_semanas_comparables: number };
  metodo_congelado: boolean;
  cobertura_suficiente: boolean;
  cobertura: Cobertura[];
  veranos: Verano[];
  sensibilidad: Array<{ umbral_horas_ais: number; min_detecciones_sar: number; acuerdo: number | null; kappa_cohen: number | null; solo_radar: number; solo_ais: number }> | null;
  avisos: string[];
};

const ESTADOS: Array<{ codigo: Estado; texto: string; color: string }> = [
  { codigo: 0, texto: 'Tráfico observado', color: '#f97316' },
  { codigo: 1, texto: 'Sin tráfico observado, con cobertura', color: '#38bdf8' },
  { codigo: 2, texto: 'Sin observación', color: '#475569' },
];

const CATEGORIAS: Record<string, string> = {
  ambos_ven_trafico: 'Ambos ven tráfico',
  ninguno_ve_trafico: 'Ninguno ve tráfico',
  solo_ais: 'Solo AIS',
  solo_radar: 'Solo radar (posible buque sin AIS)',
  ais_sin_verificacion_de_radar: 'AIS sin verificación de radar',
  sin_observacion: 'Sin observación',
};

const ESTILO: StyleSpecification = {
  version: 8,
  sources: { tierra: { type: 'geojson', data: tierra as unknown as GeoJSON.FeatureCollection } },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#020617' } },
    { id: 'tierra', type: 'fill', source: 'tierra', paint: { 'fill-color': '#1e293b', 'fill-outline-color': '#334155' } },
  ],
};

const pct = (v: number | null | undefined, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${(100 * v).toFixed(d)} %`);
const num = (v: number | null | undefined, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v.toFixed(d));

async function analizarEnNavegador(csv: string, congelados: string): Promise<Analisis> {
  const [{ default: init, analizar_panel }, { default: wasmUrl }] = await Promise.all([
    import('../wasm/olea-cobertura/olea_cobertura.js'),
    import('../wasm/olea-cobertura/olea_cobertura_bg.wasm?url'),
  ]);
  await init({ module_or_path: wasmUrl });
  return JSON.parse(analizar_panel(csv, '{}', congelados)) as Analisis;
}

/** Capa que pinta el mapa: estado del verano, estado de una semana o fracción con radar. */
function capaParaMapa(v: Verano, semana: number | null): Capa {
  if (!v.comparacion_visible) return v.capa;
  if (semana === null) return v.capa;
  return {
    type: 'FeatureCollection',
    features: v.capa.features
      .map(f => {
        const e = (f.properties.estados_semanales as number[] | undefined)?.[semana];
        return { ...f, properties: { ...f.properties, estado: e === undefined || e === 255 ? null : e } };
      })
      .filter(f => f.properties.estado !== null),
  };
}

export default function CoberturaAisRadarPage() {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MlMap | null>(null);
  const [listo, setListo] = useState(false);
  const [panel, setPanel] = useState<{ nombre: string; texto: string } | null>(null);
  const [congelados, setCongelados] = useState<{ nombre: string; texto: string } | null>(null);
  const [analisis, setAnalisis] = useState<Analisis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [veranoSel, setVeranoSel] = useState(0);
  const [semana, setSemana] = useState<number | null>(null);

  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILO,
      center: [-60.6, -62.75],
      zoom: 6.3,
      attributionControl: { compact: true, customAttribution: 'Costa: Natural Earth (dominio público)' },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      m.addSource('celdas', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({
        id: 'celdas-estado',
        type: 'fill',
        source: 'celdas',
        filter: ['has', 'estado'],
        paint: {
          'fill-color': ['match', ['get', 'estado'], 0, ESTADOS[0].color, 1, ESTADOS[1].color, ESTADOS[2].color],
          'fill-opacity': ['match', ['get', 'estado'], 2, 0.35, 0.75],
          'fill-outline-color': '#0f172a',
        },
      });
      m.addLayer({
        id: 'celdas-cobertura',
        type: 'fill',
        source: 'celdas',
        filter: ['!', ['has', 'estado']],
        paint: {
          'fill-color': ['interpolate', ['linear'], ['get', 'fraccion_semanas_con_radar'], 0, '#1e1b4b', 0.5, '#6366f1', 1, '#e0e7ff'],
          'fill-opacity': 0.75,
          'fill-outline-color': '#0f172a',
        },
      });
      m.on('click', e => {
        const f = m.queryRenderedFeatures(e.point, { layers: ['celdas-estado', 'celdas-cobertura'] })[0];
        if (!f) return;
        const p = f.properties as Json;
        const lineas = [
          `<strong>Celda ${p.celda_id}</strong>`,
          p.estado_texto ? `Estado: ${p.estado_texto}` : null,
          `Semanas con radar: ${p.semanas_con_radar} de ${p.semanas_totales}`,
          p.semanas_con_trafico !== undefined ? `Semanas con tráfico (AIS o radar): ${p.semanas_con_trafico}` : null,
          p.semanas_solo_radar !== undefined ? `Semanas solo radar: ${p.semanas_solo_radar}` : null,
          p.horas_ais !== undefined ? `Horas AIS: ${Number(p.horas_ais).toFixed(1)}` : null,
          p.detecciones_sar !== undefined ? `Detecciones SAR: ${p.detecciones_sar}` : null,
        ].filter(Boolean);
        new maplibregl.Popup({ closeButton: true }).setLngLat(e.lngLat).setHTML(lineas.join('<br/>')).addTo(m);
      });
      setListo(true);
    });
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    if (!panel) return;
    let vigente = true;
    setCalculando(true);
    setError(null);
    analizarEnNavegador(panel.texto, congelados?.texto ?? '')
      .then(a => {
        if (!vigente) return;
        setAnalisis(a);
        setVeranoSel(0);
        setSemana(null);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        setAnalisis(null);
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => vigente && setCalculando(false));
    return () => {
      vigente = false;
    };
  }, [panel, congelados]);

  const verano = analisis?.veranos[veranoSel] ?? null;
  const capa = useMemo(() => (verano ? capaParaMapa(verano, semana) : null), [verano, semana]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const fuente = m.getSource('celdas') as GeoJSONSource | undefined;
    fuente?.setData((capa ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.FeatureCollection);
  }, [capa, listo]);

  const leer = (fijar: (v: { nombre: string; texto: string } | null) => void) => (ev: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = ev.target.files?.[0];
    if (!archivo) return fijar(null);
    void archivo.text().then(texto => fijar({ nombre: archivo.name, texto }));
  };

  const metricas = verano?.metricas ?? null;

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 text-slate-200" data-testid="cobertura-ais-radar">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-white">Cobertura AIS y radar · Livingston</h1>
        <p className="text-sm text-slate-400">
          Compara, por celda de 0,1° y semana, lo que dice el AIS con lo que ve el radar Sentinel-1 según Global Fishing Watch. El cálculo
          es el del cuaderno OLEA de Colab, escrito en Rust y ejecutado en este navegador.
        </p>
      </header>

      <section className="grid gap-3 rounded-xl bg-slate-900/70 p-3 text-sm md:grid-cols-2">
        <label className="space-y-1">
          <span className="block font-medium text-white">Panel del cuaderno (obligatorio)</span>
          <span className="block text-xs text-slate-400">olea_salidas/tablas/panel_celda_semana.csv</span>
          <input type="file" accept=".csv,text/csv" onChange={leer(setPanel)} data-testid="entrada-panel" />
        </label>
        <label className="space-y-1">
          <span className="block font-medium text-white">Método congelado (opcional)</span>
          <span className="block text-xs text-slate-400">olea_salidas/parametros_congelados.json. Sin este archivo el verano reservado no se muestra.</span>
          <input type="file" accept=".json,application/json" onChange={leer(setCongelados)} data-testid="entrada-congelados" />
        </label>
        <p className="text-xs text-slate-500 md:col-span-2">Los archivos se leen solo en tu navegador; no se suben a ningún servidor.</p>
      </section>

      {!panel && (
        <p className="rounded-xl border border-slate-800 p-3 text-sm text-slate-400" data-testid="sin-datos">
          Aún no hay datos. Corre el cuaderno en Colab con tu token de Global Fishing Watch y carga aquí el panel que produce. Esta página
          no trae datos de ejemplo.
        </p>
      )}
      {calculando && <p className="text-sm text-slate-400">Calculando…</p>}
      {error && <p className="rounded-xl border border-orange-500/50 p-3 text-sm text-orange-300" data-testid="error">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-2">
          <div ref={contenedor} className="h-[460px] w-full overflow-hidden rounded-xl" role="region" aria-label="Mapa de cobertura AIS y radar" />
          {analisis && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label>
                Verano{' '}
                <select className="rounded bg-slate-800 px-2 py-1" value={veranoSel} onChange={e => { setVeranoSel(Number(e.target.value)); setSemana(null); }}>
                  {analisis.veranos.map((v, i) => (
                    <option key={v.verano} value={i}>{v.verano} · {v.rol === 'desarrollo' ? 'desarrollo' : 'reservado'}</option>
                  ))}
                </select>
              </label>
              {verano?.comparacion_visible && verano.semanas.length > 0 && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={semana !== null} onChange={e => setSemana(e.target.checked ? 0 : null)} />
                  Ver una semana
                  {semana !== null && (
                    <>
                      <input type="range" min={0} max={verano.semanas.length - 1} value={semana} onChange={e => setSemana(Number(e.target.value))} />
                      <span className="tabular-nums">{verano.semanas[semana]}</span>
                    </>
                  )}
                </label>
              )}
            </div>
          )}
        </div>

        <aside className="space-y-3 text-sm">
          <div className="rounded-xl bg-slate-900/70 p-3" data-testid="leyenda">
            {verano && !verano.comparacion_visible ? (
              <>
                <p className="font-medium text-white">Fracción de semanas con radar</p>
                <div className="mt-2 h-3 rounded" style={{ background: 'linear-gradient(90deg,#1e1b4b,#6366f1,#e0e7ff)' }} />
                <div className="flex justify-between text-xs text-slate-400"><span>0 %</span><span>100 %</span></div>
              </>
            ) : (
              <ul className="space-y-1">
                {ESTADOS.map(e => (
                  <li key={e.codigo} className="flex items-center gap-2">
                    <span className="inline-block h-3 w-3 rounded-sm" style={{ background: e.color, opacity: e.codigo === 2 ? 0.6 : 1 }} />
                    {e.texto}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-slate-400">Sin observación no significa sin tráfico.</p>
            <p className="text-xs text-slate-400">Mide presencia observada de buques, no daño ambiental ni intención.</p>
            <p className="text-xs text-slate-500">Datos: Global Fishing Watch (AIS y detecciones SAR de Sentinel-1).</p>
          </div>

          {verano && !verano.comparacion_visible && verano.motivo_oculto && (
            <p className="rounded-xl border border-slate-700 p-3 text-xs text-slate-300" data-testid="motivo-oculto">{verano.motivo_oculto}</p>
          )}

          {metricas && (
            <div className="rounded-xl bg-slate-900/70 p-3" data-testid="metricas">
              <p className="font-medium text-white">Comparación · {verano?.verano}</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-2 text-xs">
                <dt>Acuerdo</dt><dd>{pct(metricas.acuerdo, 1)}</dd>
                <dt>Kappa de Cohen</dt><dd>{num(metricas.kappa_cohen, 3)}</dd>
                <dt>Celda-semanas con radar</dt><dd>{metricas.celda_semanas_con_radar} de {metricas.celda_semanas_marinas}</dd>
                <dt>Radar con tráfico sin AIS</dt><dd>{pct(metricas.proporcion_radar_positivo_sin_ais, 1)}</dd>
                <dt>Aumento al sumar radar</dt><dd>{pct(metricas.aumento_relativo_al_sumar_radar, 1)}</dd>
                <dt>Área nunca vista por radar</dt><dd>{pct(metricas.proporcion_area_sin_radar_en_el_verano, 1)}</dd>
                <dt>Detecciones SAR</dt><dd>{metricas.detecciones_sar}</dd>
              </dl>
              <ul className="mt-2 space-y-0.5 text-xs">
                {Object.entries(metricas.categorias).map(([k, n]) => <li key={k}>{CATEGORIAS[k] ?? k}: {n}</li>)}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {analisis && (
        <section className="space-y-2 rounded-xl bg-slate-900/70 p-3 text-sm" data-testid="cobertura">
          <h2 className="font-semibold text-white">Cobertura del radar</h2>
          {!analisis.cobertura_suficiente && (
            <p className="text-orange-300">
              La cobertura no alcanza para comparar. Solo se muestra dónde y cuándo el radar pasó (estudio de vacíos de observación).
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400">
                <tr><th>Verano</th><th>Semanas con paso</th><th>Celda-semanas con radar</th><th>Comparables</th><th>Detecciones SAR</th><th>Horas AIS</th><th>Área nunca cubierta</th></tr>
              </thead>
              <tbody>
                {analisis.cobertura.map(c => (
                  <tr key={c.verano}>
                    <td>{c.verano}</td><td>{c.semanas_con_algun_paso} de {c.semanas_totales}</td><td>{pct(c.fraccion_celda_semanas_con_radar, 1)}</td>
                    <td>{c.celda_semanas_comparables}</td><td>{c.detecciones_sar}</td><td>{c.horas_ais.toFixed(1)}</td><td>{pct(c.fraccion_area_nunca_cubierta, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {analisis.cobertura.flatMap(c => c.motivos.map(m => <p key={c.verano + m} className="text-xs text-slate-400">{c.verano}: {m}</p>))}
          <p className="text-xs text-slate-500">
            Parámetros: AIS con tráfico si horas &gt; {analisis.parametros.umbral_horas_ais}; radar con tráfico si detecciones ≥ {analisis.parametros.min_detecciones_sar};
            celdas de {analisis.parametros.resolucion_grados}°. {analisis.metodo_congelado ? 'Método congelado por el cuaderno.' : 'Método sin congelar.'}
          </p>
          {analisis.avisos.map(a => <p key={a} className="text-xs text-slate-400">{a}</p>)}
        </section>
      )}

      {analisis?.sensibilidad && (
        <section className="rounded-xl bg-slate-900/70 p-3 text-sm" data-testid="sensibilidad">
          <h2 className="font-semibold text-white">Sensibilidad (solo verano de desarrollo)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400"><tr><th>Umbral horas AIS</th><th>Mín. detecciones</th><th>Acuerdo</th><th>Kappa</th><th>Solo radar</th><th>Solo AIS</th></tr></thead>
              <tbody>
                {analisis.sensibilidad.map(s => (
                  <tr key={`${s.umbral_horas_ais}-${s.min_detecciones_sar}`}>
                    <td>{s.umbral_horas_ais}</td><td>{s.min_detecciones_sar}</td><td>{pct(s.acuerdo, 1)}</td><td>{num(s.kappa_cohen, 3)}</td><td>{s.solo_radar}</td><td>{s.solo_ais}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
