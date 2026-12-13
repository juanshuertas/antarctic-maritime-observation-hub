// Campo de corrientes superficiales en la proyección Spilhaus (ESRI:54099) y trazadores
// advectados por él. El campo lo construye services/backend/app/ocean/spilhaus_currents.py
// (a diario el job «currents» de ocean-forecasts.yml en data/live/ocean/; copia estática de
// respaldo con scripts/build_spilhaus_currents.py en data/science/) a partir de
// Open-Meteo Marine (MeteoFrance SMOC 0,08°, corriente total: euleriana + oleaje + marea)
// para UNA hora válida. Aquí solo se integra ese campo congelado: las partículas siguen las
// líneas de corriente de esa hora, no son un pronóstico de deriva.

export type XY = [number, number];

export interface CurrentFieldMeta {
  half: number;
  n: number;
  nodata: number;
  valid_time_utc: string;
  model: string;
  sample_count: number;
  speed_m_s: { median: number; p95: number; max: number };
  /** SHA-256 del .bin que acompaña a este JSON. */
  bin_sha256?: string;
}

export interface CurrentField {
  meta: CurrentFieldMeta;
  n: number;
  half: number;
  step: number;
  /** Velocidad proyectada (metros ESRI:54099 por segundo real). */
  vx: Float32Array;
  vy: Float32Array;
  /** Corriente real hacia el este / norte (m/s). */
  u: Float32Array;
  v: Float32Array;
  valid: Uint8Array;
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = new Uint8Array(await subtle.digest('SHA-256', buffer));
  return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Carga el primer campo válido de la lista de carpetas, en orden de preferencia (la copia
 * diaria de data/live/ocean/ antes que la estática de data/science/). Una carpeta sin el
 * archivo, o cuyo .bin no coincide con el SHA-256 que declara su JSON (p. ej. una
 * publicación a medias), se descarta y se prueba la siguiente.
 */
export async function loadCurrentField(
  sources: { base: string; init?: RequestInit }[], signal?: AbortSignal,
): Promise<{ meta: CurrentFieldMeta; field: CurrentField; base: string }> {
  let last: unknown = new Error('spilhaus_currents: sin fuentes');
  for (const { base, init } of sources) {
    try {
      const get = async (name: string) => {
        const r = await fetch(base + name, { ...init, signal });
        if (!r.ok) throw new Error(`${base}${name}: HTTP ${r.status}`);
        return r;
      };
      const [meta, buffer] = await Promise.all([
        get('spilhaus_currents.json').then(r => r.json() as Promise<CurrentFieldMeta>),
        get('spilhaus_currents.bin').then(r => r.arrayBuffer()),
      ]);
      if (meta.bin_sha256) {
        const digest = await sha256Hex(buffer);
        if (digest && digest !== meta.bin_sha256) throw new Error(`${base}spilhaus_currents.bin: SHA-256 distinto`);
      }
      return { meta, field: parseCurrentField(meta, buffer), base };
    } catch (error) {
      if (signal?.aborted) throw error;
      last = error;
    }
  }
  throw last;
}

export function parseCurrentField(meta: CurrentFieldMeta, buffer: ArrayBuffer): CurrentField {
  const { n, half, nodata } = meta;
  const raw = new Int16Array(buffer);
  if (raw.length !== 4 * n * n) throw new Error('spilhaus_currents.bin: tamaño inesperado');
  const plane = () => new Float32Array(n * n);
  const vx = plane(), vy = plane(), u = plane(), v = plane(), valid = new Uint8Array(n * n);
  const size = n * n;
  for (let i = 0; i < size; i++) {
    if (raw[i] === nodata) continue;
    valid[i] = 1;
    vx[i] = raw[i] / 1000;
    vy[i] = raw[size + i] / 1000;
    u[i] = raw[2 * size + i] / 1000;
    v[i] = raw[3 * size + i] / 1000;
  }
  return { meta, n, half, step: (2 * half) / (n - 1), vx, vy, u, v, valid };
}

/**
 * Interpolación bilineal. Junto a la costa usa solo los nodos con dato si suman al menos la
 * mitad del peso; si no, devuelve false (tierra o fuera de cobertura).
 */
function bilinear(field: CurrentField, x: number, y: number, a: Float32Array, b: Float32Array, out: XY): boolean {
  const { n, half, step, valid } = field;
  const fx = (x + half) / step, fy = (y + half) / step;
  const i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return false;
  const tx = fx - i, ty = fy - j;
  let wsum = 0, sa = 0, sb = 0;
  for (let dy = 0; dy <= 1; dy++) {
    for (let dx = 0; dx <= 1; dx++) {
      const k = (j + dy) * n + i + dx;
      if (!valid[k]) continue;
      const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
      wsum += w; sa += w * a[k]; sb += w * b[k];
    }
  }
  if (wsum < 0.5) return false;
  out[0] = sa / wsum; out[1] = sb / wsum;
  return true;
}

export function sampleProjected(field: CurrentField, x: number, y: number, out: XY = [0, 0]): XY | null {
  return bilinear(field, x, y, field.vx, field.vy, out) ? out : null;
}

/** Corriente real en un punto: rapidez (m/s) y rumbo hacia el que fluye (° desde el norte). */
export function sampleReal(field: CurrentField, x: number, y: number): { speed: number; toward: number } | null {
  const out: XY = [0, 0];
  if (!bilinear(field, x, y, field.u, field.v, out)) return null;
  const speed = Math.hypot(out[0], out[1]);
  return { speed, toward: ((Math.atan2(out[0], out[1]) * 180) / Math.PI + 360) % 360 };
}

/** Un paso de punto medio (RK2) de dt segundos reales. Devuelve false si sale del agua. */
export function advectRK2(field: CurrentField, p: XY, dt: number): boolean {
  const k1: XY = [0, 0], k2: XY = [0, 0];
  if (!bilinear(field, p[0], p[1], field.vx, field.vy, k1)) return false;
  const mx = p[0] + k1[0] * dt * 0.5, my = p[1] + k1[1] * dt * 0.5;
  if (!bilinear(field, mx, my, field.vx, field.vy, k2)) return false;
  const x = p[0] + k2[0] * dt, y = p[1] + k2[1] * dt;
  if (!bilinear(field, x, y, field.vx, field.vy, k1)) return false;
  p[0] = x; p[1] = y;
  return true;
}

/**
 * Segundos reales simulados por segundo de animación: una corriente de `referenceSpeed` m/s
 * recorre `pixelsPerSecond` px/s en pantalla a cualquier zoom. Se muestra en la leyenda.
 */
export function simulatedSecondsPerSecond(scalePxPerMetre: number, pixelsPerSecond = 36, referenceSpeed = 0.3): number {
  return pixelsPerSecond / (referenceSpeed * scalePxPerMetre);
}

/** Tramos de rapidez real (m/s) para colorear; colores legibles sobre el océano oscuro. */
export const CURRENT_SPEED_BINS = [0.1, 0.2, 0.35, 0.5, 0.8];
export const CURRENT_SPEED_COLORS = ['#2b6f8c', '#2fa2b8', '#4fd1c5', '#a3ecd6', '#eef8c4', '#ffcf6e'];

export function speedBin(speed: number): number {
  let k = 0;
  while (k < CURRENT_SPEED_BINS.length && speed >= CURRENT_SPEED_BINS[k]) k++;
  return k;
}

/** Sistema de trazadores en arreglos planos (sin objetos por partícula). */
export class CurrentParticles {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly bin: Uint8Array;
  readonly alive: Uint8Array;
  readonly count: number;
  private random: () => number;
  constructor(count: number, random: () => number = Math.random) {
    this.count = count; this.random = random;
    this.x = new Float32Array(count); this.y = new Float32Array(count);
    this.px = new Float32Array(count); this.py = new Float32Array(count);
    this.age = new Float32Array(count); this.life = new Float32Array(count);
    this.bin = new Uint8Array(count); this.alive = new Uint8Array(count);
  }

