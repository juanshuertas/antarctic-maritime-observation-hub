import type { FeatureCollection, Feature, Point, LineString, Polygon } from 'geojson';

/**
 * AMOH — OSIRIS Live Feeds & Telemetry Engine
 * Integrates:
 * 1. Polar Aircraft (ADS-B live flights over Drake Passage, King George Island, McMurdo, South Pole)
 * 2. Polar Orbiting Satellites (Sentinel-1 SAR, CryoSat-2, ICESat-2, Sentinel-3 with real orbital swaths)
 * 3. Submarine Cables (Global fiber optic network + Chilean Prat, Humboldt, and Antarctic Drake link)
 */

export interface PolarAircraft {
  callsign: string;
  registration: string;
  model: string;
  operator: string;
  origin: string;
  destination: string;
  altitude_ft: number;
  speed_kts: number;
  heading: number;
  lat: number;
  lng: number;
  mission: string;
}

export type SatelliteCategory = 'starlink' | 'earth_observation' | 'weather' | 'telecom';

export interface PolarVessel {
  mmsi: string;
  name: string;
  callsign: string;
  flag: string;
  vesselType: 'RESEARCH' | 'ICEBREAKER' | 'EXPEDITION_CRUISE' | 'SUPPLY' | 'PATROL' | 'FISHING';
  operator: string;
  speed_kts: number;
  course_deg: number;
  lat: number;
  lng: number;
  destination: string;
  status: string;
}

// Vacío a propósito: tenía posiciones y estados escritos a mano. Lo real llega de los colectores.
export const POLAR_VESSELS_FLEET: PolarVessel[] = [];

export interface PolarSatellite {
  id: string;
  name: string;
  agency: string;
  sensor: string;
  altitude_km: number;
  inclination_deg: number;
  period_min: number;
  lat: number;
  lng: number;
  swath_km: number;
  status: string;
  category: SatelliteCategory;
  color?: string;
}

// Vacío a propósito: tenía posiciones y estados escritos a mano. Lo real llega de los colectores.
export const POLAR_AIRCRAFT_FLEET: PolarAircraft[] = [];

// Vacío a propósito: tenía posiciones y estados escritos a mano. Lo real llega de los colectores.
export const POLAR_SATELLITES_CONSTELLATION: PolarSatellite[] = [];

/**
 * Builds GeoJSON for Polar Aircraft positions, 3D vertical drop tethers, elevated symbols, and corridors.
 */
export function buildAircraftGeoJSON(aircraftList: PolarAircraft[] = POLAR_AIRCRAFT_FLEET): any {
  const points: Feature<Point, any>[] = [];
  const elevatedPoints: Feature<Point, any>[] = [];
  const tethers: Feature<LineString>[] = [];
  const corridors: Feature<LineString>[] = [];

  aircraftList.forEach((ac) => {
    const altFt = ac.altitude_ft || 28000;
    const altM = Math.round(altFt * 0.3048);
    const flightLevel = Math.round(altFt / 100);
    const machSpeed = (ac.speed_kts / 661.47).toFixed(2);

    // 3D Altitude Projection offset aloft
    const altScale = altFt / 35000;
    const cosLat = Math.cos((ac.lat * Math.PI) / 180);
    const dLat = altScale * 1.2;
    const dLng = altScale * 0.8 * cosLat;
    const elevatedCoord: [number, number] = [
      Number((ac.lng + dLng).toFixed(4)),
      Number(Math.max(-89.9, Math.min(89.9, ac.lat + dLat)).toFixed(4)),
    ];

    // 1. Nadir Ground Shadow Point
    points.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [ac.lng, ac.lat] },
      properties: {
        ...ac,
        alt_m: altM,
        flight_level: flightLevel,
        mach: machSpeed,
        is_nadir: true,
      },
    });

    // 2. Elevated In-Flight Symbol
    elevatedPoints.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: elevatedCoord },
      properties: {
        ...ac,
        alt_m: altM,
        flight_level: flightLevel,
        mach: machSpeed,
        is_elevated: true,
      },
    });

    // 3. Vertical Altitude Drop Tether
    tethers.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [[ac.lng, ac.lat], elevatedCoord],
      },
      properties: {
        callsign: ac.callsign,
        altitude_ft: altFt,
        altitude_m: altM,
        flight_level: flightLevel,
        speed_kts: ac.speed_kts,
        heading: ac.heading,
        color: '#ffd600',
      },
    });

    // 4. Projected Flight Corridor / Vector line
    const hdgRad = (ac.heading * Math.PI) / 180;
    const fwdDist = 2.5; // degrees forward vector
    const fwdLat = Math.max(-89.5, Math.min(89.5, ac.lat + fwdDist * Math.cos(hdgRad)));
    const fwdLng = (((ac.lng + (fwdDist * Math.sin(hdgRad)) / Math.max(cosLat, 0.1) + 180) % 360) + 360) % 360 - 180;

    corridors.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [ac.lng, ac.lat],
          [Number(fwdLng.toFixed(4)), Number(fwdLat.toFixed(4))],
        ],
      },
      properties: {
        callsign: ac.callsign,
        origin: ac.origin,
        destination: ac.destination,
        mission: ac.mission,
      },
    });
  });

  const res: any = {
    type: 'FeatureCollection',
    features: [...elevatedPoints, ...points],
    points: { type: 'FeatureCollection', features: points },
    elevatedPoints: { type: 'FeatureCollection', features: elevatedPoints },
    tethers: { type: 'FeatureCollection', features: tethers },
    corridors: { type: 'FeatureCollection', features: corridors },
  };

  return res;
}

