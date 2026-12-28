// SPDX-License-Identifier: AGPL-3.0-or-later
/** Distancia geodésica WGS84 en metros (Vincenty, inversa). NaN si no converge (casi antípodas). */
export function geodesic(a: [number, number], b: [number, number]): number {
  const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), r = Math.PI / 180;
  if (a[0] === b[0] && a[1] === b[1]) return 0;
  const L = (b[0] - a[0]) * r, u1 = Math.atan((1 - F) * Math.tan(a[1] * r)), u2 = Math.atan((1 - F) * Math.tan(b[1] * r));
  const s1 = Math.sin(u1), c1 = Math.cos(u1), s2 = Math.sin(u2), c2 = Math.cos(u2); let lam = L;
  for (let i = 0; i < 200; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam), ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (!ss) return 0;
    const cs = s1 * s2 + c1 * c2 * cl, sig = Math.atan2(ss, cs), sa = c1 * c2 * sl / ss, ca = 1 - sa * sa, cm = ca ? cs - 2 * s1 * s2 / ca : 0;
    const C = F / 16 * ca * (4 + F * (4 - 3 * ca)), old = lam;
    lam = L + (1 - C) * F * sa * (sig + C * ss * (cm + C * cs * (2 * cm * cm - 1)));
    if (Math.abs(lam - old) < 1e-12) {
      const u = ca * (A * A - B * B) / (B * B), K = 1 + u / 16384 * (4096 + u * (-768 + u * (320 - 175 * u))), M = u / 1024 * (256 + u * (-128 + u * (74 - 47 * u)));
      return B * K * (sig - M * ss * (cm + M / 4 * (cs * (2 * cm * cm - 1) - M / 6 * cm * (4 * ss * ss - 3) * (4 * cm * cm - 3))));
    }
  }
  return NaN;
}

/** SHA-256 propio: funciona también en una red cerrada por http, donde el navegador no ofrece crypto.subtle. */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text), size = ((bytes.length + 8 >> 6) + 1) * 16, m = new Uint32Array(size), k: number[] = [], h: number[] = [];
  const frac = (x: number) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  for (let n = 2; k.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { if (h.length < 8) h.push(frac(Math.sqrt(n))); k.push(frac(Math.cbrt(n))); } }
  bytes.forEach((b, i) => { m[i >> 2] |= b << (24 - (i % 4) * 8); }); m[bytes.length >> 2] |= 0x80 << (24 - (bytes.length % 4) * 8);
  m[size - 1] = bytes.length * 8; m[size - 2] = Math.floor(bytes.length / 536870912);
  const w = new Uint32Array(64), rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < size; o += 16) {
    let [a, b, c, d, e, f, g, q] = h;
    for (let i = 0; i < 64; i++) {
      w[i] = i < 16 ? m[o + i] : (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16];
      const t1 = (q + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0, t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      q = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, q].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
