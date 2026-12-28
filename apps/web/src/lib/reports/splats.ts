// SPDX-License-Identifier: AGPL-3.0-or-later
// Vistas de las escenas de splats de las cámaras, para el reporte: la misma foto real desde tres ángulos.
import { DATA } from '../living/store';
import { Camera4D, readScene, type Scene4D } from '../living/camera4d';
import { inside, type LonLat } from './build';

export interface Shot { name: string; time: string; credit: string; licence: string; model: string; views: string[] }
const shoot = (scene: Scene4D) => new Promise<string[]>((ok, fail) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = Math.round(1000 * 9 / 16); c.style.cssText = `position:fixed;left:-2000px;top:0;width:1000px;height:${c.height}px`; document.body.append(c); let engine: Camera4D | null = null, over = false; const last = scene.frames.length - 1;
  const end = (f: () => void) => { if (over) return; over = true; clearTimeout(timer); engine?.dispose(); c.remove(); f(); }, timer = setTimeout(() => end(() => fail(new Error('tiempo'))), 25_000);
  const views = () => { try { const out = ([[-5, 1, .12], [0, 0, 0], [5, 1, .12]] as const).map(([yaw, pitch, push]) => { engine!.draw(last, yaw, pitch, push); return c.toDataURL('image/jpeg', .86); }); end(() => ok(out)); } catch (e) { end(() => fail(e)); } };
  try { engine = new Camera4D(c, scene, 560, () => {}, () => end(() => fail(new Error('foto')))); const wait = () => { if (over) return; if (engine!.draw(last, 0, 0, 0)) views(); else setTimeout(wait, 120); }; wait(); } catch (e) { end(() => fail(e)); }
});
export async function splatShots(ring: LonLat[], max = 2): Promise<Shot[]> {
  const folder = `${DATA}live/ocean/`, doc = await fetch(`${folder}cameras.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null), out: Shot[] = [];
  const rows = ((doc?.cameras ?? []) as { key: string; name: string; lat: number | null; lon: number | null; scene_4d?: string; image_time_utc?: string }[]).filter(c => c.scene_4d && c.lat !== null && c.lon !== null && inside(ring, c.lon, c.lat));
  for (const c of rows.sort((a, b) => Number(b.key === 'usap_palmer') - Number(a.key === 'usap_palmer'))) {
    if (out.length >= max) break;
    try { const base = `${folder}4d/${encodeURIComponent(c.key)}/`, scene = readScene(await fetch(`${base}scene.json`, { cache: 'no-cache' }).then(r => r.json()), base); out.push({ name: scene.name, time: scene.frames[scene.frames.length - 1].t, credit: scene.credit, licence: scene.licence, model: scene.depth_model, views: await shoot({ ...scene, frames: scene.frames.slice(-1) }) }); } catch { /* sin esa escena */ }
  }
  return out;
}
