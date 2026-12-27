// SPDX-License-Identifier: MIT
// Adaptado de gods-eye-view, src/layers/satellites/motion.js (commit 3c4c906).
// Copyright (c) 2026 Bilawal Sidhu. Licencia MIT: ver LICENSE en esta carpeta.
// Cambios de OLEA: traducido a TypeScript, comentarios en español y una función
// para pasar el punto fijo a la Tierra a latitud, longitud y altura.
//
// Idea: propagar SGP4 una sola vez por satélite (costoso) y, entre propagaciones,
// estimar la posición cada cuadro con posición, velocidad, gravedad de dos cuerpos
// y su cambio (jerk). En medio minuto la estima queda a metros de SGP4.
import { propagate, type SatRec } from 'satellite.js';

/** Parámetro gravitacional de la Tierra, km³/s², constantes WGS72 de SGP4. */
const MU_KM3_S2 = 398600.8;
/** Números por muestra: tiempo, posición, velocidad, aceleración y jerk. */
const ORBIT_SAMPLE_LENGTH = 13;

/**
 * Estado SGP4 de un satélite para estimar su posición: posición y velocidad
 * inerciales (TEME) en `atMs`, con la aceleración de dos cuerpos y su cambio.
 * Orden: [atMs, rx, ry, rz (km), vx, vy, vz (km/s), ax, ay, az (km/s²), jx, jy, jz (km/s³)].
 * Devuelve null cuando SGP4 no tiene estado para ese momento.
 */
export function sampleOrbit(
  satrec: SatRec,
  atMs: number,
  out: Float64Array = new Float64Array(ORBIT_SAMPLE_LENGTH),
): Float64Array | null {
  type Vec = { x: number; y: number; z: number };
  let state: { position?: Vec | boolean; velocity?: Vec | boolean } | null;
  try {
    state = propagate(satrec, new Date(atMs)) as typeof state;
  } catch {
    return null;
  }
  const p = state?.position;
  const v = state?.velocity;
  if (!p || typeof p === 'boolean' || !v || typeof v === 'boolean') return null;
  const r = Math.hypot(p.x, p.y, p.z);
  if (!(r > 0) || !Number.isFinite(v.x + v.y + v.z)) return null;
  const k = -MU_KM3_S2 / (r * r * r);
  // d/dt de -μ r/|r|³: -μ (v/|r|³ - 3 (r·v) r/|r|⁵).
  const radial = (3 * (p.x * v.x + p.y * v.y + p.z * v.z)) / (r * r);
  out[0] = atMs;
  out[1] = p.x;
  out[2] = p.y;
  out[3] = p.z;
  out[4] = v.x;
  out[5] = v.y;
  out[6] = v.z;
  out[7] = k * p.x;
  out[8] = k * p.y;
  out[9] = k * p.z;
  out[10] = k * (v.x - radial * p.x);
  out[11] = k * (v.y - radial * p.y);
  out[12] = k * (v.z - radial * p.z);
  return out;
}

export interface Ecef { x: number; y: number; z: number }

/**
 * Dónde está el satélite en `atMs`, estimado desde su muestra a lo largo de la
 * trayectoria inercial y girado al marco fijo a la Tierra con el ángulo sideral
 * de Greenwich (`gmst`, radianes). Devuelve metros ECEF en `out`.
 */
export function reckonEarthFixed(sample: Float64Array, atMs: number, gmst: number, out: Ecef): Ecef {
  const dt = (atMs - sample[0]) / 1000;
  const half = 0.5 * dt * dt;
  const sixth = (half * dt) / 3;
  const x = sample[1] + sample[4] * dt + sample[7] * half + sample[10] * sixth;
  const y = sample[2] + sample[5] * dt + sample[8] * half + sample[11] * sixth;
  const z = sample[3] + sample[6] * dt + sample[9] * half + sample[12] * sixth;
  const cos = Math.cos(gmst);
  const sin = Math.sin(gmst);
  out.x = (x * cos + y * sin) * 1000;
  out.y = (-x * sin + y * cos) * 1000;
  out.z = z * 1000;
  return out;
}

// --- Añadido por OLEA (no viene de gods-eye-view) ---
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

/** ECEF (m) a latitud y longitud geodésicas (grados) y altura (km), WGS84. */
export function ecefToGeodetic(p: Ecef): { lon: number; lat: number; heightKm: number } {
  const lon = Math.atan2(p.y, p.x);
  const rho = Math.hypot(p.x, p.y);
  let lat = Math.atan2(p.z, rho * (1 - E2));
  let height = 0;
  for (let i = 0; i < 5; i++) {
    const s = Math.sin(lat);
    const n = A / Math.sqrt(1 - E2 * s * s);
    height = rho / Math.cos(lat) - n;
    lat = Math.atan2(p.z, rho * (1 - E2 * n / (n + height)));
  }
  return { lon: (lon * 180) / Math.PI, lat: (lat * 180) / Math.PI, heightKm: height / 1000 };
}