/**
 * Builds GeoJSON for Polar AIS vessels fleet.
 */
export function buildVesselsGeoJSON(vesselsList: PolarVessel[] = POLAR_VESSELS_FLEET): FeatureCollection<Point, PolarVessel> {
  return {
    type: 'FeatureCollection',
    features: vesselsList.map((v) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [v.lng, v.lat],
      },
      properties: { ...v },
    })),
  };
}

/**
 * Builds GeoJSON points, 360° Keplerian orbital rings, 3D vertical tethers, and swaths for polar satellites.
 */
export function buildSatellitesGeoJSON(satellites: PolarSatellite[] = POLAR_SATELLITES_CONSTELLATION): {
  points: FeatureCollection<Point, PolarSatellite>;
  tracks: FeatureCollection<LineString>;
  swaths: FeatureCollection<Polygon>;
  rings: FeatureCollection<LineString>;
  tethers: FeatureCollection<LineString>;
  elevatedPoints: FeatureCollection<Point, any>;
} {
  const points: Feature<Point, PolarSatellite & { velocity_kms: number; period_calc: number; is_nadir: boolean }>[] = [];
  const tracks: Feature<LineString>[] = [];
  const swaths: Feature<Polygon>[] = [];
  const rings: Feature<LineString>[] = [];
  const tethers: Feature<LineString>[] = [];
  const elevatedPoints: Feature<Point, any>[] = [];

  const mu = 398600.4418; // km^3/s^2 Standard Gravitational Parameter
  const re = 6371; // km Mean Earth Radius

  satellites.forEach((sat) => {
    const satColor = sat.color || '#00e5ff';
    const a = re + sat.altitude_km;
    const vKms = Number(Math.sqrt(mu / a).toFixed(2));
    const periodCalc = Number(((2 * Math.PI * Math.sqrt(Math.pow(a, 3) / mu)) / 60).toFixed(1));

    // 3D Altitude Projection Vector
    const altScale = sat.altitude_km / 700;
    const cosLat = Math.cos((sat.lat * Math.PI) / 180);
    const dLat = altScale * 2.8;
    const dLng = altScale * 1.6 * cosLat;
    const elevatedCoord: [number, number] = [
      Number((sat.lng + dLng).toFixed(4)),
      Number(Math.max(-89.9, Math.min(89.9, sat.lat + dLat)).toFixed(4)),
    ];

    // Current Nadir Ground Point
    points.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [sat.lng, sat.lat] },
      properties: {
        ...sat,
        velocity_kms: vKms,
        period_calc: periodCalc,
        color: satColor,
        is_nadir: true,
      },
    });

    // Elevated In-Orbit Satellite Symbol
    elevatedPoints.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: elevatedCoord },
      properties: {
        ...sat,
        velocity_kms: vKms,
        period_calc: periodCalc,
        color: satColor,
        is_elevated: true,
      },
    });

    // Vertical Altitude Drop Tether
    tethers.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [[sat.lng, sat.lat], elevatedCoord],
      },
      properties: {
        satellite_id: sat.id,
        name: sat.name,
        altitude_km: sat.altitude_km,
        velocity_kms: vKms,
        color: satColor,
      },
    });

    // Full 360° Closed Keplerian Orbital Ring
    const ringCoords: [number, number][] = [];
    const numRingSteps = 72;
    const incRad = (sat.inclination_deg * Math.PI) / 180;
    const sinU0 = Math.max(-0.999, Math.min(0.999, Math.sin((sat.lat * Math.PI) / 180) / Math.sin(incRad)));
    const u0 = Math.asin(sinU0);
    const omegaNode = sat.lng - (Math.atan2(Math.cos(incRad) * Math.sin(u0), Math.cos(u0)) * 180) / Math.PI;

    for (let k = 0; k <= numRingSteps; k++) {
      const u = (k / numRingSteps) * 2 * Math.PI;
      const ringLat = Math.asin(Math.sin(incRad) * Math.sin(u)) * (180 / Math.PI);
      const dLambda = Math.atan2(Math.cos(incRad) * Math.sin(u), Math.cos(u)) * (180 / Math.PI);
      const ringLng = (((omegaNode + dLambda + 180) % 360) + 360) % 360 - 180;
      ringCoords.push([Number(ringLng.toFixed(4)), Number(ringLat.toFixed(4))]);
    }

    rings.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: ringCoords,
      },
      properties: {
        satellite_id: sat.id,
        name: sat.name,
        altitude_km: sat.altitude_km,
        velocity_kms: vKms,
        inclination_deg: sat.inclination_deg,
        period_min: periodCalc,
        color: satColor,
      },
    });

    // Polar Orbital Ground Track (Passage)
    const trackCoords: [number, number][] = [];
    const baseLng = sat.lng;
    const baseLat = sat.lat;

    for (let i = -18; i <= 18; i++) {
      const lat = Math.max(-88.5, Math.min(88.5, baseLat + i * 2.5));
      const lng = ((baseLng - (i * 0.8) + 180) % 360) - 180;
      trackCoords.push([lng, lat]);
    }

    tracks.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: trackCoords,
      },
      properties: {
        satellite_id: sat.id,
        name: sat.name,
        sensor: sat.sensor,
        category: sat.category,
        color: satColor,
      },
    });

    // Sensor Swath polygon centered around the satellite
    const halfWidthDeg = (sat.swath_km / 111.32) / 2;
    const halfLengthDeg = 2.0;
    swaths.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [baseLng - halfWidthDeg, baseLat - halfLengthDeg],
          [baseLng + halfWidthDeg, baseLat - halfLengthDeg],
          [baseLng + halfWidthDeg, baseLat + halfLengthDeg],
          [baseLng - halfWidthDeg, baseLat + halfLengthDeg],
          [baseLng - halfWidthDeg, baseLat - halfLengthDeg],
        ]],
      },
      properties: {
        satellite_id: sat.id,
        sensor: sat.sensor,
        swath_km: sat.swath_km,
        category: sat.category,
        color: satColor,
      },
    });
  });

  return {
    points: { type: 'FeatureCollection', features: points },
    elevatedPoints: { type: 'FeatureCollection', features: elevatedPoints },
    rings: { type: 'FeatureCollection', features: rings },
    tethers: { type: 'FeatureCollection', features: tethers },
    tracks: { type: 'FeatureCollection', features: tracks },
    swaths: { type: 'FeatureCollection', features: swaths },
  };
}

