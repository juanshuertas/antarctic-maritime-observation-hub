// SPDX-License-Identifier: AGPL-3.0-or-later
// Revisión de la foto en el aparato, antes de enviarla: luz, nitidez, huella y lo que reconoce el modelo.
import { countLabels, loadDetector, type Box } from './detect';
import { sha256, toUrl64 } from './credential';
import { deviceKey, fingerprint } from './passport';

export interface Check { sha256: string; hint: string; labels: string; objects: Box[] }
/** Claridad media (0–1) y varianza del laplaciano sobre 256 px: baja si la foto está movida. */
export function measure(px: Uint8ClampedArray, w: number, h: number) {
  const g = new Float32Array(w * h); let sum = 0; for (let i = 0; i < g.length; i++) { g[i] = (.299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]) / 255; sum += g[i]; }
  let a = 0, b = 0, n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x, v = g[k - 1] + g[k + 1] + g[k - w] + g[k + w] - 4 * g[k]; a += v; b += v * v; n++; }
  return { light: sum / g.length, sharp: (b / n - (a / n) ** 2) * 1000 };
}
export const advise = ({ light, sharp }: { light: number; sharp: number }) => light < .09 ? 'Muy oscura. Busca más luz.' : light > .93 ? 'Demasiado clara. Evita el reflejo del hielo.' : sharp < .35 ? 'Parece movida. Apoya el teléfono y limpia el lente.' : '';
const draw = async (blob: Blob, side: number) => { const i = await createImageBitmap(blob), k = Math.min(1, side / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.max(3, Math.round(i.width * k)); c.height = Math.max(3, Math.round(i.height * k)); c.getContext('2d', { willReadFrequently: true })!.drawImage(i, 0, 0, c.width, c.height); i.close(); return c; };
export async function checkPhoto(blob: Blob): Promise<Pick<Check, 'sha256' | 'hint'>> { const c = await draw(blob, 256), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); return { sha256: await sha256(await blob.arrayBuffer()), hint: advise(measure(d.data, c.width, c.height)) }; }
export async function labelPhoto(blob: Blob, progress: (percent: number) => void) { const detect = await loadDetector(progress), { boxes, people } = await detect(await draw(blob, 640)); return { objects: boxes, labels: countLabels(boxes).join(', '), people: people.length > 0 }; }
/** Sello del registro: firma de la hora, la posición, la nota y las huellas de las fotos con la llave de este aparato. */
export async function sealRecord(record: Record<string, unknown>) {
  try { const keys = await deviceKey(), text = JSON.stringify(record), signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(text)); return { signed: text, signature: toUrl64(signature), public_key: toUrl64(await crypto.subtle.exportKey('raw', keys.publicKey)), key: await fingerprint(await crypto.subtle.exportKey('jwk', keys.publicKey)) }; } catch { return null; }
}
