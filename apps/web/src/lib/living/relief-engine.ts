// SPDX-License-Identifier: AGPL-3.0-or-later
// Motores del relieve: Blood y Rust compilados a WebAssembly, y TypeScript de respaldo. Los tres tienen la
// misma entrada (relief-kernel.ts) y dan la misma imagen; el mapa usa el primero que carga.
import { P, FRAME_POLAR, FRAME_SPILHAUS, reliefKernel } from './relief-kernel';
import { POLAR_EDGE } from './frame';

export type EngineName = 'blood' | 'rust' | 'ts';
export interface ReliefGrids {
  /** IBCSO v2 (metros) y su rejilla. */
  ibcso: Int16Array; ib: { originLon: number; originLat: number; stepLon: number; stepLat: number; rows: number; cols: number; nodata: number };
  /** ETOPO 2022 (metros) y su tamaño; solo el plano Spilhaus. */
  etopo?: Int16Array; etW?: number; etH?: number;
  /** Malla de direcciones Spilhaus; solo ese plano. */
  nav?: Int16Array;
}
export interface View { frame: 'polar' | 'spilhaus'; w: number; h: number; x0: number; y0: number; step: number }
export interface ReliefEngine { name: EngineName; paint(view: View): Uint8ClampedArray }

const SEA = [[-7000, 3, 14, 34], [-4000, 7, 34, 66], [-1500, 14, 58, 96], [-300, 30, 92, 126], [0, 44, 112, 142]];
const LAND = [[0, 30, 36, 40], [600, 40, 45, 46], [2000, 58, 60, 58], [5000, 92, 92, 90]];
const ICE = [[0, 158, 184, 202], [800, 186, 206, 220], [2500, 214, 228, 238], [4200, 236, 244, 250]];

// Estereográfica polar sur WGS84 (EPSG:3031) y su inversa en serie (Snyder 1987, ec. 3-5), como polar-smoc-field.
const E = 0.0818191908426215, RAD = Math.PI / 180, PHI_C = 71 * RAD;
const conformal = (phi: number) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);
const SCALE = (6378137 * Math.cos(PHI_C)) / Math.sqrt(1 - (E * Math.sin(PHI_C)) ** 2) / conformal(PHI_C);
const E2 = E * E, E4 = E2 * E2, E6 = E4 * E2, E8 = E4 * E4;

export function reliefParams(g: ReliefGrids, v: View): Float64Array {
  const p = new Float64Array(P.length);
  p[P.w] = v.w; p[P.h] = v.h; p[P.x0] = v.x0; p[P.y0] = v.y0; p[P.step] = v.step; p[P.frame] = v.frame === 'polar' ? FRAME_POLAR : FRAME_SPILHAUS;
  p[P.ibLon] = g.ib.originLon; p[P.ibLat] = g.ib.originLat; p[P.ibStepLon] = g.ib.stepLon; p[P.ibStepLat] = g.ib.stepLat; p[P.ibRows] = g.ib.rows; p[P.ibCols] = g.ib.cols; p[P.ibNodata] = g.ib.nodata;
  p[P.ibNorth] = -50; p[P.ibSeam] = 1; p[P.etW] = g.etW ?? 0; p[P.etH] = g.etH ?? 0;
  p[P.polarEdge] = POLAR_EDGE; p[P.polarScale] = SCALE;
  p[P.c2] = E2 / 2 + 5 * E4 / 24 + E6 / 12 + 13 * E8 / 360; p[P.c4] = 7 * E4 / 48 + 29 * E6 / 240 + 811 * E8 / 11520; p[P.c6] = 7 * E6 / 120 + 81 * E8 / 1120; p[P.c8] = 4279 * E8 / 161280;
  p[P.half] = 16_690_000; p[P.nodes] = 269;
  [...SEA, ...LAND, ...ICE].forEach((r, i) => p.set(r, P.ramps + 4 * i));
  return p;
}

/** TypeScript puro: siempre disponible. */
export function tsEngine(g: ReliefGrids): ReliefEngine {
  const empty = new Int16Array(0);
  return { name: 'ts', paint(v) {
    const n = v.w * v.h, out = new Uint8Array(n * 4);
    reliefKernel(g.ibcso, g.etopo ?? empty, g.nav ?? empty, reliefParams(g, v), out, new Float32Array(n), new Uint8Array(n));
    return new Uint8ClampedArray(out.buffer);
  } };
}

interface Exports { memory: WebAssembly.Memory; olea_relief: (...a: number[]) => number; blood_alloc?: (n: number, align: number) => number; olea_alloc?: (n: number) => number; __wasm_call_ctors?: () => void }

/** Blood o Rust en WebAssembly. Las rejillas se copian una vez a la memoria del módulo; cada pedido solo reserva su salida. */
export async function wasmEngine(name: 'blood' | 'rust', bytes: BufferSource, g: ReliefGrids): Promise<ReliefEngine> {
  const { instance } = await WebAssembly.instantiate(bytes, {}), e = instance.exports as unknown as Exports;
  e.__wasm_call_ctors?.();
  const alloc = (n: number) => { const ptr = (e.blood_alloc ? e.blood_alloc(n, 16) : e.olea_alloc!(n)) >>> 0; if (!ptr) throw new Error(`${name}: sin memoria`); return ptr; };
  const put = (src: ArrayBufferView & { length: number; BYTES_PER_ELEMENT: number }) => { if (!src.length) return [0, 0]; const bytes_ = src.length * src.BYTES_PER_ELEMENT, ptr = alloc(bytes_); new Uint8Array(e.memory.buffer, ptr, bytes_).set(new Uint8Array(src.buffer, src.byteOffset, bytes_)); return [ptr, src.length]; };
  const grid = put(g.ibcso), etopo = put(g.etopo ?? new Int16Array(0)), nav = put(g.nav ?? new Int16Array(0));
  // Salida y memoria de trabajo: se reservan una vez por tamaño y se reutilizan.
  let room = 0, out = 0, z = 0, land = 0, par = alloc(P.length * 8);
  return { name, paint(v) {
    const n = v.w * v.h;
    if (n > room) { room = n; out = alloc(n * 4); z = alloc(n * 4); land = alloc(n); par = alloc(P.length * 8); } // la memoria vieja queda: se pide poco y rara vez
    new Float64Array(e.memory.buffer, par, P.length).set(reliefParams(g, v));
    const code = e.olea_relief(grid[0], grid[1], etopo[0], etopo[1], nav[0], nav[1], par, P.length, out, n * 4, z, n, land, n);
    if (code !== 0) throw new Error(`${name}: olea_relief devolvió ${code}`);
    return new Uint8ClampedArray(e.memory.buffer.slice(out, out + n * 4));
  } };
}