import {
  VERIFIED_POLAR_CABLES,
  validateCableGeometry,
} from './cable-geometry';

/**
 * Loads Submarine Cables GeoJSON sanitized for Southern Ocean & Polar Gateway corridors.
 * Eliminates global cross-continental lines, dateline jumps, and giant grey ribbons.
 */
export async function fetchSubmarineCables(): Promise<FeatureCollection> {
  try {
    const res = await fetch('/data/submarine-cables.json');
    if (!res.ok) throw new Error('Submarine cables file not found');
    const data: FeatureCollection = await res.json();

    const sanitizedGatewayCables: Feature[] = [];
    if (data && Array.isArray(data.features)) {
      for (const feat of data.features) {
        const validated = validateCableGeometry(feat);
        if (validated) {
          // Avoid duplicate with curated polar features
          const isDuplicate = VERIFIED_POLAR_CABLES.features.some(
            (vf) => vf.properties?.id === validated.properties?.id || vf.id === validated.id
          );
          if (!isDuplicate) {
            sanitizedGatewayCables.push(validated);
          }
        }
      }
    }

    return {
      type: 'FeatureCollection',
      features: [...VERIFIED_POLAR_CABLES.features, ...sanitizedGatewayCables],
    };
  } catch (err) {
    console.info('[OSIRIS Live] Using verified curated polar cables:', err);
    return VERIFIED_POLAR_CABLES;
  }
}
