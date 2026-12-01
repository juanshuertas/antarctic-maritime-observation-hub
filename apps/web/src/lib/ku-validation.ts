// Validación real del espesor de sedimento KU (CV espacial por bloques), publicada por
// scripts/publish_ku_validation.py desde la corrida khalifa-ml-cpu (synthetic_fixtures: false).

interface Metric { n: number; mae: number; rmse: number; r2: number; bias: number }
interface KuValidation {
  status: string;
  best_model: string;
  best_baseline: string;
  verdict_es: string;
  scheme: { blocks: string; buffer_km: number; folds: number; samples: number; excluded_doi?: string };
  independent_controls_note?: string;
  label: { sources: { doi: string; title: string }[] };
  metrics_out_of_fold: Record<string, Metric>;
  points: [number, number, number, number, number, number][];
}

export interface KuPointValidation {
  control: 'cell' | 'regional';
  distanceKm: number | null;
  observed?: number;
  predicted?: number;
  lo?: number;
  hi?: number;
  model: string;
  metric: Metric;
  baseline: Metric;
  verdict: string;
  doi: string;
  blocks: string;
  excludedDoi: string | null;
  controlsNote: string | null;
}

let pending: Promise<KuValidation> | undefined;
const CELL_RADIUS_KM = 25;

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2
    + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(a));
}

export async function kuValidationAt(lat: number, lon: number): Promise<KuPointValidation | null> {
  if (lat > -50) return null;
  pending ??= fetch(`${import.meta.env.BASE_URL}data/science/ku_validation.json`).then(async response => {
    if (!response.ok) throw new Error('ku_validation');
    const doc: KuValidation = await response.json();
    if (!Array.isArray(doc.points) || !doc.metrics_out_of_fold?.[doc.best_model]) throw new Error('ku_validation');
    return doc;
  }).catch(error => { pending = undefined; throw error; });
  const doc = await pending;
  let best: KuValidation['points'][number] | null = null;
  let bestKm = Infinity;
  for (const point of doc.points) {
    const km = distanceKm(lat, lon, point[1], point[0]);
    if (km < bestKm) { bestKm = km; best = point; }
  }
  const base = {
    model: doc.best_model, metric: doc.metrics_out_of_fold[doc.best_model],
    baseline: doc.metrics_out_of_fold[doc.best_baseline], verdict: doc.verdict_es,
    doi: doc.label.sources[0]?.doi ?? '', blocks: doc.scheme.blocks,
    excludedDoi: doc.scheme.excluded_doi ?? null, controlsNote: doc.independent_controls_note ?? null,
  };
  if (best && bestKm <= CELL_RADIUS_KM) {
    return { ...base, control: 'cell', distanceKm: Math.round(bestKm), observed: best[2], predicted: best[3], lo: best[4], hi: best[5] };
  }
  return { ...base, control: 'regional', distanceKm: Number.isFinite(bestKm) ? Math.round(bestKm) : null };
}
