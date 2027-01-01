// Antes y después en fotos 360 armadas con cuadros reales de usap.gov (dominio público). Solo para medir: nada de esto se publica.
// Uso y requisitos en README.md de esta carpeta.
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
import sharp from 'sharp'; import { readdirSync, writeFileSync } from 'node:fs';
const { detect } = await import('./centernet.mjs');
const OLD = await import('./old/panorama.ts'), NEW = await import('./new/panorama.ts'), OLDD = await import('./old/detect.ts');
const MIN = .3, HFOV = 60 * Math.PI / 180, W = 4096, H = Number(process.env.EH || 2048), REACH = Math.min(Math.PI / 2, Math.PI * H / W);
const rad = d => d * Math.PI / 180;
// Punto del cuadro (0-1) a la esfera, para una cámara que mira a (yaw, pitch) con 60° de ancho.
const frameToSphere = (x, y, fw, fh, yaw, pitch) => { const k = Math.tan(HFOV / 2), a = (2 * x - 1) * k, b = (1 - 2 * y) * k * fh / fw, c = Math.cos(pitch), s = Math.sin(pitch), up = b * c + s, ahead = c - b * s; return [yaw + Math.atan2(a, ahead), Math.atan2(up, Math.hypot(a, ahead))]; };
const uv = (lon, lat) => [(((lon / (2 * Math.PI) + .5) % 1) + 1) % 1, .5 - lat / (2 * REACH)];
function place(px, fw, fh, yaw, pitch) { // equirectangular de W×H con el cuadro puesto en (yaw, pitch); el resto, gris
  const out = new Uint8ClampedArray(W * H * 4); const k = Math.tan(HFOV / 2), kv = k * fh / fw, c = Math.cos(pitch), s = Math.sin(pitch);
  for (let j = 0; j < H; j++) { const lat = (.5 - (j + .5) / H) * 2 * REACH, cl = Math.cos(lat), sl = Math.sin(lat); for (let i = 0; i < W; i++) { const lon = ((i + .5) / W - .5) * 2 * Math.PI - yaw, o = (j * W + i) * 4; out[o + 3] = 255;
    // dirección en ejes de la cámara (adelante, derecha, arriba)
    const X = cl * Math.cos(lon), Y = cl * Math.sin(lon), Z = sl, ahead = X * c + Z * s, up = -X * s + Z * c; let r = 90, g = 90, b = 90;
    if (ahead > 0) { const a = Y / ahead / k, bb = up / ahead / kv; if (Math.abs(a) <= 1 && Math.abs(bb) <= 1) { const fx = Math.min(fw - 1, Math.max(0, Math.floor((a + 1) / 2 * fw))), fy = Math.min(fh - 1, Math.max(0, Math.floor((1 - bb) / 2 * fh))), q = (fy * fw + fx) * 4; r = px[q]; g = px[q + 1]; b = px[q + 2]; } }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; } }
  return out;
}
const square = (px, w, h) => { const s = Math.max(w, h), out = new Uint8ClampedArray(s * s * 4).fill(128); for (let y = 0; y < h; y++) out.set(px.subarray(y * w * 4, (y + 1) * w * 4), y * s * 4); return [out, s]; }; // como el procesador de OWLv2: completa a cuadrado
const read = async (px, w, h) => { const [q, s] = square(px, w, h); return (await detect(q, s, s, 4, MIN)).map(b => ({ ...b, x: b.x * s / w, w: b.w * s / w, y: b.y * s / h, h: b.h * s / h })); };
const iouWrap = (a, b) => Math.max(...[-1, 0, 1].map(d => { const x = Math.min(a.x + a.w, b.x + d + b.w) - Math.max(a.x, b.x + d), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 ? x * y / (a.w * a.h + b.w * b.h - x * y) : 0; }));
function score(truth, found) { const hit = new Set(); let dup = 0, extra = 0; for (const f of found) { const t = truth.findIndex(g => g.label === f.label && iouWrap(g, f) >= .3); if (t < 0) extra++; else if (hit.has(t)) dup++; else hit.add(t); } return { hit: hit.size, dup, extra }; }
// Antes, servidor: la foto a 1280 px y, por ser 2:1 (menos de 2,2), entera al modelo.
async function serverBefore(px) { const w = 1280, h = Math.round(1280 * H / W), small = await sharp(Buffer.from(px.buffer), { raw: { width: W, height: H, channels: 4 } }).resize(w, h).raw().toBuffer(); if (W / H < 2.2) return read(new Uint8ClampedArray(small), w, h); const side = Math.round(h * 1.6), n = Math.max(1, Math.ceil(w / Math.round(side * .75))), parts = []; for (let i = 0; i < n; i++) { const x = Math.round(i * w / n), win = new Uint8ClampedArray(side * h * 4); for (let y = 0; y < h; y++) for (let dx = 0; dx < side; dx++) { const sx = (x + dx) % w, o = (y * side + dx) * 4, q = (y * w + sx) * 4; win[o] = small[q]; win[o + 1] = small[q + 1]; win[o + 2] = small[q + 2]; win[o + 3] = 255; } for (const b of await read(win, side, h)) { if ((b.x < .004 || b.x + b.w > .996) && b.w < .25) continue; let a = (x + b.x * side) / w; if (a >= 1) a -= 1; parts.push({ ...b, x: a, w: Math.min(1 - a, b.w * side / w) }); } } return OLD.joinSphere(parts); }
// Antes, web: ocho vistas de 80° en el horizonte si la foto es 2:1; si no, ventanas.
async function webBefore(px) { if (W / H < 2.1 && OLD.wraps(px, W, H)) { const side = Math.min(960, Math.round(W * .3)), seen = []; for (const e of OLD.EYES) for (const b of await read(OLD.viewOf(px, W, H, e.yaw, e.pitch, side), side, side)) if (b.w >= .3 || b.x > .004 && b.x + b.w < .996) seen.push(OLD.boxToSphere(b, e.yaw, e.pitch)); return OLD.joinSphere(seen); } const parts = []; for (const v of OLDD.windowsOf(W, H, true)) { const win = new Uint8ClampedArray(v.width * H * 4); for (let y = 0; y < H; y++) for (let dx = 0; dx < v.width; dx++) { const q = (y * W + (v.x + dx) % W) * 4, o = (y * v.width + dx) * 4; win[o] = px[q]; win[o + 1] = px[q + 1]; win[o + 2] = px[q + 2]; win[o + 3] = 255; } parts.push({ window: v, boxes: await read(win, v.width, H) }); } return OLDD.joinWindows(parts, W, true); }
const after = px => NEW.readSphere(px, W, H, (v, s) => read(v, s, s));
const rows = [], places = (process.env.PLACES || '0,0;180,0;0,-30;180,-30;0,-55;90,-55').split(';').map(p => p.split(',').map(Number));
for (const f of readdirSync('frames').sort()) {
  const { data, info } = await sharp('frames/' + f).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), px = new Uint8ClampedArray(data), ref = await read(px, info.width, info.height); if (!ref.length) continue;
  for (const [yd, pd] of places) { if (Math.abs(rad(pd)) > REACH - rad(15)) continue; const yaw = rad(yd), pitch = rad(pd), eq = place(px, info.width, info.height, yaw, pitch);
    const truth = ref.map(b => { const us = [], vs = []; let mid; for (let i = 0; i <= 4; i++) for (const [x, y] of [[b.x + b.w * i / 4, b.y], [b.x + b.w * i / 4, b.y + b.h], [b.x, b.y + b.h * i / 4], [b.x + b.w, b.y + b.h * i / 4]]) { const [u, v] = uv(...frameToSphere(x, y, info.width, info.height, yaw, pitch)); mid ??= u; us.push(((u - mid + 1.5) % 1) - .5); vs.push(v); } const l = Math.min(...us); return { label: b.label, x: (mid + l + 1) % 1, w: Math.max(...us) - l, y: Math.min(...vs), h: Math.max(...vs) - Math.min(...vs) }; });
    const t0 = Date.now(), sb = await serverBefore(eq), t1 = Date.now(), wb = await webBefore(eq), t2 = Date.now(), na = await after(eq), t3 = Date.now();
    const row = { frame: f.replace('.webp', ''), yaw: yd, pitch: pd, objects: truth.length, server_before: score(truth, sb), web_before: wb && score(truth, wb), after: score(truth, na), seconds: [(t1 - t0) / 1e3, (t2 - t1) / 1e3, (t3 - t2) / 1e3] };
    rows.push(row); console.log(JSON.stringify(row)); }
}
writeFileSync(process.env.OUT || 'results.json', JSON.stringify({ W, H, rows }, null, 1));
