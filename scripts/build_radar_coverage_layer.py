"""Capa «Dónde mira el radar»: semanas con paso de Sentinel-1 por celda de 0,1 grados (Península, 2023-24).

Entrada: cobertura_ais_radar.json / olea_cobertura_peninsula.json que exporta OLEA_completo.ipynb
(motor Rust olea-cobertura; escenas IW GRDH del catálogo Copernicus). Une celdas vecinas de una misma
fila con el mismo valor para aligerar el archivo; ningún valor cambia.

    python scripts/build_radar_coverage_layer.py olea_cobertura_peninsula.json
"""
import hashlib
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/data/science/radar_coverage_peninsula.geojson"
raw = Path(sys.argv[1]).read_bytes()
season = json.loads(raw)["veranos"][0]
rows = {}
for f in season["capa"]["features"]:
    p = f["properties"]
    rows.setdefault(round(p["lat_c"] * 100), []).append((round(p["lon_c"] * 100), p["semanas_con_radar"], p["semanas_totales"]))
features, cells, never = [], 0, 0
for lat, row in sorted(rows.items()):
    row.sort()
    start = 0
    for i in range(1, len(row) + 1):
        if i < len(row) and row[i][0] == row[i - 1][0] + 10 and row[i][1:] == row[start][1:]:
            continue
        west, east = (row[start][0] - 5) / 100, (row[i - 1][0] + 5) / 100
        south, north = (lat - 5) / 100, (lat + 5) / 100
        weeks, total = row[start][1:]
        features.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]]},
                         "properties": {"weeks": weeks, "total": total}})
        cells += i - start
        never += (i - start) * (weeks == 0)
        start = i
doc = {"type": "FeatureCollection",
       "metadata": {"season": season["verano"], "source": "Copernicus Data Space, catálogo Sentinel-1 IW GRDH; motor OLEA olea-cobertura",
                    "input_sha256": hashlib.sha256(raw).hexdigest(), "cells": cells, "cells_never_covered": never,
                    "note": "Paso de radar no significa buque detectado; sin paso no significa sin tráfico."},
       "features": features}
payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
OUT.write_bytes(payload)
print(cells, "celdas ->", len(features), "polígonos;", never, "sin paso;", len(payload), hashlib.sha256(payload).hexdigest())
