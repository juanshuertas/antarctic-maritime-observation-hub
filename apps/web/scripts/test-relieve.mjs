// El relieve del Ojo Polar en Blood, en Rust y en TypeScript: mismas rejillas reales (IBCSO v2, ETOPO 2022 y la
// malla Spilhaus que se publican), mismos encuadres, y la misma imagen. También mide cuánto tarda cada uno.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, inflateSync } from 'node:zlib';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { tsEngine, wasmEngine } = await import('../src/lib/living/relief-engine.ts');
const { POLAR_EDGE } = await import('../src/lib/living/frame.ts');
const data = n => readFileSync(new URL('../public/data/science/' + n, import.meta.url));

// IBCSO v2 como lo lee world-polar-twin: gzip y diferencias por fila.
const meta = JSON.parse(data('polar_twin_ibcso_surface.json')), raw = gunzipSync(data(meta.payload.file)), { rows, cols } = meta.grid;
const ibcso = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + rows * cols * 2));
for (let r = 0; r < rows; r++) { let acc = 0; for (let c = r * cols, end = c + cols; c < end; c++) { acc = (acc + ibcso[c]) << 16 >> 16; ibcso[c] = acc; } }
// ETOPO 2022 a 10': PNG RGB de 8 bits, altura = R·256 + G − 12 000 (como loadEtopo).
const png = data('etopo2022_10min.png'), W = png.readUInt32BE(16), H = png.readUInt32BE(20); let idat = [];
for (let o = 8; o < png.length;) { const len = png.readUInt32BE(o), type = png.toString('latin1', o + 4, o + 8); if (type === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len)); o += 12 + len; }
const px = inflateSync(Buffer.concat(idat)), bpp = 3, stride = W * bpp, rgb = new Uint8Array(W * H * bpp);
for (let y = 0; y < H; y++) { const f = px[y * (stride + 1)], src = px.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)); for (let x = 0; x < stride; x++) { const a = x >= bpp ? rgb[y * stride + x - bpp] : 0, b = y ? rgb[(y - 1) * stride + x] : 0, c = x >= bpp && y ? rgb[(y - 1) * stride + x - bpp] : 0; let v = src[x];
  if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } rgb[y * stride + x] = v & 255; } }
const etopo = new Int16Array(W * H); for (let i = 0; i < etopo.length; i++) etopo[i] = rgb[3 * i] * 256 + rgb[3 * i + 1] - 12000;
const nav = new Int16Array(data('spilhaus_full_nav.bin').buffer.slice(0));
const grids = { ibcso, ib: { originLon: meta.grid.origin_lon, originLat: meta.grid.origin_lat, stepLon: meta.grid.step_lon, stepLat: meta.grid.step_lat, rows, cols, nodata: meta.nodata }, etopo, etW: W, etH: H, nav };

const engines = [tsEngine(grids), await wasmEngine('blood', readFileSync(new URL('../src/wasm/olea-relieve/olea_relieve_blood.wasm', import.meta.url)), grids), await wasmEngine('rust', readFileSync(new URL('../src/wasm/olea-relieve/olea_relieve_rust.wasm', import.meta.url)), grids)];
const HALF = 16_690_000, views = [
  { name: 'polar entero', frame: 'polar', w: 600, h: 600, x0: -POLAR_EDGE, y0: POLAR_EDGE, step: 2 * POLAR_EDGE / 600 },
  { name: 'polar península', frame: 'polar', w: 640, h: 400, x0: -2_900_000, y0: 2_300_000, step: 2500 },
  { name: 'Spilhaus entero', frame: 'spilhaus', w: 600, h: 600, x0: -HALF, y0: HALF, step: 2 * HALF / 600 },
  { name: 'Spilhaus paso Drake', frame: 'spilhaus', w: 640, h: 400, x0: -6_000_000, y0: -1_000_000, step: 6000 },
];
for (const v of views) {
  const out = engines.map(e => { const t0 = performance.now(); const img = e.paint(v); return { e: e.name, img, ms: performance.now() - t0 }; });
  const base = out[0].img; let painted = 0; for (let i = 3; i < base.length; i += 4) if (base[i]) painted++;
  assert.ok(painted > v.w * v.h * .05, `${v.name}: casi nada pintado`);
  for (const o of out.slice(1)) {
    let worst = 0, off = 0, rim = 0;
    for (let i = 0; i < base.length; i++) {
      const d = Math.abs(base[i] - o.img[i]); if (!d) continue;
      // Un píxel que cae justo en el borde del disco polar entra o no según el último decimal de hypot; cambia
      // él y la sombra de sus vecinos inmediatos. Se cuentan aparte, y tienen que ser pocos.
      const k = i >> 2, r = Math.hypot(v.x0 + (k % v.w) * v.step, v.y0 - Math.floor(k / v.w) * v.step);
      if (v.frame === 'polar' && Math.abs(r - POLAR_EDGE) < 3 * v.step) { rim++; continue; }
      off++; worst = Math.max(worst, d);
    }
    // Las tres usan sus propias funciones trigonométricas: a lo sumo un nivel de color en unos pocos píxeles.
    assert.ok(worst <= 1 && off <= base.length * .002 && rim <= 4 * 64, `${v.name}: ${o.e} difiere de TypeScript (máx. ${worst}, ${off} bytes, ${rim} en el borde)`);
  }
  console.log(`${v.name.padEnd(20)} ${out.map(o => `${o.e} ${o.ms.toFixed(0)} ms`).join(' · ')}`);
}
console.log('relieve: Blood, Rust y TypeScript dan la misma imagen');
