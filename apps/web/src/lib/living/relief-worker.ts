// SPDX-License-Identifier: AGPL-3.0-or-later
// El relieve del Ojo Polar, fuera del hilo del mapa. Carga el núcleo de Blood (WebAssembly); si no puede,
// el de Rust; si tampoco, el de TypeScript. Los tres dan la misma imagen (scripts/test-relieve.mjs).
import bloodUrl from '../../wasm/olea-relieve/olea_relieve_blood.wasm?url';
import rustUrl from '../../wasm/olea-relieve/olea_relieve_rust.wasm?url';
import { tsEngine, wasmEngine, type ReliefEngine, type ReliefGrids, type View } from './relief-engine';

export type ReliefAsk = { type: 'init'; grids: ReliefGrids } | { type: 'paint'; id: number; view: View };
export type ReliefAnswer = { type: 'ready'; engine: ReliefEngine['name']; tried: string[] } | { type: 'done'; id: number; w: number; h: number; pixels: ArrayBuffer; ms: number } | { type: 'fail'; id: number; error: string };

let engine: Promise<ReliefEngine> | null = null;
const scope = self as unknown as { postMessage: (m: ReliefAnswer, t?: Transferable[]) => void; onmessage: ((e: MessageEvent<ReliefAsk>) => void) | null };

scope.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    const tried: string[] = [];
    engine = (async () => {
      for (const [name, url] of [['blood', bloodUrl], ['rust', rustUrl]] as const) {
        try { const bytes = await fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }); return await wasmEngine(name, bytes, data.grids); }
        catch (e) { tried.push(`${name}: ${(e as Error).message}`); }
      }
      return tsEngine(data.grids);
    })();
    const e = await engine; scope.postMessage({ type: 'ready', engine: e.name, tried });
    return;
  }
  try {
    const e = await engine!, t0 = performance.now(), img = e.paint(data.view);
    scope.postMessage({ type: 'done', id: data.id, w: data.view.w, h: data.view.h, pixels: img.buffer as ArrayBuffer, ms: performance.now() - t0 }, [img.buffer as ArrayBuffer]);
  } catch (e) { scope.postMessage({ type: 'fail', id: data.id, error: (e as Error).message }); }
};
