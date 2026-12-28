// SPDX-License-Identifier: AGPL-3.0-or-later
// Hora y posición que la cámara dejó escritas en un JPEG (EXIF). Se leen en el aparato antes de reducir
// la foto; la copia que se envía ya no las lleva.
export interface PhotoPlace { lat?: number; lon?: number; taken?: string }
export function readPlace(buffer: ArrayBuffer): PhotoPlace {
  const v = new DataView(buffer), out: PhotoPlace = {}; try {
    if (v.getUint16(0) !== 0xffd8) return out; let at = 2;
    while (at < v.byteLength - 10) {
      const mark = v.getUint16(at), size = v.getUint16(at + 2); if (mark !== 0xffe1 || v.getUint32(at + 4) !== 0x45786966) { if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return out; at += 2 + size; continue; }
      const base = at + 10, little = v.getUint16(base) === 0x4949, u16 = (p: number) => v.getUint16(p, little), u32 = (p: number) => v.getUint32(p, little);
      const read = (dir: number) => { const m = new Map<number, number>(); if (!dir) return m; const n = u16(base + dir); for (let i = 0; i < Math.min(n, 200); i++) { const e = base + dir + 2 + i * 12; m.set(u16(e), e); } return m; };
      const word = (e: number | undefined) => { if (e === undefined) return ''; const n = Math.min(40, u32(e + 4)), p = n > 4 ? base + u32(e + 8) : e + 8; let s = ''; for (let i = 0; i < n; i++) { const c = v.getUint8(p + i); if (c) s += String.fromCharCode(c); } return s; };
      const angle = (e: number | undefined) => { if (e === undefined) return NaN; const p = base + u32(e + 8), r = (i: number) => u32(p + i * 8) / (u32(p + i * 8 + 4) || NaN); return r(0) + r(1) / 60 + r(2) / 3600; };
      const root = read(u32(base + 4)), exif = root.get(0x8769), gps = root.get(0x8825), more = read(exif === undefined ? 0 : u32(exif + 8)), g = read(gps === undefined ? 0 : u32(gps + 8));
      const when = word(more.get(0x9003)).match(/^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/), zone = word(more.get(0x9011)); if (when) { const d = new Date(`${when[1]}-${when[2]}-${when[3]}T${when[4]}${/^[+-]\d\d:\d\d$/.test(zone) ? zone : ''}`); if (+d > 0 && +d < Date.now() + 864e5) out.taken = d.toISOString(); }
      const lat = angle(g.get(2)) * (word(g.get(1)) === 'S' ? -1 : 1), lon = angle(g.get(4)) * (word(g.get(3)) === 'W' ? -1 : 1); if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { out.lat = lat; out.lon = lon; }
      return out;
    }
  } catch { /* archivo raro: se queda sin posición */ } return out;
}
