# SPDX-License-Identifier: AGPL-3.0-or-later
"""Grabado de billete: convierte una foto en líneas de tinta, y en su versión con luz ultravioleta.

Las fotos son de Unsplash (licencia libre, sin obligación de crédito; igual se acreditan en Créditos).
Uso: billete.py carpeta_con_fotos. Salen a apps/web/public/pasaporte/."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
OUT = Path(__file__).resolve().parents[1] / "apps/web/public/pasaporte"; W, H, S = 880, 1250, 2
SHOTS = [("pinguino", "5.jpg", .60, "#0b3f6e", ("#3df0ff", "#ff4fa3", "#c8ff3d"), True), ("tempano", "0.jpg", .56, "#12516b", ("#5b8cff", "#3df0ff", "#ffffff")), ("colonia", "2.jpg", .62, "#3a2f73", ("#c8ff3d", "#3df0ff", "#ff4fa3"), True),
         ("ballena", "3.jpg", .56, "#00506e", ("#ff4fa3", "#5b8cff", "#3df0ff")), ("montana", "4.jpg", .6, "#552a66", ("#3df0ff", "#5b8cff", "#ff4fa3")), ("ladera", "1.jpg", .45, "#0b3f6e", ("#5b8cff", "#c8ff3d", "#ff4fa3"), True), ("cola", "6.jpg", .5, "#00506e", ("#3df0ff", "#ff4fa3", "#ffffff")), ("barrera", "7.jpg", .5, "#0a5a52", ("#c8ff3d", "#3df0ff", "#5b8cff"))]
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def cut(path, fx):
    im = Image.open(path).convert("RGB"); r = W / H; w, h = im.size; cw = min(w, h * r); ch = cw / r; x = max(0, min(w - cw, w * fx - cw / 2)); y = (h - ch) / 2; return im.crop((int(x), int(y), int(x + cw), int(y + ch))).resize((W * S, H * S), Image.LANCZOS)


def lines(tone, pitch, angle, wave, phase=0.):
    """Trama de líneas que se curvan con el relieve de la foto; el grosor es la sombra."""
    yy, xx = np.mgrid[0:H * S, 0:W * S].astype(np.float32); a = np.radians(angle); u = xx * np.cos(a) + yy * np.sin(a); v = -xx * np.sin(a) + yy * np.cos(a); soft = np.asarray(Image.fromarray((tone * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(9 * S)), np.float32) / 255
    d = v + wave * S * np.sin(u / (74 * S) + phase) + soft * 26 * S; k = np.abs(((d / (pitch * S)) % 1) - .5) * 2; return np.clip((tone * 1.08 - (1 - k)) * pitch * S * .62 + .5, 0, 1)


def main(src):
    for name, file, fx, ink, glow, *flip in SHOTS:
        im = cut(Path(src) / file, fx); g = np.asarray(im.convert("L").filter(ImageFilter.UnsharpMask(5 * S, 130, 2)), np.float32) / 255; lo, hi = np.percentile(g, (2, 98)); g = np.clip((g - lo) / (hi - lo), 0, 1); shade = (1 - g) ** 1.1
        a, b = lines(shade * .92 + .05, 5.2, 12, 5), lines(np.clip(shade - .42, 0, 1) * 1.5, 5.2, -52, 4); paint = np.clip(a + b * .85, 0, 1); alpha = np.asarray(Image.fromarray((paint * 255).astype("uint8")).resize((W, H), Image.LANCZOS))
        paper = np.zeros((H, W, 4), "uint8"); paper[..., :3] = rgb(ink); paper[..., 3] = alpha * .9; Image.fromarray(paper).resize((704, 1000), Image.LANCZOS).save(OUT / f"billete_{name}.webp", quality=60, alpha_quality=55, method=6)
        # Con la lámpara: la luz sale de las partes claras y cada tono tiene su tinta.
        lit = np.clip(1 - g * 1.25, 0, 1) ** .9 * .9 + .05 if flip else g ** 1.7 * .82; e = lines(lit * .95 + .02, 5.2, 12, 5); f = lines(np.clip(lit - .5, 0, 1) * 1.8, 5.2, -52, 4); edge = np.asarray(im.convert("L").filter(ImageFilter.GaussianBlur(1.6 * S)).filter(ImageFilter.FIND_EDGES), np.float32) / 255; edge = np.clip(edge * 5 - .25, 0, 1); edge[:8] = edge[-8:] = 0; edge[:, :8] = edge[:, -8:] = 0; c = [rgb(q) for q in glow]
        out = np.zeros((H * S, W * S, 3), np.float32); out += e[..., None] * c[0] * .62; out += f[..., None] * c[1] * .7; out += edge[..., None] * c[2] * 1.1; im2 = Image.fromarray(np.clip(out, 0, 255).astype("uint8")).resize((W, H), Image.LANCZOS); halo = np.asarray(im2.filter(ImageFilter.GaussianBlur(7)), np.float32) * .7; Image.fromarray(np.clip(np.asarray(im2, np.float32) + halo + np.array([7, 3, 30]), 0, 255).astype("uint8")).resize((704, 1000), Image.LANCZOS).save(OUT / f"uv_{name}.webp", quality=78, method=6); print("listo", name)


main(sys.argv[1])
