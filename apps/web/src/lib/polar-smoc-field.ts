// Corrientes reales (modelo MeteoFrance SMOC, una sola hora) al sur de ~50° S para las partículas
// y la sonda del mapa. Reemplaza las fórmulas analíticas que antes rellenaban los huecos de los
// derivadores. Producto: scripts/build_polar_smoc_grid.py (física del cuaderno One Ocean 3D V8).
// Donde no hay dato (tierra, plataformas de hielo, fuera de la rejilla) devuelve null.

export interface PolarSmoc {
  half: number; step: number; n: number; nodata: number;
  valid_time_utc: string; model: string; values: Int16Array;
}

// Estereográfica polar sur WGS84 (EPSG:3031, paralelo estándar 71° S), forma cerrada de Snyder.
const A = 6378137, E = 0.0818191908426215, RAD = Math.PI / 180;
const conformal = (phi: number) =>
  Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);
const PHI_C = 71 * RAD;
const SCALE = (A * Math.cos(PHI_C)) / Math.sqrt(1 - (E * Math.sin(PHI_C)) ** 2) / conformal(PHI_C);

export function toPolar(lon: number, lat: number): [number, number] {
  const rho = SCALE * conformal(-lat * RAD);
  return [rho * Math.sin(lon * RAD), rho * Math.cos(lon * RAD)];
}

// Latitud conforme → geodésica en forma cerrada (Snyder 1987, ec. 3-5). Con cuatro términos el error
// es menor que 1e-9 rad (milímetros): igual que la iteración anterior, con un tercio de las funciones
// trascendentes. Se llama por cada píxel del relieve y por cada punto que se mueve en el mapa.
const E2 = E * E, E4 = E2 * E2, E6 = E4 * E2, E8 = E4 * E4;
const C2 = E2 / 2 + 5 * E4 / 24 + E6 / 12 + 13 * E8 / 360, C4 = 7 * E4 / 48 + 29 * E6 / 240 + 811 * E8 / 11520;
const C6 = 7 * E6 / 120 + 81 * E8 / 1120, C8 = 4279 * E8 / 161280;

/** Inversa de toPolar: [lon, lat] en grados. */
export function fromPolar(x: number, y: number): [number, number] {
  const chi = Math.PI / 2 - 2 * Math.atan(Math.hypot(x, y) / SCALE), s2 = Math.sin(2 * chi), c2 = Math.cos(2 * chi);
  const s4 = 2 * s2 * c2, c4 = 1 - 2 * s2 * s2, s6 = s4 * c2 + c4 * s2, s8 = 2 * s4 * c4;
  return [Math.atan2(x, y) / RAD, -(chi + C2 * s2 + C4 * s4 + C6 * s6 + C8 * s8) / RAD];
}

export function parsePolarSmoc(doc: Omit<PolarSmoc, 'values'> & { data: string }): PolarSmoc {
  const text = atob(doc.data);
  const bytes = Uint8Array.from(text, c => c.charCodeAt(0));
  const values = new Int16Array(bytes.buffer);
  if (values.length !== 2 * doc.n * doc.n) throw new Error('polar_smoc_currents: tamaño inesperado');
  return { ...doc, values };
}

export function samplePolarSmoc(f: PolarSmoc, lon: number, lat: number): { u: number; v: number; speed: number } | null {
  if (lat > -40) return null;
  const [x, y] = toPolar(lon, lat);
  const gx = (x + f.half) / f.step, gy = (y + f.half) / f.step;
  const i = Math.floor(gx), j = Math.floor(gy);
  if (i < 0 || j < 0 || i >= f.n - 1 || j >= f.n - 1) return null;
  const tx = gx - i, ty = gy - j, size = f.n * f.n;
  // El nodo más cercano decide si es océano; así no se dibuja sobre tierra ni hielo.
  if (f.values[(j + Math.round(ty)) * f.n + i + Math.round(tx)] === f.nodata) return null;
  let u = 0, v = 0, total = 0;
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const k = (j + b) * f.n + i + a;
    if (f.values[k] === f.nodata) continue;
    const w = (a ? tx : 1 - tx) * (b ? ty : 1 - ty);
    u += w * f.values[k]; v += w * f.values[size + k]; total += w;
  }
  if (total <= 0) return null;
  u /= total * 1000; v /= total * 1000;
  return { u, v, speed: Math.hypot(u, v) };
}

let field: PolarSmoc | null = null;
let pending: Promise<PolarSmoc> | null = null;

export const polarSmoc = () => field;
export function loadPolarSmoc(): Promise<PolarSmoc> {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/science/polar_smoc_currents.json`)
    .then(r => { if (!r.ok) throw new Error(`polar_smoc_currents HTTP ${r.status}`); return r.json(); })
    .then(doc => (field = parsePolarSmoc(doc)))
    .catch(error => { pending = null; throw error; });
  return pending;
}
