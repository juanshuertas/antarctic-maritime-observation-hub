# SPDX-License-Identifier: AGPL-3.0-or-later
"""Construye la marca de OLEA: la O es el océano y su hueco, la Antártida.

    python brand/build.py          # escribe apps/web/public/marca

La silueta sale de la costa que usa el sitio (Natural Earth, EPSG:3031), simplificada para que se lea
desde 16 px. Las letras L, E, A son de Jost (OFL), convertidas a contorno.
"""
import io
import json
import re
import zipfile
from pathlib import Path

import cairosvg
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image
from shapely import affinity
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1] / "apps/web"
OUT = ROOT / "public/marca"
NAVY, ICE = "#000078", "#ffffff"
COLORS = {"azul_noche": NAVY, "azul": "#0071bb", "rojo": "#e4154c", "amarillo": "#ffc30c", "verde": "#71b03c", "violeta": "#9a166f",
          "naranja": "#f26a1b", "rosa": "#ef7fae", "esmeralda": "#00845c", "cafe": "#6b3a21", "turquesa": "#12a7a7", "hielo": "#cfe8f5", "kril": "#ff8a73", "aurora": "#b9a5ee"}
R = 50.0


def outline(tolerance, size=62):
    path = re.search(r"ANTARCTICA = '([^']+)'", (ROOT / "src/components/PassportArt.tsx").read_text("utf-8")).group(1)
    rings = [[tuple(map(float, p.split())) for p in re.findall(r"-?[\d.]+ -?[\d.]+", part)] for part in path.split("Z") if part.strip()]
    land = max((Polygon(r).buffer(0) for r in rings if len(r) > 3), key=lambda p: p.area)
    # Redondea entrantes y salientes, y engorda la Península para que no se pierda en tamaños chicos.
    land = land.buffer(1.5).buffer(-1.1).simplify(tolerance).buffer(.9).buffer(-.7)
    if land.geom_type != "Polygon":
        land = max(land.geoms, key=lambda p: p.area)
    land = Polygon(land.exterior)
    x0, y0, x1, y1 = land.bounds
    k = size / max(x1 - x0, y1 - y0)
    return affinity.scale(affinity.translate(land, -(x0 + x1) / 2, -(y0 + y1) / 2), k, k, origin=(0, 0))


def curve(poly):
    """Catmull-Rom cerrado, en curvas de Bézier."""
    p = list(poly.exterior.coords)[:-1]; n = len(p); d = f"M{p[0][0]:.2f} {p[0][1]:.2f}"
    for i in range(n):
        a, b, c, e = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        d += f"C{b[0] + (c[0] - a[0]) / 7:.2f} {b[1] + (c[1] - a[1]) / 7:.2f} {c[0] - (e[0] - b[0]) / 7:.2f} {c[1] - (e[1] - b[1]) / 7:.2f} {c[0]:.2f} {c[1]:.2f}"
    return d + "Z"


HOLE = curve(outline(1.05).simplify(.8))
SMALL = curve(outline(1.7, 70).simplify(1.3))
DISC = f"M{R} 0A{R} {R} 0 1 1 {-R} 0A{R} {R} 0 1 1 {R} 0Z"


def letters():
    """L, E y A de Jost 600, a la altura del símbolo."""
    font = instantiateVariableFont(TTFont(ROOT / "public/fonts/Jost-Variable.woff2"), {"wght": 600}); glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    cap = font["OS/2"].sCapHeight; k = 2 * R * .965 / cap; x, parts = R + 15, []
    for ch, after in (("L", 7), ("E", 9), ("A", 0)):
        g = glyphs[cmap[ord(ch)]]; pen = SVGPathPen(glyphs, lambda v: f"{v:.2f}"); left = font["hmtx"][cmap[ord(ch)]][1] * k
        g.draw(TransformPen(pen, (k, 0, 0, -k, x - left, R * .965))); parts.append(pen.getCommands())
        box = font["glyf"][cmap[ord(ch)]]; x += (box.xMax - box.xMin) * k + after
    return "".join(parts), x


WORD, END = letters()


def svg(body, box, title="OLEA"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in box)}" role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'


