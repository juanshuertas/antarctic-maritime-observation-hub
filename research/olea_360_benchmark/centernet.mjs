// CenterNet COCO (from @vladmandic/human, MIT) for local measurement only.
import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-wasm';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
setWasmPaths(here + 'node_modules/@tensorflow/tfjs-backend-wasm/dist/');
await tf.setBackend(process.env.TFB || 'wasm'); await tf.ready();
const labels = JSON.parse(readFileSync(here + 'labels.json'));
const j = JSON.parse(readFileSync(here + 'centernet.json'));
const bin = readFileSync(here + 'centernet.bin');
const model = await tf.loadGraphModel(tf.io.fromMemory({ modelTopology: j.modelTopology, weightSpecs: j.weightsManifest[0].weights, weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) }));
export const SCALE = Number(process.env.SCALE || 1);
/** rgb: Uint8 RGB(A) array, w, h, channels. Returns boxes relative to the image. */
export async function detect(px, w, h, ch = 4, min = 0.3) {
  const out = tf.tidy(() => { let t = tf.tensor3d(Float32Array.from(px), [h, w, ch]).slice([0, 0, 0], [h, w, 3]); t = tf.image.resizeBilinear(t.expandDims(0), [512, 512]); if (SCALE !== 1) t = t.mul(SCALE); return model.execute(t, 'tower_0/detections'); });
  const d = (await out.array())[0]; out.dispose();
  const boxes = d.filter(r => r[4] >= min && !Number.isNaN(r[5])).map(r => ({ label: labels[r[5]], score: r[4], x: r[0] / 512, y: r[1] / 512, w: (r[2] - r[0]) / 512, h: (r[3] - r[1]) / 512 }));
  const kept = []; for (const b of boxes.sort((a, c) => c.score - a.score)) if (kept.every(k => k.label !== b.label || iou(k, b) < .5)) kept.push(b); return kept;
}
export const iou = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a.w * a.h + b.w * b.h - i); };
