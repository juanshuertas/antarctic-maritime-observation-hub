import type { FeatureCollection } from 'geojson';
import { ApiError } from './api';

export const TRAFFIC_LAYERS = {
  vessels: 'maritime_vessels',
  aircraft: 'polar_aircraft',
  satellites: 'polar_satellites',
} as const;

export type TrafficFeed = keyof typeof TRAFFIC_LAYERS;
type FeedState = { count: number | null; updated: string | null; detail?: string };

const MINUTE = 60_000;
const AIRCRAFT_POSITION_MAX_AGE = 5 * MINUTE;
// La copia programada mira cada zona cada 15 minutos: con 5 minutos casi todo se perdía.
const AIRCRAFT_SCHEDULED_MAX_AGE = 30 * MINUTE;
const AIRCRAFT_NORTH = -25;
// Allow one missed 10-minute publication before expiring the capture status.
const AIRCRAFT_SNAPSHOT_MAX_AGE = 20 * MINUTE;

const pending: FeedState = { count: null, updated: null };
let snapshot = { vessels: pending, aircraft: pending, satellites: pending };
const listeners = new Set<() => void>();

export function subscribeTraffic(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getTrafficSnapshot() {
  return snapshot;
}

export function updateTraffic(feed: TrafficFeed, count: number | null, detail?: string, observedAt?: string) {
  snapshot = { ...snapshot, [feed]: { count, detail, updated: count === null ? null : observedAt ?? null } };
  listeners.forEach(listener => listener());
}

export async function fetchOpenAircraft(): Promise<{ data: FeatureCollection; partial: boolean; detail?: string; observedAt?: string }> {
  const path = '/api/traffic/aircraft';
  const base = import.meta.env.VITE_TRAFFIC_API_URL || import.meta.env.VITE_API_URL || window.location.origin;
  // GitHub Pages has no API. Its scheduled, timestamped ADS-B snapshot is the public fallback.
  const snapshotUrl = 'https://raw.githubusercontent.com/juanshuertas/antarctic-maritime-observation-hub/refs/heads/olea-traffic/aircraft.geojson';
  if (import.meta.env.BASE_URL !== '/' && !import.meta.env.VITE_TRAFFIC_API_URL && !import.meta.env.VITE_API_URL) {
    return readAircraft(snapshotUrl, true);
  }
  try {
    return await readAircraft(new URL(path, base), false);
  } catch {
    return readAircraft(snapshotUrl, true);
  }
}

async function readAircraft(url: URL | string, scheduledSnapshot: boolean) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new ApiError('Telemetría ADS-B no disponible', response.status);

  const collection: FeatureCollection & {
    metadata?: { sectors_available?: number; sectors_total?: number; sectors_asked?: unknown[]; generated_at?: string };
  } = await response.json();
  const { metadata } = collection ?? {};
  const available = metadata?.sectors_available ?? 0;
  const total = metadata?.sectors_total ?? metadata?.sectors_asked?.length ?? 3;
  const generatedAt = Date.parse(metadata?.generated_at ?? '');
  const now = Date.now();
  const snapshotAge = now - generatedAt;
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features) ||
      !Number.isInteger(available) || !Number.isInteger(total) || available < 1 || available > total ||
      !Number.isFinite(generatedAt) || snapshotAge < -MINUTE) {
    throw new Error('Respuesta de telemetría ADS-B inválida');
  }

  if (snapshotAge > (scheduledSnapshot ? AIRCRAFT_SNAPSHOT_MAX_AGE : AIRCRAFT_POSITION_MAX_AGE)) {
    throw new Error('Última captura ADS-B vencida · esperando actualización');
  }

  const features = collection.features.flatMap(feature => {
    if (feature?.geometry?.type !== 'Point') return [];
    const [lon, lat] = feature.geometry.coordinates;
    const properties = feature.properties;
    const observed = Date.parse(properties?.observed_at ?? properties?.timestamp ?? '');
    const age = now - observed;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180 ||
        !Number.isFinite(lat) || lat < -90 || lat > AIRCRAFT_NORTH ||
        !Number.isFinite(age) || age < -MINUTE || age > (scheduledSnapshot ? AIRCRAFT_SCHEDULED_MAX_AGE : AIRCRAFT_POSITION_MAX_AGE) ||
        ['DEMO', 'SIMULATED', 'ESTIMATED'].includes(properties?.freshness)) return [];
    return [{ feature, observed }];
  });
  const latest = features.reduce((time, row) => Math.max(time, row.observed), -Infinity);
  const data: FeatureCollection = { type: 'FeatureCollection', features: features.map(row => row.feature) };
  const coverage = `Cobertura: ${available}/${total} sectores consultados`;
  const captureTime = new Date(generatedAt).toISOString().slice(11, 16);
  return {
    data,
    partial: available < total,
    detail: scheduledSnapshot
      ? `Captura ADS-B programada ${captureTime} UTC · ${coverage}`
      : coverage,
    observedAt: Number.isFinite(latest) ? new Date(latest).toISOString() : undefined,
  };
}
