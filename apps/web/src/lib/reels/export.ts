// SPDX-License-Identifier: AGPL-3.0-or-later
// Exportar: cuadro a cuadro con WebCodecs y MP4. Si el navegador no puede, graba el lienzo en tiempo real.
import { ArrayBufferTarget, Muxer } from '../../vendor/mp4-muxer/mp4-muxer.mjs';
import { FPS, type Stage } from './director';
export interface Clip { blob: Blob; ext: 'mp4' | 'webm'; how: string; sound: 'aac' | 'opus' | 'none' }
type Tell = (done: number, total: number) => void;
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];

async function pick(w: number, h: number) { if (!('VideoEncoder' in window)) return null; for (const codec of CODECS) { const config: VideoEncoderConfig = { codec, width: w, height: h, bitrate: 12_000_000, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config; } return null; }
async function pickSound() { if (!('AudioEncoder' in window)) return null; for (const [codec, id] of [['mp4a.40.2', 'aac'], ['opus', 'opus']] as const) { const config = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160_000 }; if ((await AudioEncoder.isConfigSupported(config).catch(() => null))?.supported) return { config, id }; } return null; }

/** Con tarjeta gráfica gana el lienzo acelerado; sin ella, el de memoria es muchas veces más rápido. Se mide y se elige. */
async function quickest(stage: Stage) {
  const tries = []; for (const willReadFrequently of [true, false]) { const canvas = document.createElement('canvas'); canvas.width = stage.w; canvas.height = stage.h; const g = canvas.getContext('2d', { alpha: false, willReadFrequently })!; stage.draw(g, 0); const t = performance.now(); for (let i = 1; i < 4; i++) { stage.draw(g, i / FPS); const f = new VideoFrame(canvas, { timestamp: 0 }); await f.copyTo(new Uint8Array(f.allocationSize())); f.close(); } tries.push({ canvas, g, ms: performance.now() - t }); if (tries[0].ms < 60) break; }
  return tries.sort((a, b) => a.ms - b.ms)[0];
}
export async function exportClip(stage: Stage, sound: AudioBuffer | null, tell: Tell, signal: AbortSignal): Promise<Clip> {
  const { w, h } = stage, video = await pick(w, h); if (!video) return record(stage, sound, tell, signal);
  const audio = sound ? await pickSound() : null, frames = Math.round(stage.length * FPS), { canvas, g } = await quickest(stage), target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: w, height: h, frameRate: FPS }, ...(audio ? { audio: { codec: audio.id, sampleRate: 48000, numberOfChannels: 2 } } : {}) }); let broken: unknown = null; const fail = (e: unknown) => { broken ??= e; };
  const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: fail }); ve.configure(video);
  if (audio && sound) { const ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: fail }); ae.configure(audio.config); const size = 4800, L = sound.getChannelData(0), R = sound.getChannelData(sound.numberOfChannels > 1 ? 1 : 0); for (let i = 0; i < L.length; i += size) { const n = Math.min(size, L.length - i), data = new Float32Array(n * 2); data.set(L.subarray(i, i + n)); data.set(R.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: i / 48000 * 1e6, data }); ae.encode(a); a.close(); } await ae.flush(); ae.close(); }
  try {
    for (let i = 0; i < frames; i++) { if (signal.aborted) throw new DOMException('cancelado', 'AbortError'); if (broken) throw broken; await stage.face?.ready(i / FPS); stage.draw(g, i / FPS); const frame = new VideoFrame(canvas, { timestamp: Math.round(i / FPS * 1e6), duration: Math.round(1e6 / FPS) }); ve.encode(frame, { keyFrame: i % 60 === 0 }); frame.close(); tell(i + 1, frames); while (ve.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4)); if (i % 3 === 0) await new Promise(r => setTimeout(r)); }
    await ve.flush(); if (broken) throw broken; muxer.finalize();
  } finally { if (ve.state !== 'closed') ve.close(); }
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4', how: 'WebCodecs H.264', sound: audio?.id ?? 'none' };
}
async function record(stage: Stage, sound: AudioBuffer | null, tell: Tell, signal: AbortSignal): Promise<Clip> {
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t)); if (!type) throw new Error('Este navegador no sabe grabar video.');
  const canvas = document.createElement('canvas'); canvas.width = stage.w; canvas.height = stage.h; const g = canvas.getContext('2d', { alpha: false })!, stream = canvas.captureStream(FPS), ctx = new AudioContext(), src = ctx.createBufferSource(), pipe = ctx.createMediaStreamDestination(); if (sound) { src.buffer = sound; src.connect(pipe); stream.addTrack(pipe.stream.getAudioTracks()[0]); }
  stage.draw(g, 0); const parts: Blob[] = [], rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 }), done = new Promise<void>(r => { rec.onstop = () => r(); }); rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.start(500); if (sound) src.start(); const t0 = performance.now(), frames = Math.round(stage.length * FPS);
  await new Promise<void>((ok, no) => { const tick = () => { const t = (performance.now() - t0) / 1000; if (signal.aborted) { rec.stop(); no(new DOMException('cancelado', 'AbortError')); return; } if (t >= stage.length) { rec.stop(); ok(); return; } void stage.face?.ready(t + .1); stage.draw(g, t); tell(Math.floor(t * FPS), frames); requestAnimationFrame(tick); }; tick(); }).finally(() => ctx.close());
  await done; const mp4 = type.includes('mp4'); return { blob: new Blob(parts, { type: type.split(';')[0] }), ext: mp4 ? 'mp4' : 'webm', how: 'MediaRecorder', sound: sound ? mp4 ? 'aac' : 'opus' : 'none' };
}
export async function coverImage(stage: Stage, at: number) { const c = document.createElement('canvas'); c.width = stage.w; c.height = stage.h; await stage.face?.ready(at); stage.draw(c.getContext('2d', { alpha: false, willReadFrequently: true })!, at); return new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('sin imagen')), 'image/png')); }
