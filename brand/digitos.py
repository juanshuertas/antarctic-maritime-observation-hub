# SPDX-License-Identifier: AGPL-3.0-or-later
"""Dígitos vivos: textura propia de OLEA hecha con números reales.

Cada columna es un año y cada renglón un momento del año. El número es la extensión del hielo marino antártico
(millones de km², NSIDC Sea Ice Index v4). El brillo sube con el hielo. El tono dice si hubo más o menos que el
promedio de esa fecha: frío, más; rosa y naranja, menos.

    python3 brand/digitos.py     escribe brand/texturas/digitos.svg y digitos_gordos.svg
"""
import colorsys, datetime as dt, json, math, random
from pathlib import Path

HERE = Path(__file__).resolve().parent; DATA = json.loads((HERE.parent / "apps/web/public/data/science/sea_ice_daily.json").read_text())["years"]
DAY = lambda k: (dt.date(2001, max(1, k // 100), min(28, k % 100)) - dt.date(2001, 1, 1)).days + max(0, k % 100 - 28)
YEARS = {int(y): sorted((DAY(k), v) for k, v in rows) for y, rows in DATA.items()}
# Trazos propios, gordos y de esquina cortada, en una caja de 6 x 10.
GLYPH = {"0": "M1.4 1H4.6V9H1.4Z", "1": "M1.6 2.4L3.4 1V9", "2": "M1.2 1H4.8V4.4L1.2 6.4V9H4.8", "3": "M1.2 1H4.8V9H1.2M2.4 5H4.8", "4": "M1.2 1V5.6H4.8M4.8 1V9", "5": "M4.8 1H1.2V5H4.8V7.6L3.6 9H1.2", "6": "M4.8 1H2.6L1.2 2.6V9H4.8V5H1.2", "7": "M1.2 1H4.8L2.6 9", "8": "M1.2 1H4.8V9H1.2ZM1.2 5H4.8", "9": "M4.8 5H1.2V1H4.8V7.6L3.4 9H1.2", ".": "M3 8.4V9"}


def value(year, day):
    """El dato más cercano, si hay uno a dos días o menos. Si no, nada."""
    best = min(YEARS.get(year, []), key=lambda q: abs(q[0] - day), default=None); return best[1] if best and abs(best[0] - day) <= 2 else None


def tile(first, last, rows, seed=4, weight=1.15, box=1000):
    """Dibujo cuadrado: devuelve el contenido del SVG, sin fondo."""
    r = random.Random(seed); years = range(first, last + 1); cw = box / len(years); k = cw / 25.5; rh = box / rows; out = {}
    lo, hi = 1.8, 20.2; ky = rh / 11.2
    for j in range(rows):
        d = round(j * 364 / rows); have = {y: value(y, d) for y in years}; base = [v for v in (value(y, d) for y in range(1981, 2011)) if v]; mean = sum(base) / len(base) if base else None
        for i, y in enumerate(years):
            v = have[y]
            if v is None or mean is None: continue
            an = max(-1, min(1, (v - mean) / 1.6)); br = .52 + .48 * ((v - lo) / (hi - lo)) ** .8; h = .52 + .10 * an + r.uniform(-.09, .09) if an > -.12 else .90 + .10 * (-an) + r.uniform(-.07, .06); s = .42 + .22 * r.random(); br *= r.choice((1, 1, .86, .72)); c = "#%02x%02x%02x" % tuple(round(255 * q) for q in colorsys.hsv_to_rgb(h % 1, s, min(1, br)))
            for q, ch in enumerate(f"{v:05.2f}"): out.setdefault(c, []).append(f'<path transform="translate({i * cw + q * 5.05 * k + .3 * k:.1f} {j * rh:.1f}) scale({k:.3f} {ky:.3f})" d="{GLYPH[ch]}"/>')
    return f'<g fill="none" stroke-width="{weight}" stroke-linejoin="round" stroke-linecap="round">' + "".join(f'<g stroke="{c}">{"".join(v)}</g>' for c, v in out.items()) + "</g>"


def write():
    for name, a in (("digitos", (1991, 2026, 90)), ("digitos_gordos", (2015, 2026, 34))):
        (HERE / f"texturas/{name}.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000"><rect width="1000" height="1000" fill="#06060c"/>{tile(*a)}</svg>')


if __name__ == "__main__": write()
