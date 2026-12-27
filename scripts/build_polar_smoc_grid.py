"""Campo de corrientes real al sur de 48 S en una rejilla EPSG:3031, para las partículas del mapa.

Método de la celda 9.1 del cuaderno «OLEA One Ocean 3D V8»: distancia inversa al cuadrado sobre la
esfera (6 vecinos a menos de 450 km) de las muestras MeteoFrance SMOC ya publicadas en
``spilhaus_currents.json``, y sin dato donde IBCSO v2 está al nivel del mar o por encima (tierra,
hielo continental y plataformas de hielo). Se guardan u (este) y v (norte) reales en mm/s.

A diferencia del cuaderno, NO se quita la divergencia (Helmholtz): aquí el valor se lee en la ficha
y no debe alterarse. ``--check`` recalcula y compara con lo publicado.

    python scripts/build_polar_smoc_grid.py [--check]
"""
import argparse
import base64
import gzip
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
SCIENCE = ROOT / "apps/web/public/data/science"
OUT = SCIENCE / "polar_smoc_currents.json"
LAT_EDGE, STEP, NODATA = -48.0, 50_000, -32768
NEIGHBOURS, RADIUS_KM, EARTH_KM = 6, 450.0, 6371.0088


def unit(lon, lat):
    lon, lat = np.radians(lon), np.radians(lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=-1)


def ibcso(lon, lat):
    meta = json.loads((SCIENCE / "polar_twin_ibcso_surface.json").read_bytes())
    g = meta["grid"]
    raw = np.frombuffer(gzip.decompress((SCIENCE / "polar_twin_ibcso_surface.bin").read_bytes()), dtype="<i2")
    z = np.cumsum(raw.reshape(g["rows"], g["cols"]), axis=1, dtype=np.int16)
    # 180 E es el mismo meridiano que 180 W: sin esto queda una franja sin dato en el antimeridiano.
    col = np.minimum(np.floor(((lon - g["origin_lon"]) % 360) / g["step_lon"]).astype(int), g["cols"] - 1)
    row = np.floor((lat - g["origin_lat"]) / g["step_lat"]).astype(int)
    inside = (col >= 0) & (col < g["cols"]) & (row >= 0) & (row < g["rows"])
    out = np.full(lon.shape, np.nan)
    values = z[np.clip(row, 0, g["rows"] - 1), np.clip(col, 0, g["cols"] - 1)]
    out[inside] = values[inside]
    out[out == meta["nodata"]] = np.nan
    return out


def build():
    source = SCIENCE / "spilhaus_currents.json"
    meta = json.loads(source.read_bytes())
    cols = meta["samples_columns"]
    samples = np.array(meta["samples"], float)
    lon_s, lat_s = samples[:, cols.index("model_grid_lon")], samples[:, cols.index("model_grid_lat")]
    speed = samples[:, cols.index("speed_km_h")] / 3.6
    toward = np.radians(samples[:, cols.index("toward_deg")])
    near = lat_s <= LAT_EDGE + 8
    tree = cKDTree(unit(lon_s[near], lat_s[near]))
    u_s, v_s = (speed * np.sin(toward))[near], (speed * np.cos(toward))[near]

    to_polar = Transformer.from_crs(4326, 3031, always_xy=True)
    edge = abs(to_polar.transform(0.0, LAT_EDGE)[1])
    half = math.ceil(edge / STEP) * STEP
    axis = np.arange(-half, half + 1, STEP)
    x, y = np.meshgrid(axis, axis)
    lon, lat = Transformer.from_crs(3031, 4326, always_xy=True).transform(x, y)
    dist, idx = tree.query(unit(lon, lat).reshape(-1, 3), k=NEIGHBOURS,
                           distance_upper_bound=2 * math.sin(RADIUS_KM / EARTH_KM / 2))
    found = np.isfinite(dist)
    weight = np.where(found, 1 / np.maximum(dist, 1e-6) ** 2, 0)
    total = weight.sum(1)
    idx = np.where(found, idx, 0)
    height = ibcso(lon, lat)
    # Sin celda IBCSO (al norte de su borde, ~50 S) no hay máscara de tierra: tampoco se dibuja.
    valid = (total > 0).reshape(x.shape) & (height < 0) & (np.hypot(x, y) <= edge)
    planes = np.full((2, *x.shape), NODATA, "<i2")
    for plane, value in zip(planes, (u_s, v_s)):
        mm = np.round((weight * value[idx]).sum(1) / np.where(total > 0, total, 1) * 1000).reshape(x.shape)
        plane[valid] = mm[valid].astype("<i2")
    return {
        "kind": "modelado; corriente superficial total (euleriana + oleaje + marea) de una sola hora",
        "model": meta["model"], "license": meta["license"], "valid_time_utc": meta["valid_time_utc"],
        "derived_from": {"spilhaus_currents.json": hashlib.sha256(source.read_bytes()).hexdigest(),
                         "polar_twin_ibcso_surface.bin": hashlib.sha256(
                             (SCIENCE / "polar_twin_ibcso_surface.bin").read_bytes()).hexdigest()},
        "crs": "EPSG:3031", "half": int(half), "step": STEP, "n": len(axis), "nodata": NODATA,
        "layout": "base64 int16 LE, planos [u este, v norte] en mm/s; fila j de y=-half a +half, columna i de x=-half a +half",
        "interpolation": f"IDW potencia 2, {NEIGHBOURS} vecinos a menos de {RADIUS_KM:.0f} km; muestras cada 2,5 grados: no resuelve remolinos",
        "ocean_nodes": int(valid.sum()), "data": base64.b64encode(planes.tobytes()).decode(),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    payload = json.dumps(build(), ensure_ascii=False, separators=(",", ":")).encode()
    if args.check:
        raise SystemExit(0 if OUT.read_bytes() == payload else "polar_smoc_currents.json difiere del recalculado")
    OUT.write_bytes(payload)
    print(OUT.name, len(payload), hashlib.sha256(payload).hexdigest())