def main():
    OUT.mkdir(parents=True, exist_ok=True); files = {}
    for old in OUT.iterdir():
        if old.is_file(): old.unlink()
    mark = lambda c, hole=HOLE: f'<path fill="{c}" fill-rule="evenodd" d="{DISC}{hole}"/>'
    for name, c in (("azul", NAVY), ("blanco", ICE), ("negro", "#000000")):
        files[f"simbolo-{name}.svg"] = svg(mark(c), (-50, -50, 100, 100)); files[f"logo-{name}.svg"] = svg(mark(c) + f'<path fill="{c}" d="{WORD}"/>', (-50, -50, END + 50, 100))
    files["simbolo-pequeno.svg"] = svg(mark(NAVY, SMALL), (-50, -50, 100, 100))
    files["favicon.svg"] = svg(f'<style>path{{fill:{NAVY}}}@media(prefers-color-scheme:dark){{path{{fill:#fff}}}}</style><path fill-rule="evenodd" d="{DISC}{SMALL}"/>', (-50, -50, 100, 100))
    files["icono-app.svg"] = svg(f'<rect x="-80" y="-80" width="160" height="160" fill="{NAVY}"/>' + mark(ICE), (-80, -80, 160, 160))
    files["avatar.svg"] = svg(f'<rect x="-90" y="-90" width="180" height="180" fill="{NAVY}"/>' + mark(ICE), (-90, -90, 180, 180))
    stops = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in zip((0, .3, .52, .76, 1), ("#ffc30c", "#e4154c", "#9a166f", "#0071bb", "#71b03c")))
    files["linea.svg"] = svg(f'<defs><linearGradient id="l">{stops}</linearGradient></defs><rect width="1200" height="12" rx="6" fill="url(#l)"/>', (0, 0, 1200, 12), "Línea de OLEA")
    tokens = COLORS
    files["colores.json"] = json.dumps(tokens, indent=1); files["colores.css"] = ":root{" + "".join(f"--olea-{k.replace('_', '-')}:{v};" for k, v in tokens.items()) + "}\n"
    files["app.webmanifest"] = json.dumps({"name": "OLEA", "short_name": "OLEA", "description": "Observatorio polar", "lang": "es", "start_url": "../observatory", "scope": "../", "display": "standalone", "background_color": NAVY, "theme_color": NAVY, "icons": [{"src": f"icono-app-{n}.png", "sizes": f"{n}x{n}", "type": "image/png", "purpose": "any maskable"} for n in (192, 512)]}, ensure_ascii=False, indent=1)
    files["LEEME.txt"] = "Marca de OLEA. (c) 2026 Juan Sebastian Huertas Olea. Todos los derechos sobre el nombre y el simbolo reservados.\nPuedes usarla sin cambios para hablar de OLEA. Para otros usos pide permiso.\nLetra: Futura, con tu licencia, o Jost, que es libre (SIL OFL 1.1).\n"
    for n, t in files.items(): (OUT / n).write_text(t, "utf-8")
    pngs = {"icono-app": (180, 192, 512, 1024), "avatar": (800,), "simbolo-azul": (1024,), "simbolo-blanco": (1024,), "logo-azul": (2400,), "logo-blanco": (2400,)}
    made = []
    for n, sizes in pngs.items():
        for s in sizes:
            f = OUT / f"{n}-{s}.png"; f.write_bytes(cairosvg.svg2png(bytestring=files[n + ".svg"].encode(), output_width=s)); made.append(f.name)
    ico = Image.open(io.BytesIO(cairosvg.svg2png(bytestring=files["simbolo-pequeno.svg"].encode(), output_width=64))); ico.save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    with zipfile.ZipFile(OUT / "OLEA_marca.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted([*files, *made, "favicon.ico"]): z.write(OUT / n, n)
        z.write(ROOT / "public/fonts/Jost-Variable.woff2", "Jost-Variable.woff2")
    (ROOT / "src/lib/brand.ts").write_text(f"// SPDX-License-Identifier: AGPL-3.0-or-later\n// Lo escribe brand/build.py. La O es el océano; su hueco, la Antártida.\nexport const MARK = '{DISC}{HOLE}';\nexport const MARK_SMALL = '{DISC}{SMALL}';\nexport const WORD = '{WORD}';\nexport const LOGO_BOX = '-50 -50 {END + 50:.1f} 100';\n", "utf-8")
    print(len(HOLE), len(SMALL), (OUT / "OLEA_marca.zip").stat().st_size)


if __name__ == "__main__":
    main()
