// SPDX-License-Identifier: AGPL-3.0-or-later
// Subtítulos desde la voz, en el propio aparato. Whisper tiny (OpenAI, MIT) en ONNX. El audio no se sube a ninguna parte.
import type { Lang } from './stories';
import type { Word } from './director';
type Out = { chunks?: { text: string; timestamp: [number, number | null] }[] };
let model: Promise<(a: Float32Array, o: object) => Promise<Out>> | null = null;
export async function listen(voice: AudioBuffer, lang: Lang, tell: (percent: number) => void): Promise<Word[]> {
  model ??= (async () => { const { pipeline, env } = await import('@huggingface/transformers'); env.allowLocalModels = false; if (env.backends.onnx.wasm) env.backends.onnx.wasm.proxy = true; return await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny_timestamped', { dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' }, progress_callback: (p: { status: string; progress?: number }) => { if (p.status === 'progress' && p.progress) tell(Math.round(p.progress)); } }) as unknown as (a: Float32Array, o: object) => Promise<Out>; })().catch(e => { model = null; throw e; });
  const run = await model, c = new OfflineAudioContext(1, Math.ceil(voice.duration * 16000), 16000), s = c.createBufferSource(); s.buffer = voice; s.connect(c.destination); s.start(); const mono = (await c.startRendering()).getChannelData(0);
  const out = await run(mono, { language: lang === 'es' ? 'spanish' : 'english', task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30, max_new_tokens: Math.ceil(Math.min(30, voice.duration) * 9) + 12 }); // el tope evita que se quede repitiendo una frase
  return (out.chunks ?? []).map(q => ({ text: q.text.trim(), t0: q.timestamp[0], t1: q.timestamp[1] ?? q.timestamp[0] + .3 })).filter(q => q.text && q.t0 < voice.duration);
}
/** Corregir el texto sin perder los tiempos: cada palabra nueva toma el lugar de la que estaba ahí. */
export function rewrite(old: Word[], text: string): Word[] { const next = text.split(/\s+/).filter(Boolean), n = next.length, m = old.length, at = (x: number) => { const i = Math.min(m - 1, Math.floor(x)); return old[i].t0 + (old[i].t1 - old[i].t0) * Math.min(1, x - i); }; return next.map((w, i) => n === m ? { ...old[i], text: w } : { text: w, t0: at(i / n * m), t1: at((i + 1) / n * m) }); }
