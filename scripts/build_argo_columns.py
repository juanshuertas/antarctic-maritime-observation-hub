"""Columnas de océano medidas por boyas Argo al sur de 58° S en la última semana, para la obra «Monolito».

Lee el índice semanal del GDAC de Coriolis, toma perfiles repartidos por longitud (uno por boya) y guarda,
en cada profundidad de la lista, el nivel medido más cercano con bandera de calidad 1 o 2. No interpola.
Datos: programa internacional Argo, doi 10.17882/42182 (CC BY 4.0).

    python scripts/build_argo_columns.py
"""
import io
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.io import netcdf_file

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/web/public/data/science/argo_columns.json"
HOME = "https://data-argo.ifremer.fr/"
COLUMNS, SOUTH = 64, -58.0
DEPTHS = [5, 15, 25, 40, 55, 70, 85, 100, 120, 140, 160, 180, 200, 230, 260, 300, 340, 380, 430, 480, 540, 600, 670, 740, 820, 900, 990, 1080, 1180, 1280, 1390, 1500, 1620, 1740, 1860, 1970]


def get(path: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(HOME + path, headers={"User-Agent": "OLEA observatory"}), timeout=60) as r:
        return r.read()


def column(row):
    path, date, lat, lon = row
    try:
        with netcdf_file(io.BytesIO(get("dac/" + path)), mmap=False) as f:
            adjusted = f.variables["DATA_MODE"][0] in (b"A", b"D")
            def read(name):
                key = name + "_ADJUSTED" if adjusted else name
                v = np.array(f.variables[key][0], float)
                q = np.array(f.variables[key + "_QC"][0]).astype("U1")
                return np.where(np.isin(q, ["1", "2"]) & (np.abs(v) < 9e4), v, np.nan)
            p, t, s = read("PRES"), read("TEMP"), read("PSAL")
    except Exception as error:
        print("sin leer", path, type(error).__name__)
        return None
    good = np.isfinite(p) & np.isfinite(t) & np.isfinite(s)
    p, t, s = p[good], t[good], s[good]
    if p.size < 30 or p.max() < 1_500 or p.min() > 30:
        return None
    levels = []
    for d in DEPTHS:
        k = int(np.argmin(np.abs(p - d)))
        levels.append([round(float(p[k]), 1), round(float(t[k]), 3), round(float(s[k]), 3)] if abs(p[k] - d) <= max(12, d * 0.05) else None)
    return {"wmo": path.split("/")[1], "file": path, "lat": lat, "lon": lon, "time_utc": f"{date[:4]}-{date[4:6]}-{date[6:8]}T{date[8:10]}:{date[10:12]}Z", "adjusted": adjusted, "levels": levels}


def main():
    rows, seen = [], set()
    for line in get("ar_index_this_week_prof.txt").decode().splitlines():
        q = line.split(",")
        try:
            lat, lon = float(q[2]), float(q[3])
        except (IndexError, ValueError):
            continue
        wmo = q[0].split("/")[1]
        if lat < SOUTH and abs(lon) <= 180 and "/B" not in q[0] and wmo not in seen:
            seen.add(wmo)
            rows.append((q[0], q[1], lat, lon))
    rows.sort(key=lambda r: r[3])
    with ThreadPoolExecutor(6) as pool:
        found = [c for c in pool.map(column, rows) if c]
    if len(found) < 24:
        raise SystemExit(f"solo {len(found)} columnas completas: no se publica")
    keep = [found[int(i)] for i in np.linspace(0, len(found) - 1, min(COLUMNS, len(found)))]
    OUT.write_text(json.dumps({"what": "temperatura (°C) y salinidad por presión (dbar, casi metros), medidas; sin interpolar", "source": "Argo GDAC, Coriolis", "doi": "10.17882/42182", "license": "CC BY 4.0",
                               "columns_found": len(found), "columns": keep}, ensure_ascii=False, separators=(",", ":")) + "\n")
    t = [v[1] for c in keep for v in c["levels"] if v]
    print(len(rows), "boyas,", len(found), "completas,", len(keep), "guardadas;", min(t), "a", max(t), "°C")


main()
