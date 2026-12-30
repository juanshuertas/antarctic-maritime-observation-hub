// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que cambia de un teléfono a otro: permisos, inclinación, grabación y fotos muy grandes.
type Asks = { requestPermission?: () => Promise<string> };
const sensor = () => (typeof window === 'undefined' ? undefined : window.DeviceOrientationEvent as unknown as Asks | undefined);
/** En iPhone y iPad los sensores se piden con un toque. En los demás no hace falta. */
export const motionNeedsTap = () => !!sensor()?.requestPermission;
export async function askMotion(): Promise<'si' | 'no' | 'sin sensor'> { const D = sensor(); if (!D) return 'sin sensor'; if (!D.requestPermission) return 'si'; try { return await D.requestPermission() === 'granted' ? 'si' : 'no'; } catch { return 'no'; } }
/** Giro de la pantalla en grados. iOS anterior a 16.4 no trae `screen.orientation`. */
export const screenTurn = () => { const old = (window as unknown as { orientation?: number }).orientation; return window.screen.orientation?.angle ?? (typeof old === 'number' ? (old + 360) % 360 : 0); };
const D = Math.PI / 180;
/** Inclinación en grados, vista desde la pantalla: `side` de lado y `front` de frente.
 * Sale de la gravedad y no de los ángulos sueltos: con el teléfono parado, `gamma` salta de -90 a 90 y el brillo brincaba. */
export function tiltOf(beta: number, gamma: number, turn = 0): { side: number; front: number } {
  const b = beta * D, g = gamma * D, k = turn * D, x = Math.cos(b) * Math.sin(g), y = -Math.sin(b), z = -Math.cos(b) * Math.cos(g), sx = x * Math.cos(k) - y * Math.sin(k), sy = x * Math.sin(k) + y * Math.cos(k);
  return { side: Math.asin(Math.max(-1, Math.min(1, sx))) / D, front: Math.atan2(-sy, -z) / D };
}
/** Diferencia entre dos ángulos por el camino corto. */
export const turnDiff = (a: number, b: number) => ((a - b + 540) % 360 + 360) % 360 - 180;

/** Por qué no abrió la cámara o el micrófono, y qué hacer. */
export function whyNot(e: unknown, video: boolean): string {
  const what = video ? 'la cámara y el micrófono' : 'el micrófono', name = (e as { name?: string } | null)?.name ?? '';
  if (typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia || name === 'NoMedia') return `Este navegador no da acceso a ${what}. Si abriste el enlace desde WhatsApp o Instagram, ábrelo en Chrome o Safari.`;
  if (name === 'NotAllowedError' || name === 'SecurityError') return `Falta el permiso para ${what}. Dalo en los ajustes del sitio y vuelve a tocar.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return video ? 'Este aparato no tiene cámara frontal o micrófono.' : 'Este aparato no tiene micrófono.';
  if (name === 'NotReadableError' || name === 'AbortError') return `Otra aplicación está usando ${what}. Ciérrala y vuelve a tocar.`;
  return `No se pudo abrir ${what}.`;
}
export interface Take { stream: MediaStream; stop: () => void; done: Promise<{ file: Blob; sound: Blob; cut: boolean }> }
/** Abre cámara y micrófono y graba. El sonido se graba también aparte: Safari no siempre deja sacarlo del video. */
export async function startTake(withFace: boolean, seconds: number): Promise<Take> {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error('sin grabadora'), { name: 'NoMedia' });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: false }, video: withFace && { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 } } }), off = () => stream.getTracks().forEach(t => t.stop());
  try {
    const reel = (s: MediaStream, o?: MediaRecorderOptions) => { const r = new MediaRecorder(s, o), parts: Blob[] = []; r.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; const end = new Promise<Blob>((ok, no) => { r.onstop = () => ok(new Blob(parts, { type: r.mimeType || parts[0]?.type || (withFace ? 'video/mp4' : 'audio/mp4') })); r.onerror = () => no(new Error('grabadora')); }); return { r, end }; };
    const main = reel(stream, withFace ? { videoBitsPerSecond: 8_000_000 } : undefined); let extra: ReturnType<typeof reel> | null = null; if (withFace) try { extra = reel(new MediaStream(stream.getAudioTracks())); } catch { extra = null; }
    let cut = false; const stop = () => { for (const q of [extra, main]) if (q && q.r.state !== 'inactive') q.r.stop(); }, limit = setTimeout(stop, seconds * 1000);
    // Una llamada o cambiar de aplicación corta la cámara: se guarda lo que alcanzó.
    for (const t of stream.getTracks()) t.addEventListener('ended', () => { cut = true; stop(); });
    try { extra?.r.start(); } catch { extra = null; } main.r.start();
    const done = Promise.all([main.end, extra?.end.catch(() => null) ?? null]).then(([file, sound]) => ({ file, sound: sound?.size ? sound : file, cut })).finally(() => { clearTimeout(limit); off(); }); return { stream, stop, done };
  } catch (e) { off(); throw e; }
}
/** Lee el sonido del video y, si ese navegador no puede, el que se grabó aparte. */
export async function soundOf(ctx: AudioContext, ...files: Blob[]): Promise<AudioBuffer | null> { for (const f of files) { const b = await f.arrayBuffer().then(a => ctx.decodeAudioData(a)).catch(() => null); if (b && b.duration > .05) return b; } return null; }

/** iPhone, iPad y teléfonos Android. */
export const isPhone = () => /iPhone|iPad|iPod|Android|Mobi/i.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
/** Abre una foto y la deja en un lienzo que quepa en la memoria del aparato. Prueba dos caminos: no todos abren lo mismo. */
export async function openPhoto(blob: Blob, max = isPhone() ? 3072 : 4096): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'), put = (from: CanvasImageSource, w: number, h: number) => { if (!w || !h) throw new Error('foto vacía'); const k = Math.min(1, max / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d', { willReadFrequently: true }); if (!g) throw new Error('sin lienzo'); g.drawImage(from, 0, 0, c.width, c.height); return c; };
  const url = URL.createObjectURL(blob), img = new Image(); try { img.src = url; await img.decode(); return put(img, img.naturalWidth, img.naturalHeight); } catch { const b = await createImageBitmap(blob); try { return put(b, b.width, b.height); } finally { b.close(); } } finally { URL.revokeObjectURL(url); }
}
/** Un modelo que no cabe cierra la pestaña sin avisar. Se deja una marca al empezar, que se quita al terminar o al salir por las buenas: si sigue ahí la próxima vez, se usa el camino liviano. */
export const heavy = {
  key: (id: string) => `olea-pesado-${id}`,
  /** La marca vence a la semana: un navegador nuevo merece otra oportunidad. */
  failed(id: string) { try { const at = localStorage.getItem(this.key(id)); return !!at && Date.now() - Date.parse(at) < 7 * 864e5; } catch { return false; } },
  start(id: string) { try { localStorage.setItem(this.key(id), new Date().toISOString()); } catch { return; } const leave = () => { if (document.hidden) this.ok(id); }; addEventListener('pagehide', () => this.ok(id), { once: true }); document.addEventListener('visibilitychange', leave); },
  ok(id: string) { try { localStorage.removeItem(this.key(id)); } catch { /* igual */ } },
};