  /** Siembra uniforme en la ventana visible (metros proyectados), solo donde hay agua con dato. */
  spawn(field: CurrentField, k: number, bounds: [number, number, number, number], stagger = false): boolean {
    const [x0, y0, x1, y1] = bounds;
    const out: XY = [0, 0];
    for (let tries = 0; tries < 12; tries++) {
      const x = x0 + (x1 - x0) * this.random(), y = y0 + (y1 - y0) * this.random();
      if (!sampleProjected(field, x, y, out)) continue;
      this.x[k] = this.px[k] = x; this.y[k] = this.py[k] = y;
      this.life[k] = 2.2 + 2.6 * this.random();
      this.age[k] = stagger ? this.life[k] * this.random() : 0;
      this.alive[k] = 1;
      return true;
    }
    this.alive[k] = 0;
    return false;
  }

  seed(field: CurrentField, bounds: [number, number, number, number]) {
    for (let k = 0; k < this.count; k++) this.spawn(field, k, bounds, true);
  }

  /**
   * Avanza dtAnim segundos de animación (= dtAnim·rate segundos reales). Subdivide el paso
   * para no mover una partícula más de ~maxStep metros por subpaso.
   */
  step(field: CurrentField, dtAnim: number, rate: number, bounds: [number, number, number, number], maxStep: number) {
    const p: XY = [0, 0], uv: XY = [0, 0];
    const dt = dtAnim * rate;
    const fastest = Math.max(1e-3, field.meta.speed_m_s.max) * 3;
    // Conserva todo el tiempo visible y aumenta el presupuesto para fotogramas lentos.
    const frameSlices = Math.max(1, Math.ceil(dtAnim / 0.05));
    const substeps = Math.min(6 * frameSlices, Math.max(frameSlices, Math.ceil((fastest * dt) / maxStep)));
    const h = dt / substeps;
    const [x0, y0, x1, y1] = bounds;
    for (let k = 0; k < this.count; k++) {
      this.age[k] += dtAnim;
      if (!this.alive[k] || this.age[k] > this.life[k]) { this.spawn(field, k, bounds); continue; }
      this.px[k] = this.x[k]; this.py[k] = this.y[k];
      p[0] = this.x[k]; p[1] = this.y[k];
      let ok = true;
      for (let s = 0; s < substeps && ok; s++) ok = advectRK2(field, p, h);
      if (!ok || p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) { this.spawn(field, k, bounds); continue; }
      this.x[k] = p[0]; this.y[k] = p[1];
      this.bin[k] = bilinear(field, p[0], p[1], field.u, field.v, uv) ? speedBin(Math.hypot(uv[0], uv[1])) : 0;
    }
  }
}
