// SPDX-License-Identifier: AGPL-3.0-or-later
// Profundidad: Depth Anything V2 small (Apache-2.0) en el propio teléfono. Es relativa: no da metros.
import { heavy } from './device';
export type Depth = ((c: HTMLCanvasElement) => Promise<{ data: Float32Array; w: number; h: number }>) & { way: () => string };
type Out = { predicted_depth: { data: Float32Array; dims: number[] } };
let eye: Promise<Depth> | null = null;
export const loadDepth = (say: (p: number) => void) => eye ??= (async (): Promise<Depth> => {
  const { pipeline, env } = await import('@huggingface/transformers'); env.allowLocalModels = false;
  const gpu = await (navigator as unknown as { gpu?: { requestAdapter: () => Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter().catch(() => null), progress_callback = (p: { status: string; progress?: number; total?: number }) => { if (p.status === 'progress' && p.progress && (p.total ?? 0) > 1e6) say(Math.round(p.progress)); };
  const open = async (fast: boolean) => { if (!fast && env.backends.onnx.wasm) env.backends.onnx.wasm.proxy = true; return pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { ...(fast ? { device: 'webgpu' as const, dtype: 'fp16' as const } : { dtype: 'q8' as const }), progress_callback }); };
  let fast = !!gpu?.features.has('shader-f16') && !heavy.failed('profundidad'); if (fast) heavy.start('profundidad');
  let run = await open(fast).catch(e => { if (!fast) throw e; fast = false; return open(false); });
  const read = async (c: HTMLCanvasElement) => { const out = await run(c.toDataURL('image/jpeg', .85)) as unknown as Out, d = out.predicted_depth.dims; return { data: out.predicted_depth.data, w: d[d.length - 1], h: d[d.length - 2] }; };
  // Hay teléfonos que abren el modelo en la tarjeta gráfica y fallan, o dan una imagen vacía, al usarlo. Ahí se pasa al procesador.
  const flat = (a: Float32Array) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i += 31) { if (!Number.isFinite(a[i])) return true; lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } return !(hi > lo); };
  let proven = false; const look = async (c: HTMLCanvasElement) => { if (fast && !proven) { const r = await read(c).catch(() => null); heavy.ok('profundidad'); if (r && !flat(r.data)) { proven = true; return r; } fast = false; run = await open(false); } return read(c); };
  return Object.assign(look, { way: () => fast ? 'tarjeta gráfica' : 'procesador' });
})().catch(e => { eye = null; throw e; });
