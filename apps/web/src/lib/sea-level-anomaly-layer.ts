// Anomalías de nivel del mar (LSTM telemanom) en los mareógrafos del pronóstico oceánico.
// Lee data/live/ocean/sea_level_anomalies.geojson, que publica el job «anomalies» de
// .github/workflows/ocean-forecasts.yml con su SHA-256 en index.json. Son candidatos para
// revisión: el detector se validó con telemetría etiquetada de la NASA (SMAP / Curiosity), pero
// en estos mareógrafos no hay etiquetas expertas, así que su precisión aquí no se conoce.
import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

export const SEA_LEVEL_ANOMALY_LAYER_ID = 'ocean_sea_level_anomalies_lstm';

const CREDIT =
  'UHSLC fast-delivery + ERA5 (Open-Meteo) · detector LSTM según Hundman et al. 2018 (NASA JPL, telemanom)';

export const seaLevelAnomalyTreeItem: LeafLayerItem = {
  id: SEA_LEVEL_ANOMALY_LAYER_ID,
  label: 'Anomalías de nivel del mar · LSTM (mareógrafos)',
  subdomain: 'nivel_del_mar',
  domain: 'ENVIRONMENT',
  description:
    'Cinco mareógrafos del océano Austral. Un LSTM aprende cómo responde el residuo no mareal ' +
    'a la presión y al viento ERA5 y marca las horas en que el mareógrafo se aparta de lo esperado ' +
    '(umbral dinámico no paramétrico con poda, p = 0,13). Color = candidatos en los últimos 365 días ' +
    'del registro. Son candidatos para revisión, no eventos confirmados: pueden ser fallas del sensor, ' +
    'saltos de datum o fenómenos reales que el viento y la presión no explican.',
  provider: 'UHSLC / ECMWF ERA5 / OLEA',
  dataset: 'sea_level_anomalies.geojson',
  variable: 'n_last_365d',
  enabled: false,
  opacity: 0.95,
  health: 'AMBER',
  healthLabel: 'CANDIDATOS SIN VALIDAR',
  recordCount: 5,
  hasDataInView: false,
  unit: 'candidatos',
  license: 'UHSLC y ERA5: acceso abierto, citar las fuentes',
};

export const seaLevelAnomalyRegistry: Record<string, LayerDefinition> = {
  [SEA_LEVEL_ANOMALY_LAYER_ID]: {
    id: SEA_LEVEL_ANOMALY_LAYER_ID,
    name: seaLevelAnomalyTreeItem.label,
    category: 'AMBIENTE',
    type: 'geojson',
    sdg: 14,
    sdgColor: '#0A97D9',
    source: {
      type: 'geojson',
      url: `${import.meta.env.BASE_URL}data/live/ocean/sea_level_anomalies.geojson`,
      attribution: CREDIT,
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6, 5, 10, 8, 14],
      'circle-color': [
        'case',
        ['!=', ['get', 'status'], 'ok'], '#64748b',
        ['interpolate', ['linear'], ['coalesce', ['get', 'n_last_365d'], 0],
          0, '#14b8a6', 3, '#facc15', 8, '#f97316', 15, '#dc2626'],
      ],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#0f172a',
    },
  },
};

const DIRECTION: Record<string, string> = {
  above_expected: 'por encima de lo esperado',
  below_expected: 'por debajo de lo esperado',
};

// La ficha genérica muestra «Tratado Antártico» cuando no recibe país: aquí se da el real.
const JURISDICTION: Record<string, string> = {
  faraday: 'Zona del Tratado Antártico (al sur de 60° S) · estación Vernadsky, Ucrania',
  prat: 'Zona del Tratado Antártico (al sur de 60° S) · Base Prat, Chile',
  ushuaia: 'Argentina',
  stanley: 'Islas Malvinas / Falkland (soberanía en disputa)',
  deseado: 'Argentina',
};

function cm(value: unknown): string | null {
  return typeof value === 'number' ? `${Math.round(value * 100)} cm` : null;
}

function day(value: unknown): string | null {
  return typeof value === 'string' ? value.slice(0, 16).replace('T', ' ') + ' UTC' : null;
}

export function describeSeaLevelAnomalyFeature(id: string, props: Record<string, unknown>) {
  if (id !== SEA_LEVEL_ANOMALY_LAYER_ID) return null;
  const name = String(props.name ?? 'Mareógrafo');
  const country = JURISDICTION[String(props.key)] ?? undefined;
  if (props.status !== 'ok') {
    return {
      country,
      name: `${name} · sin análisis`,
      description: [`Sin resultado en esta corrida: ${String(props.reason ?? 'fuente no disponible')}`, CREDIT].join(' · '),
    };
  }
  const parts = [
    `${props.n_last_365d ?? 0} candidatos en los últimos 365 días del registro (${props.n_events ?? 0} desde 2023)`,
    props.latest_peak_time
      ? `Último: ${day(props.latest_peak_time)}, error ${cm(props.latest_peak_error_m)} ${DIRECTION[String(props.latest_direction)] ?? ''}`.trim()
      : 'Sin candidatos',
    props.largest_peak_time ? `Mayor: ${day(props.largest_peak_time)}, error ${cm(props.largest_peak_error_m)}` : null,
    typeof props.lstm_one_step_mae_m === 'number'
      ? `Error medio del LSTM a 1 h: ${cm(props.lstm_one_step_mae_m)} (persistencia ${cm(props.persistence_one_step_mae_m)})`
      : null,
    typeof props.lstm_skill_vs_persistence === 'number' && props.lstm_skill_vs_persistence <= 0
      ? 'Aquí el LSTM no supera a la persistencia: los candidatos de este mareógrafo son menos fiables'
      : null,
    typeof props.test_hours_scored === 'number' ? `${props.test_hours_scored} horas evaluadas` : null,
    props.data_end ? `Datos UHSLC hasta ${day(props.data_end)}` : null,
    'Candidatos para revisión humana, no eventos confirmados',
    CREDIT,
  ];
  return { country, name: `${name} · anomalías de nivel del mar`, description: parts.filter(Boolean).join(' · ') };
}
