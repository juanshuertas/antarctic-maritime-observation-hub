// Prototipo privado del observatorio; no es un proveedor operativo.
export const WIND_TIME = '2026-12-18T12:00:00Z';
export const WIND_LABEL = 'NOAA GFS 1° · 18 dic 2026, 12:00 UTC · análisis modelado, no en vivo';
const NLON = 360, NLAT = 40, MIN_LAT = -89;
const FIXTURE_SHA = 'cb6b4c5db7be84e7611e6d0338aa3d79df6ef6d9df1ea9bf0864151ccd454b41';
type Band = (number | null)[];
type Snapshot = { u10: Band; v10: Band; mslp: Band };
let current: Snapshot | null = null;
let loading: Promise<Snapshot> | null = null;

export function parseSnapshot(input: unknown): Snapshot {
  if (typeof input !== 'object' || input === null) throw new Error('GFS: esquema inválido');
  const f = input as Record<string, unknown>;
  const axis = (a: unknown, n: number, start: number) =>
    Array.isArray(a) && a.length === n && a.every((v, i) => v === start + i);
  const band = (a: unknown): a is Band =>
    Array.isArray(a) && a.length === NLON * NLAT && a.every(v => v === null || typeof v === 'number' && Number.isFinite(v));
  if (f.schema !== 'olea.gfs.atmosphere.v1' || f.timestamp_utc !== WIND_TIME ||
      !axis(f.lat, NLAT, MIN_LAT) || !axis(f.lon, NLON, 0) ||
      !band(f.u10) || !band(f.v10) || !band(f.mslp)) throw new Error('GFS: metadatos de archivo no coinciden');
  return { u10: f.u10, v10: f.v10, mslp: f.mslp };
}

export function sampleSnapshot(snapshot: Snapshot, lng: number, lat: number) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || lat < -88 || lat > -60) return null;
  const lon = ((lng % 360) + 360) % 360;
  const row = Math.floor(lat) - MIN_LAT, col = Math.floor(lon), col1 = (col + 1) % NLON;
  const x = lon - col, y = lat - Math.floor(lat);
  const [a, b, c, d] = [row * NLON + col, row * NLON + col1, (row + 1) * NLON + col, (row + 1) * NLON + col1];
  const interpolate = (v: Band) => {
    const v0 = v[a], v1 = v[b], v2 = v[c], v3 = v[d];
    if (v0 === null || v1 === null || v2 === null || v3 === null) return null;
    return (1 - y) * ((1 - x) * v0 + x * v1) + y * ((1 - x) * v2 + x * v3);
  };
  const u = interpolate(snapshot.u10), v = interpolate(snapshot.v10);
  if (u === null || v === null) return null;
  const hpa = snapshot.mslp[(Math.round(lat) - MIN_LAT) * NLON + Math.round(lon) % NLON];
  return { u, v, speed_ms: Math.hypot(u, v), hpa };
}

export function sampleFrozenWind(lng: number, lat: number) {
  return current ? sampleSnapshot(current, lng, lat) : null;
}

export function loadFrozenWind() {
  if (current) return Promise.resolve(current);
  // La base de Pages se aplica de forma explícita. Nunca usa un proveedor en vivo.
  loading ??= fetch(`${import.meta.env.BASE_URL}data/science/olea_gfs_20261218T1200Z.json`, { credentials: 'omit' })
    .then((r) => { if (!r.ok) throw new Error('GFS archivado no disponible'); return r.arrayBuffer(); })
    .then(async (data) => {
      const digest = await crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      if (hex !== FIXTURE_SHA) throw new Error('GFS: huella del archivo no coincide');
      return JSON.parse(new TextDecoder().decode(data));
    })
    .then(parseSnapshot)
    .then((snapshot) => { current = snapshot; return snapshot; })
    .catch((error: unknown) => { loading = null; throw error; });
  return loading;
}
