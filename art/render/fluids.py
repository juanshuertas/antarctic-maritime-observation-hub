# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cuadros de fluidos en alta resolución y bucles sin corte, con los datos que publica OLEA.

    python fluids.py corriente patina salida --size 8192 --strokes 900000        # lámina PNG
    python fluids.py viento tinta salida --size 2160 --loop 10                   # video MP4 en bucle

Cada trazo sigue la dirección y rapidez del dato. Color, grosor y papel son decisiones de la obra.
En el bucle la luz recorre cada trazo: muestra hacia dónde va el agua, no cuánto tarda en llegar.
"""
import argparse
import base64
import json
import math
import subprocess
from pathlib import Path

import numpy as np
import torch
from PIL import Image

A, E = 6378137.0, 0.0818191908426215
INKS = {  # papel, tintas de lento a rápido, suma (+1) o resta (-1) de luz, brillo de la tierra
    "patina": ("#06191a", ["#0b5a55", "#17857b", "#2fc2b0", "#d98a4e", "#fff3d6"], 1, .55),
    "tinta": ("#efece1", ["#9aa3ad", "#6b7683", "#3a4554", "#1b2433", "#0b111c"], -1, 1),
    "tricolor": ("#040b2a", ["#1c3f9e", "#2f62d8", "#f4c430", "#fff1c2", "#e0325a"], 1, .5),
    "aurora": ("#04061a", ["#274a8f", "#2f8f94", "#7ad6a0", "#c7a2ff", "#ffffff"], 1, .5),
    "bruma": ("#eceff1", ["#aab4bb", "#7f8b95", "#4d5a66", "#26313c", "#e0452b"], -1, 1),
}
VIEWS = {"todo": (0, -90, 9000), "drake": (-64, -58.5, 2300), "scotia": (-46, -58.5, 3000), "weddell": (-42, -68, 2700), "ross": (-172, -72, 2700)}


def hexa(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def conformal(phi):
    s = np.sin(phi)
    return np.tan(np.pi / 4 - phi / 2) / ((1 - E * s) / (1 + E * s)) ** (E / 2)


PHI = math.radians(71)
SCALE = A * math.cos(PHI) / math.sqrt(1 - (E * math.sin(PHI)) ** 2) / conformal(PHI)


def polar(lon, lat):
    r = SCALE * conformal(np.radians(-np.asarray(lat, float)))
    return r * np.sin(np.radians(lon)), r * np.cos(np.radians(lon))


def field(kind, data):
    """Componentes x, y (m/s) sobre el plano EPSG:3031; NaN donde no hay dato."""
    if kind == "corriente":
        d = json.loads((data / "polar_smoc_currents.json").read_text("utf-8")); n = d["n"]; half, step = float(d["half"]), float(d["step"])
        v = np.frombuffer(base64.b64decode(d["data"]), "<i2").reshape(2, n, n).astype("f4"); v[v == d["nodata"]] = np.nan; east, north = v / 1000
        axis = -half + step * np.arange(n); x, y = np.meshgrid(axis, axis); lon = np.arctan2(x, y); source, when = "Corriente superficial SMOC, Météo-France, vía Open-Meteo (CC BY 4.0)", d["valid_time_utc"]
    else:
        d = json.loads((data / "olea_gfs_20261218T1200Z.json").read_text("utf-8")); la, lo = np.array(d["lat"], float), np.array(d["lon"], float)
        u, w = (np.array(d[k], float).reshape(len(la), len(lo)) if len(d[k]) == len(la) * len(lo) else np.array(d[k], float) for k in ("u10", "v10"))
        half, step, n = 4_600_000.0, 25_000.0, 369; axis = -half + step * np.arange(n); x, y = np.meshgrid(axis, axis); lon = np.arctan2(x, y)
        phi = np.pi / 2 - 2 * np.arctan(np.hypot(x, y) / SCALE)
        for _ in range(4):
            s = np.sin(phi); phi = np.pi / 2 - 2 * np.arctan(np.hypot(x, y) / SCALE * ((1 - s) / (1 + s)) ** (E / 2))
        gi = np.interp(-np.degrees(phi), la, np.arange(len(la)), left=np.nan, right=np.nan); gj = (np.degrees(lon) % 360) / (lo[1] - lo[0]); bad = np.isnan(gi); gi = np.where(bad, 0, gi)
        i0 = np.minimum(gi.astype(int), len(la) - 2); j0 = gj.astype(int) % len(lo); a, b = gi - i0, gj - np.floor(gj); j1 = (j0 + 1) % len(lo)
        east, north = ((1 - a) * ((1 - b) * q[i0, j0] + b * q[i0, j1]) + a * ((1 - b) * q[i0 + 1, j0] + b * q[i0 + 1, j1]) for q in (u, w)); east = np.where(bad, np.nan, east)
        source, when = "Viento a 10 m, NOAA GFS (dominio público)", d["timestamp_utc"]
    c, k = np.cos(lon), np.sin(lon)  # al sur, el norte local apunta hacia afuera del polo
    return np.stack([east * c + north * k, -east * k + north * c]).astype("f4"), half, step, source, when


def paint(a, dev, bins):
    """Acumula tinta por fase. Devuelve [fases, 3, alto, ancho] en float."""
    f, half, step, source, when = field(a.medium, a.data); n = f.shape[1]; ok = torch.tensor(np.isfinite(f).all(0), device=dev); g = torch.tensor(np.nan_to_num(f), device=dev)
    lon, lat, km = VIEWS[a.view]; cx, cy = polar(lon, lat) if lat > -90 else (0., 0.); span = km * 1000; size = a.size; scale = size / span; whole = lat == -90
    rim = (3_420_000 if a.medium == "viento" else 4_250_000) if whole else 1e12; fast = 16 if a.medium == "viento" else .42; hop = span / size * .8; steps = int(span * .145 / hop)
    ground, inks, sign, _ = INKS[a.ink]; tints = torch.tensor(np.stack([hexa(c) for c in inks]) if sign > 0 else 1 - np.stack([hexa(c) for c in inks]), dtype=torch.float32, device=dev)
    acc = torch.zeros((bins * 3, size * size), device=dev); gen = torch.Generator(device=dev).manual_seed(a.seed); r = lambda m: torch.rand(m, generator=gen, device=dev)

    def sample(x, y):
        gx, gy = (x + half) / step, (y + half) / step; i, j = gx.floor().long(), gy.floor().long(); good = (i >= 0) & (j >= 0) & (i < n - 1) & (j < n - 1); i, j = i.clamp(0, n - 2), j.clamp(0, n - 2)
        tx, ty = gx - i, gy - j; good &= ok[j, i] & ok[j, i + 1] & ok[j + 1, i] & ok[j + 1, i + 1]
        return (g[:, j, i] * (1 - tx) + g[:, j, i + 1] * tx) * (1 - ty) + (g[:, j + 1, i] * (1 - tx) + g[:, j + 1, i + 1] * tx) * ty, good

    left, batch = a.strokes, a.batch
    while left > 0:
        m = min(batch, left); left -= m
        if whole: q, w = rim * r(m).sqrt(), r(m) * 2 * math.pi; x, y = q * w.sin(), q * w.cos()
        else: x, y = cx + (r(m) - .5) * span * 1.15, cy + (r(m) - .5) * span * 1.15
        edge = rim * (1 - .1 * r(m) ** 2); weight = .25 + 1.6 * r(m) ** 3; life = (steps * (.3 + .7 * r(m))); mix = (r(m) + r(m) - 1) * .9; phase = r(m); alive = torch.ones(m, dtype=torch.bool, device=dev)
        for k in range(steps):
            v, good = sample(x, y); speed = torch.hypot(v[0], v[1]); alive &= good & (speed > fast * .02) & (k < life) & (torch.hypot(x, y) < edge)
            if k % 32 == 0 and not alive.any(): break
            tone = ((speed / fast).sqrt() * len(inks) * .82 + mix).clamp(0, len(inks) - 1.001); t0 = tone.long(); colour = tints[t0] + (tints[t0 + 1] - tints[t0]) * (tone - t0)[:, None]
            ease = (torch.minimum(torch.tensor(float(k), device=dev), life - k) / (life * .25)).clamp(0, 1); ink = colour * (weight * ease * (.6 + tone * .25) * alive)[:, None]
            px, py = (x - cx) * scale + size / 2 - .5, size / 2 - (y - cy) * scale - .5; i, j = px.floor().long(), py.floor().long(); fx, fy = px - i, py - j
            b = ((k / steps + phase) % 1 * bins).long().clamp(0, bins - 1)
            for di, dj, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
                p, l = i + di, j + dj; inside = alive & (p >= 0) & (l >= 0) & (p < size) & (l < size); at = (l * size + p)[inside]; bb = b[inside]
                for c in range(3): acc.view(-1).index_add_(0, (bb * 3 + c) * size * size + at, (ink[:, c] * wt)[inside])
            x, y = x + v[0] / speed.clamp_min(1e-6) * hop, y + v[1] / speed.clamp_min(1e-6) * hop
        print(f"\r{100 * (1 - left / a.strokes):.0f} %", end="", flush=True)
    print(); return acc.view(bins, 3, size, size), (cx, cy, span), source, when


def land(a, box):
    """Relieve trazado, donde es claro (hielo y tierra). El mar queda para la tinta."""
    Image.MAX_IMAGE_PIXELS = None; cx, cy, span = box; half = 4_524_000; im = Image.open(a.relief).convert("RGB"); k = im.width / (2 * half); x0, y0 = (cx - span / 2 + half) * k, (half - cy - span / 2) * k
    rgb = np.asarray(im.transform((a.size, a.size), Image.AFFINE, (span * k / a.size, 0, x0, 0, span * k / a.size, y0), Image.BICUBIC), "f4") / 255
    axis = (np.arange(a.size) + .5) / a.size - .5; far = np.hypot(cx + axis[None] * span, cy - axis[:, None] * span); mask = np.clip((rgb[..., 0] - .47) / .06, 0, 1) * (far < 4.3e6)
    return rgb * INKS[a.ink][3], mask[..., None].astype("f4")


def main():
    p = argparse.ArgumentParser(); p.add_argument("medium", choices=["corriente", "viento"]); p.add_argument("ink", choices=list(INKS)); p.add_argument("target", type=Path)
    p.add_argument("--view", choices=list(VIEWS), default="todo"); p.add_argument("--data", type=Path, default=Path("apps/web/public/data/science")); p.add_argument("--relief", type=Path); p.add_argument("--size", type=int, default=4096); p.add_argument("--strokes", type=int, default=250_000)
    p.add_argument("--batch", type=int, default=60_000); p.add_argument("--seed", type=int, default=1959); p.add_argument("--loop", type=float, default=0); p.add_argument("--fps", type=int, default=30); p.add_argument("--bins", type=int, default=24)
    a = p.parse_args(); a.relief = a.relief or a.data / "antartida_hielo.webp"; dev = "cuda" if torch.cuda.is_available() else "cpu"
    acc, box, source, when = paint(a, dev, a.bins if a.loop else 1); ground, _, sign, _ = INKS[a.ink]; paper = torch.tensor(hexa(ground), dtype=torch.float32, device=dev)[:, None, None]
    rgb, mask = (torch.tensor(q, device=dev).permute(2, 0, 1) for q in land(a, box)); total = acc.mean(0); gain = .75 / torch.quantile(total.amax(0).flatten()[::max(1, total[0].numel() // 4_000_000)], .985).clamp_min(1e-6)

    def develop(ink):
        light = 1 - torch.exp(-ink * gain * 1.6); base = paper + (1 - paper) * light if sign > 0 else paper * (1 - light)
        return ((base * (1 - mask) + rgb * mask).clamp(0, 1) * 255).byte().permute(1, 2, 0).cpu().numpy()
    a.target.parent.mkdir(parents=True, exist_ok=True); info = {"fuente": source, "fecha_del_dato": when, "semilla": a.seed, "vista": a.view, "tinta": a.ink, "trazos": a.strokes}
    if a.loop:
        out = a.target.with_suffix(".mp4"); frames = round(a.loop * a.fps); at = (torch.arange(a.bins, device=dev) + .5) / a.bins
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{a.size}x{a.size}", "-r", str(a.fps), "-i", "-", "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)
        for t in range(frames):
            d = (at - t / frames + .5) % 1 - .5; w = .35 + 3.1 * torch.exp(-(d / .13) ** 2); ff.stdin.write(develop((acc * (w / w.mean())[:, None, None, None]).mean(0)).tobytes())
        ff.stdin.close()
        if ff.wait(): raise SystemExit("ffmpeg falló")
    else:
        out = a.target.with_suffix(".png"); Image.fromarray(develop(total)).save(out, dpi=(300, 300))
    out.with_suffix(".json").write_text(json.dumps(info, ensure_ascii=False, indent=1), "utf-8"); print(out, out.stat().st_size)


if __name__ == "__main__":
    main()
