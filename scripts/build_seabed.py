# SPDX-License-Identifier: AGPL-3.0-or-later
"""Arma el recorrido 3D del fondo marino con fotos OFOBS de PANGAEA (Purser et al. 2021, CC BY 4.0).

    python scripts/build_seabed.py CARPETA   # CARPETA/<dataset>/*.JPG y CARPETA/<dataset>.tab

De cada foto sale una imagen reducida, con la luz de la lámpara emparejada, y un relieve estimado con Depth
Anything V2. La posición es la del archivo de PANGAEA; entre dos lecturas del navegador se interpola.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services/backend"))
OUT = ROOT / "apps/web/public/data/science/seabed"
SITES = {"936140": "PS124_26-7", "936204": "PS124_72-8", "936167": "PS124_54-1"}


def rows(path):
    lines = path.read_text("utf-8").split("*/\n")[1].splitlines()[1:]
    data = sorted(r[:5] for r in (x.split("\t") for x in lines) if len(r) >= 5 and r[4].startswith("TIMER") and r[1])
    seconds = lambda t: int(t[8:10]) * 86400 + int(t[11:13]) * 3600 + int(t[14:16]) * 60 + int(t[17:19])
    fixes = [r for i, r in enumerate(data) if not i or r[1:3] != data[i - 1][1:3]]
    t = np.array([seconds(r[0]) for r in fixes]); lat = np.array([float(r[1]) for r in fixes]); lon = np.array([float(r[2]) for r in fixes])
    return {r[4]: (r[0] + "Z", float(np.interp(seconds(r[0]), t, lat)), float(np.interp(seconds(r[0]), t, lon)), float(r[3])) for r in data}


def even(image):
    """Quita el círculo de luz de la lámpara y el velo verde, sin cambiar los detalles."""
    a = np.asarray(image, np.float32) / 255; small = image.resize((120, 80)).filter(ImageFilter.GaussianBlur(16)).resize(image.size, Image.BICUBIC); b = np.asarray(small, np.float32) / 255
    a = a / np.maximum(b, .04) * b.mean((0, 1)); gray = a.mean((0, 1)); a = a * (1 + .65 * (gray.mean() / gray - 1)); lo, hi = np.percentile(a, .5), np.percentile(a, 99.7)
    return Image.fromarray((np.clip((a - lo) / (hi - lo), 0, 1) ** .95 * 235).astype(np.uint8))


def relief(depth):
    """Resta la inclinación de la cámara y deja el relieve entre 0 y 1, con 0,5 en el nivel del suelo."""
    h, w = depth.shape; y, x = np.mgrid[0:h, 0:w]; m = np.c_[x.ravel() / w, y.ravel() / h, (x.ravel() / w) ** 2, (y.ravel() / h) ** 2, np.ones(h * w)]; v = depth.ravel().astype(np.float64); keep = np.ones(v.size, bool)
    for _ in range(4):
        c, *_ = np.linalg.lstsq(m[keep], v[keep], rcond=None); r = v - m @ c; keep = np.abs(r - np.median(r)) < 2 * r[keep].std() + 1e-9
    r = r.reshape(h, w) - np.median(r); s = np.percentile(np.abs(r), 99.5) + 1e-9
    edge = np.minimum(np.minimum(x, w - 1 - x) / w, np.minimum(y, h - 1 - y) / h); return np.clip(.5 + .5 * r / s * np.clip(edge / .14, 0, 1) ** .8, 0, 1)


def main(folder):
    from app.ocean.camera_4d import depth_model
    model = depth_model(); sites = []
    for key, dive in SITES.items():
        where = rows(folder / f"{key}.tab"); shots = []; out = OUT / key; out.mkdir(parents=True, exist_ok=True)
        for old in out.glob("*.webp"): old.unlink()
        for f in sorted((folder / key).glob("*.JPG")):
            image = Image.open(f).convert("RGB").resize((1080, 720), Image.LANCZOS); clean = even(image); t, lat, lon, depth = where[f.name]; stem = t[:19].replace(":", "").replace("-", "")
            clean.save(out / f"{stem}.webp", quality=80); Image.fromarray((relief(model(clean.resize((756, 504)))) * 255).astype(np.uint8)).resize((540, 360), Image.BICUBIC).filter(ImageFilter.GaussianBlur(.8)).save(out / f"{stem}_r.webp", quality=88)
            along = 0. if not shots else shots[-1]["along_m"] + math.hypot((lat - shots[-1]["lat"]) * 111320, (lon - shots[-1]["lon"]) * 111320 * math.cos(math.radians(lat)))
            shots.append(dict(image=f"{stem}.webp", relief=f"{stem}_r.webp", t=t, lat=round(lat, 6), lon=round(lon, 6), depth_m=depth, along_m=round(along, 1)))
        if len(shots) > 3:
            name = f"A {round(sorted(q['depth_m'] for q in shots)[len(shots) // 2])} m"
            sites.append(dict(id=key, name=name, note=dive, citation=f"Purser et al. (2021), fotos del recorrido {dive} del Polarstern, PANGAEA", url=f"https://doi.org/10.1594/PANGAEA.{key}", licence="CC BY 4.0", shots=shots)); print(name, len(shots), shots[-1]["along_m"], "m")
    (OUT / "index.json").write_text(json.dumps(dict(schema=1, relief_model="depth-anything/Depth-Anything-V2-Small-hf", sites=sites), ensure_ascii=False, indent=1), "utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
