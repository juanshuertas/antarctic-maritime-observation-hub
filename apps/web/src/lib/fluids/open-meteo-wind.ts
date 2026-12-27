// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Viento en vivo de Open-Meteo (modelo público, sin clave) para alimentar el panel «Fluidos /
// Oleaje». Deliberadamente independiente de open-polar-weather.ts (que solo trae rapidez para
// las tres estaciones fijas, no dirección, y tiene su propio contrato de respaldo archivado):
// aquí se pide rapidez y dirección para cualquier punto que el usuario señale en el mapa.
// Sin respaldo archivado: si falla, el panel debe mostrar el estado MANUAL, nunca inventar viento.

export interface LiveWind {
  /** Rapidez del viento a 10 m, m/s (Open-Meteo entrega km/h; aquí ya convertido). */
  speedMs: number;
  /** Dirección DE LA QUE SOPLA el viento, grados desde el norte (convención meteorológica). */
  directionDeg: number;
  validAt: string;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function recentTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const age = Date.now() - Date.parse(value);
  return Number.isFinite(age) && age >= -60 * 60_000 && age <= 3 * 60 * 60_000;
}

/** Trae viento en vivo para un punto. Lanza si el modelo no responde o el valor no es reciente. */
export async function fetchLiveWind(latitude: number, longitude: number, signal?: AbortSignal): Promise<LiveWind> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', latitude.toFixed(3));
  url.searchParams.set('longitude', longitude.toFixed(3));
  url.searchParams.set('current', 'wind_speed_10m,wind_direction_10m');
  url.searchParams.set('wind_speed_unit', 'ms');
  url.searchParams.set('timezone', 'UTC');
  const response = await fetch(url, { cache: 'no-store', signal: signal ?? AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('current' in body)) throw new Error('Formato de viento inesperado');
  const current = (body as { current: unknown }).current;
  if (!current || typeof current !== 'object' || !('time' in current) || typeof current.time !== 'string') {
    throw new Error('Formato de viento inesperado');
  }
  const validAt = `${current.time}Z`;
  if (!recentTime(validAt)) throw new Error('Pronóstico de viento vencido');
  const speedMs = 'wind_speed_10m' in current ? finite((current as Record<string, unknown>).wind_speed_10m) : null;
  const directionDeg = 'wind_direction_10m' in current ? finite((current as Record<string, unknown>).wind_direction_10m) : null;
  if (speedMs === null || directionDeg === null) throw new Error('Viento sin rapidez o dirección');
  return { speedMs, directionDeg, validAt };
}
