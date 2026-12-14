export const observationLayerId = 'olea_visual_coverage';
export const observationDataPath = 'data/science/olea_visual_coverage.geojson';

const australianCamera = (station: string) => ({
  provider: 'Australian Antarctic Program',
  url: `https://www.antarctica.gov.au/antarctic-operations/webcams/${station}/`,
});

export const stationCameras: Record<string, { provider: string; url: string }> = {
  'comnap-19': australianCamera('casey'),
  'comnap-20': australianCamera('davis'),
  'comnap-21': australianCamera('mawson'),
  'comnap-47': { provider: 'Alfred Wegener Institute', url: 'https://www.awi.de/NM_WebCam/' },
};

export const observationStatuses: Record<string, string> = {
  evidencia_pendiente: 'Original revisado · pendiente',
  etiqueta_reconocida: 'Etiqueta de lugar reconocida',
  enlace_candidato: 'Enlace candidato',
  sin_enlace: 'Sin enlace confirmado',
  apoyo: 'Instalación de apoyo',
  piloto_exploratorio: 'Piloto histórico',
};

export type ObservationPoint = {
  id: string; name: string; kind: string; review_status?: string; description?: string;
  audit_date?: string; source_url?: string; coordinates: [number, number];
};
export type ObservationFilter = 'catalog' | 'cameras' | 'evidence' | 'favorites';

export function readObservationPoints(value: unknown): ObservationPoint[] {
  const raw = value as { type?: string; features?: unknown[] } | null;
  if (raw?.type !== 'FeatureCollection' || !Array.isArray(raw.features)) throw new Error('GeoJSON inválido');
  const ids = new Set<string>();
  return raw.features.flatMap((row) => {
    const f = row as { geometry?: { type?: string; coordinates?: number[] }; properties?: Omit<ObservationPoint, 'coordinates'> } | null;
    const p = f?.properties;
    const c = f?.geometry?.coordinates;
    if (f?.geometry?.type !== 'Point' || !c || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) ||
        Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90 ||
        typeof p?.id !== 'string' || typeof p.name !== 'string' || typeof p.kind !== 'string' || ids.has(p.id)) return [];
    ids.add(p.id);
    return [{ ...p, coordinates: [c[0], c[1]] as [number, number] }];
  });
}

function normalized(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function selectObservationPoints(points: ObservationPoint[], filter: ObservationFilter, query: string, favorites: ReadonlySet<string>) {
  const s = normalized(query);
  return points.filter((p) => {
    if (filter === 'cameras' && !Object.hasOwn(stationCameras, p.id)) return false;
    if (filter === 'evidence' && p.review_status !== 'evidencia_pendiente' && p.kind !== 'piloto') return false;
    if (filter === 'favorites' && !favorites.has(p.id)) return false;
    return !s || normalized(`${p.name} ${p.id} ${p.description ?? ''}`).includes(s);
  }).sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));
}
