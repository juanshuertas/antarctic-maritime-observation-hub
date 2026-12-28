// SPDX-License-Identifier: AGPL-3.0-or-later
// Fotos reales de satélite de la zona del reporte: NASA GIBS, dominio público. Se busca el último
// día con luz y sin huecos; si no llega ninguna, la página no sale.
import { toPolar } from '../polar-smoc-field';
import { FluidView, loadFluid } from '../living/fluid';
import { imageUrl, type Box, type Sensor } from '../living/satellites';
export interface Sky { title: string; note: string; date: string; image: string; km: number; source: string; facts?: [number, string][] }
const DAY = 864e5, EDGE = 4_194_304;
/** Caja de la zona con la proporción pedida, en metros del plano polar. */
export function frameOf(ring: [number, number][], ratio: number, pad = 1.06): Box {
  const p: [number, number][] = []; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; for (let k = 0; k < 12; k++) p.push(toPolar(a[0] + (Math.abs(b[0] - a[0]) > 180 ? 0 : (b[0] - a[0]) * k / 12), a[1] + (b[1] - a[1]) * k / 12)); });
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]); let w = (Math.max(...xs) - Math.min(...xs)) * pad, h = (Math.max(...ys) - Math.min(...ys)) * pad; const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  if (w / h > ratio) h = w / ratio; else w = h * ratio; const k = Math.min(1, 2 * EDGE / Math.max(w, h)); w *= k; h *= k; const x = Math.max(-EDGE + w / 2, Math.min(EDGE - w / 2, cx)), y = Math.max(-EDGE + h / 2, Math.min(EDGE - h / 2, cy)); return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
}
const url = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
async function take(id: string, date: string, box: Box, w: number, h: number, photo: boolean): Promise<string | null> {
  const r = await fetch(imageUrl({ id } as Sensor, date, box, w, h, photo ? 'image/jpeg' : 'image/png'), { signal: AbortSignal.timeout(20_000) }); if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) return null;
  const b = await r.blob(), m = await createImageBitmap(b), c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.drawImage(m, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let good = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 20 && d[i] + d[i + 1] + d[i + 2] > (photo ? 5 : 45)) good++;
  return good / 4096 > (photo ? .86 : .3) ? url(b) : null;
}
/** El día menos nublado: entre los que cubren la zona, el que se ve más oscuro en miniatura (la nube es blanca). */
async function clearest(from: number, back: number, box: Box): Promise<number[]> {
  const days = await Promise.all(Array.from({ length: back }, async (_, i) => { const date = new Date(from - (i + 1) * DAY).toISOString().slice(0, 10); try { const m = await createImageBitmap(await (await fetch(imageUrl({ id: PHOTO[0] } as Sensor, date, box, 96, 96, 'image/jpeg'), { signal: AbortSignal.timeout(15_000) })).blob()), c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d')!; g.drawImage(m, 0, 0); const d = g.getImageData(0, 0, 96, 96).data; let sum = 0, black = 0; for (let k = 0; k < d.length; k += 4) { const q = d[k] + d[k + 1] + d[k + 2]; sum += q; if (q < 6) black++; } return { i, sum, black: black / 9216 }; } catch { return { i, sum: Infinity, black: 1 }; } }));
  return days.filter(d => d.black < .1).sort((a, b) => a.sum - b.sum).map(d => d.i + 1);
}
async function latest(ids: string[], from: number, back: number, box: Box, w: number, h: number, photo: boolean) { const order = photo ? await clearest(from, back, box) : Array.from({ length: back }, (_, i) => i + 1); for (const k of order.slice(0, 3)) { const date = new Date(from - k * DAY).toISOString().slice(0, 10); for (const id of ids) { const image = await take(id, date, box, w, h, photo).catch(() => null); if (image) return { image, date }; } } return null; }
const PHOTO = ['VIIRS_NOAA20_CorrectedReflectance_TrueColor'];
/** El mar de la zona como fluido: corriente por altimetría y temperatura, sobre el relieve. */
async function waterShot(box: Box): Promise<Sky | null> {
  if (!FluidView.supported()) return null; const D = `${import.meta.env.BASE_URL}data/`, f = await loadFluid([D + 'live/ocean/', D + 'science/']), c = document.createElement('canvas'), size = 900, k = size / (box[2] - box[0]), v = new FluidView(c, f, true), out = document.createElement('canvas'); out.width = out.height = size; const g = out.getContext('2d')!;
  const relief = await createImageBitmap(await (await fetch(D + 'science/antartida_hielo.webp')).blob()), u = relief.width / 9.048e6; g.fillStyle = '#010150'; g.fillRect(0, 0, size, size); g.drawImage(relief, (box[0] + 4.524e6) * u, (4.524e6 - box[3]) * u, (box[2] - box[0]) * u, (box[3] - box[1]) * u, 0, 0, size, size);
  v.draw(size, size, k, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 900, 1); g.drawImage(c, 0, 0, size, size);
  let n = 0, top = 0, cold = 99, warm = -99; const p = f.field; for (let j = 0; j < p.n; j++) for (let i = 0; i < p.n; i++) { const x = -p.half + i * p.step, y = -p.half + j * p.step, q = j * p.n + i; if (x < box[0] || x > box[2] || y < box[1] || y > box[3] || Number.isNaN(p.u[q])) continue; n++; top = Math.max(top, Math.hypot(p.u[q], p.v[q])); if (!Number.isNaN(f.sst[q])) { cold = Math.min(cold, f.sst[q]); warm = Math.max(warm, f.sst[q]); } } v.dispose();
  if (n < 40) return null; return { title: 'Así se mueve el agua', note: 'Color: temperatura. Hebra larga: agua rápida', date: f.meta.current.time_utc.slice(0, 10), image: out.toDataURL('image/jpeg', .9), km: (box[2] - box[0]) / 1000, source: 'NOAA, altimetría y OISST. Relieve: IBCSO v2', facts: [[top, 'm/s, el agua más rápida'], [cold, '°C, la más fría'], [warm, '°C, la más tibia']] };
}
export async function skyShots(ring: [number, number][]): Promise<Sky[]> {
  const now = Date.now(), tall = frameOf(ring, 210 / 297), wide = frameOf(ring, 1.5), half = frameOf(ring, 1), km = (b: Box) => (b[2] - b[0]) / 1000, NASA = 'NASA GIBS, dominio público';
  const [cover, today, before, heat] = await Promise.all([
    latest(PHOTO, now, 9, tall, 1000, 1414, true), latest(PHOTO, now, 9, wide, 1500, 1000, true), latest(PHOTO, now - 365 * DAY + 4 * DAY, 9, wide, 1500, 1000, true),
    latest(['VIIRS_NOAA20_Brightness_Temp_BandI5_Day', 'MODIS_Terra_Brightness_Temp_Band31_Day'], now, 5, half, 900, 900, false)]);
  const out: Sky[] = []; if (cover) out.push({ title: 'portada', note: '', ...cover, km: km(tall), source: NASA }); if (today) out.push({ title: 'Así se ve hoy', note: 'Foto en color real', ...today, km: km(wide), source: NASA }); if (before) out.push({ title: 'Hace un año', note: 'La misma zona', ...before, km: km(wide), source: NASA });
  const flow = await waterShot(half).catch(() => null); if (flow) out.push(flow);
  if (heat) out.push({ title: 'El mismo cielo, en calor', note: 'Infrarrojo. Violeta oscuro: nubes altas y muy frías', ...heat, km: km(half), source: NASA }); return out;
}
