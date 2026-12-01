// Fusión de feeds abiertos sin llave sobre el lienzo Spilhaus One-Ocean (ESRI:54099).
//
// - Buques: Open Waters AIS (ODbL, solo receptores de redistribución abierta) — open-vessel-feed.ts
// - Satélites: SGP4 sobre el catálogo TLE de observatory-orbits.ts (SatNOGS/CelesTrak)
// - Ballenas: 57 recorridos RAATD (3.956 posiciones diarias) — raatd_corridor_fixes.json
//
// El detector de cruce compara posiciones AIS en vivo con fijos RAATD históricos: es un indicador de
// solapamiento espacial con corredores conocidos, no la detección de una ballena presente hoy.

import type { Feature, FeatureCollection, Point } from 'geojson';
import { fetchOpenVessels } from './open-vessel-feed';
import { nextSatellitePasses, type SatellitePass } from './observatory-orbits';

export const WHALE_VESSEL_RISK_KM = 50;
const EARTH_KM = 6371.0088;

type Fix = [number, number, string, string | null, string];
interface CorridorDoc { source: string; reference: string; tracks: number; fixes: Fix[] }

export interface WhaleVesselRisk {
  mmsi: string;
  vessel: string;
  coordinates: [number, number];
  distanceKm: number;
  track: string;
  sector: string | null;
  fixDate: string;
  sog: number | null;
}

let corridors: Promise<CorridorDoc> | undefined;

export function loadRaatdCorridors(): Promise<CorridorDoc> {
  corridors ??= fetch(`${import.meta.env.BASE_URL}data/science/raatd_corridor_fixes.json`).then(async response => {
    if (!response.ok) throw new Error(`RAATD HTTP ${response.status}`);
    const doc: CorridorDoc = await response.json();
    if (!Array.isArray(doc.fixes) || !doc.fixes.length) throw new Error('RAATD vacío');
    return doc;
  }).catch(error => { corridors = undefined; throw error; });
  return corridors;
}

export function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2
    + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Pure detector (testable): nearest RAATD fix within `radiusKm` of each vessel. */
export function detectWhaleVesselRisk(vessels: Feature[], fixes: Fix[], radiusKm = WHALE_VESSEL_RISK_KM): WhaleVesselRisk[] {
  // 1° latitude buckets keep the search linear-ish without a spatial library.
  const buckets = new Map<number, Fix[]>();
  for (const fix of fixes) {
    const key = Math.floor(fix[1]);
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(fix);
  }
  const span = Math.ceil(radiusKm / 111) + 1;
  const risks: WhaleVesselRisk[] = [];
  for (const vessel of vessels) {
    if (vessel.geometry?.type !== 'Point') continue;
    const [lon, lat] = (vessel.geometry as Point).coordinates;
    let best: Fix | null = null;
    let bestKm = Infinity;
    for (let key = Math.floor(lat) - span; key <= Math.floor(lat) + span; key++) {
      for (const fix of buckets.get(key) ?? []) {
        const km = haversineKm(lon, lat, fix[0], fix[1]);
        if (km < bestKm) { bestKm = km; best = fix; }
      }
    }
    if (!best || bestKm > radiusKm) continue;
    const p = vessel.properties ?? {};
    const sog = Number(p.sog ?? p.speed_kts);
    risks.push({
      mmsi: String(p.mmsi ?? '—'), vessel: String(p.ship_name || p.name || 'Buque AIS'),
      coordinates: [lon, lat], distanceKm: Math.round(bestKm * 10) / 10,
      track: best[2], sector: best[3], fixDate: best[4], sog: Number.isFinite(sog) ? sog : null,
    });
  }
  return risks.sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function assessLiveWhaleVesselRisk(): Promise<{ risks: WhaleVesselRisk[]; vessels: number; fixes: number; partial: boolean }> {
  const [{ data, partial }, doc] = await Promise.all([fetchOpenVessels(), loadRaatdCorridors()]);
  const risks = detectWhaleVesselRisk(data.features, doc.fixes);
  return { risks, vessels: data.features.length, fixes: doc.fixes.length, partial };
}

export function riskCollection(risks: WhaleVesselRisk[]): FeatureCollection<Point> {
  return { type: 'FeatureCollection', features: risks.map(risk => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: risk.coordinates },
    properties: { ...risk, coordinates: undefined, threshold_km: WHALE_VESSEL_RISK_KM,
      source: 'Open Waters AIS (ODbL) × RAATD (Zenodo 3722948)' },
  })) };
}

export function passesOver(lat: number, lon: number, hours = 12): Promise<SatellitePass[]> {
  return nextSatellitePasses(lat, lon, { hours });
}

// ---------------------------------------------------------------------------
// Sentinel-2 L2A sin llave: catálogo STAC público de Earth Search (Element 84, AWS Open Data).
const EARTH_SEARCH = 'https://earth-search.aws.element84.com/v1/search';

export interface SentinelScene {
  id: string;
  datetime: string;
  cloudCover: number | null;
  preview: string | null;
  stac: string;
}

export async function recentSentinel2Scenes(lat: number, lon: number, limit = 3, maxCloud = 100): Promise<SentinelScene[]> {
  const response = await fetch(EARTH_SEARCH, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      collections: ['sentinel-2-l2a'], intersects: { type: 'Point', coordinates: [lon, lat] }, limit,
      sortby: [{ field: 'properties.datetime', direction: 'desc' }],
      query: { 'eo:cloud_cover': { lte: maxCloud } },
    }),
  });
  if (!response.ok) throw new Error(`Earth Search HTTP ${response.status}`);
  const body = await response.json();
  return (Array.isArray(body.features) ? body.features : []).map((f: any): SentinelScene => ({
    id: String(f.id), datetime: String(f.properties?.datetime ?? ''),
    cloudCover: Number.isFinite(f.properties?.['eo:cloud_cover']) ? f.properties['eo:cloud_cover'] : null,
    preview: f.assets?.thumbnail?.href ?? null,
    stac: (f.links ?? []).find((l: any) => l.rel === 'self')?.href ?? `${EARTH_SEARCH.replace('/search', '')}/collections/sentinel-2-l2a/items/${f.id}`,
  }));
}
