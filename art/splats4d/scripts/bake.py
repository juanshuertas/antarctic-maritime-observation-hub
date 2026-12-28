"""Hornea los datos reales de cada región en una rejilla polar pequeña (EPSG:3031) para las obras.

Relieve IBCSO v2 (fondo marino y superficie del hielo), corriente SMOC, viento GFS archivado y anomalía
de gravedad AntGG2021. Donde la fuente no tiene dato, la celda queda vacía: la obra no lo dibuja.

  pnpm assets:web && python3 art/splats4d/scripts/bake.py
"""
import base64, gzip, hashlib, json, math
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parents[1]
DATA = HERE.parents[1] / "apps/web/public/data"
N, VOID = 192, -32768
#            lon, lat del centro, radio km, exageración vertical
REGIONS = {"cap": ("Casquete al sur de 60° S", 0, -90, 3330, 62), "peninsula": ("Península Antártica y Livingston", -61.5, -64.8, 720, 26),
           "ross": ("Mar de Ross", 176, -75.5, 860, 32), "weddell": ("Mar de Weddell", -44, -71.5, 930, 32),
           "gerlache": ("Estrecho de Gerlache", -62.1, -64.57, 120, 15), "shetland": ("Shetland del Sur y Bransfield", -59.6, -62.6, 130, 13), "norte": ("Norte de la Península", -59.5, -63.6, 285, 22)}
FINE = {"gerlache", "shetland", "norte"}  # relieve IBCSO nativo de 500 m
to_ll = Transformer.from_crs(3031, 4326, always_xy=True); to_xy = Transformer.from_crs(4326, 3031, always_xy=True)
to_ibcso = Transformer.from_crs(4326, 9354, always_xy=True)  # IBCSO v2 es polar estereográfica con escala verdadera a 65° S, no a 71° S
raw = lambda p: (DATA / p).read_bytes()
FILES = {"relief": "science/polar_twin_ibcso_surface.bin", "current": "science/polar_smoc_currents.json", "wind": "science/olea_gfs_20261218T1200Z.json", "gravity": "web/geojson/antgg_gravity_anomaly.geojson"}


def b64(values, scale):
    out = np.where(np.isfinite(values), np.clip(np.round(values * scale), -32767, 32767), VOID).astype("<i2")
    return base64.b64encode(out.tobytes()).decode()


meta = json.loads(raw("science/polar_twin_ibcso_surface.json"))["grid"]
z = np.frombuffer(gzip.decompress(raw(FILES["relief"])), "<i2").reshape(meta["rows"], meta["cols"]).cumsum(axis=1, dtype="<i2").astype(float); z[z == VOID] = np.nan
assert np.nanmin(z) < -8000 and 4000 < np.nanmax(z) < 4600, "relieve mal decodificado"
smoc = json.loads(raw(FILES["current"])); cur = np.frombuffer(base64.b64decode(smoc["data"]), "<i2").reshape(2, smoc["n"], smoc["n"]).astype(float) / 1000; cur[cur < -32] = np.nan
gfs = json.loads(raw(FILES["wind"])); wind = [np.array([np.nan if v is None else v for v in gfs[k]], float).reshape(40, 360) for k in ("u10", "v10")]
g = json.loads(raw(FILES["gravity"]))["features"]; gx = np.array([to_xy.transform(*f["geometry"]["coordinates"]) for f in g]); gv = np.array([f["properties"]["gravity_anomaly_mgal"] for f in g]); tree = cKDTree(gx)

fine = json.loads((HERE / "raw/ibcso_norte.json").read_text()); fz = np.frombuffer(gzip.decompress((HERE / "raw/ibcso_norte.i16.gz").read_bytes()), "<i2").reshape(fine["rows"], fine["cols"]).astype(float); fz[fz == VOID] = np.nan

for key, (name, lon, lat, km, exaggeration) in REGIONS.items():
    cx, cy = to_xy.transform(lon, lat); half = km * 1000; axis = (np.arange(N) + .5) / N * 2 - 1; X, Y = np.meshgrid(cx + axis * half, cy - axis * half); LO, LA = to_ll.transform(X, Y)
    r = np.round((LA - meta["origin_lat"]) / meta["step_lat"] - .5).astype(int); c = np.round((LO - meta["origin_lon"]) / meta["step_lon"] - .5).astype(int) % meta["cols"]
    ok = (r >= 0) & (r < meta["rows"]); relief = np.where(ok, z[np.clip(r, 0, meta["rows"] - 1), c], np.nan)
    if key in FINE:
        XI, YI = to_ibcso.transform(LO, LA); fi, fj = np.floor((XI - fine["x0"]) / fine["dx"]).astype(int), np.floor((YI - fine["y0"]) / fine["dy"]).astype(int); has = (fi >= 0) & (fj >= 0) & (fi < fine["cols"]) & (fj < fine["rows"]); native = np.where(has, fz[np.clip(fj, 0, fine["rows"] - 1), np.clip(fi, 0, fine["cols"] - 1)], np.nan)
        good_ = np.isfinite(relief) & np.isfinite(native); assert np.corrcoef(relief[good_], native[good_])[0, 1] > .95, "el relieve fino no coincide con el de referencia"
        print(key, "relieve de 500 m en", round(float(np.isfinite(native).mean()) * 100, 1), "%; el resto, IBCSO reducido"); relief = np.where(np.isfinite(native), native, relief)
    i, j = np.round((X + smoc["half"]) / smoc["step"]).astype(int), np.round((Y + smoc["half"]) / smoc["step"]).astype(int); inside = (i >= 0) & (j >= 0) & (i < smoc["n"]) & (j < smoc["n"])
    a, ca, sa = np.radians(LO), np.cos(np.radians(LO)), np.sin(np.radians(LO))
    plane = lambda u, v: (u * ca + v * sa, -u * sa + v * ca)
    cu, cv = plane(*(np.where(inside, k[np.clip(j, 0, smoc["n"] - 1), np.clip(i, 0, smoc["n"] - 1)], np.nan) for k in cur))
    row, col = np.round(LA).astype(int) + 89, np.round(LO).astype(int) % 360; good = (LA <= -60) & (LA >= -88.5)
    wu, wv = plane(*(np.where(good, k[np.clip(row, 0, 39), col], np.nan) for k in wind))
    d, n = tree.query(np.column_stack([X.ravel(), Y.ravel()])); grav = np.where(d < 50_000, gv[n], np.nan).reshape(N, N)
    doc = {"region": key, "name": name, "n": N, "half_km": km, "center": [lon, lat], "crs": "EPSG:3031", "vertical_exaggeration": exaggeration, **({"fine": True} if key in FINE else {}), "nodata": VOID,
           "sources": [{"layer": "Relieve", "source": "IBCSO v2 (Dorschel et al. 2022)", "license": "CC BY 4.0", "time": "2022", "unit": "m", "file": FILES["relief"]},
                       {"layer": "Corriente superficial", "source": smoc["model"], "license": smoc["license"], "time": smoc["valid_time_utc"], "unit": "m/s", "file": FILES["current"]},
                       {"layer": "Viento a 10 m", "source": "NOAA GFS 1°, archivado", "license": "Dominio público", "time": "2026-12-18T12:00:00Z", "unit": "m/s", "file": FILES["wind"]},
                       {"layer": "Anomalía de gravedad", "source": "AntGG2021 (Scheinert et al.), PANGAEA.971238", "license": "por verificar en PANGAEA", "time": "2021", "unit": "mGal", "file": FILES["gravity"]}],
           "relief": b64(relief, 1), "cu": b64(cu, 1000), "cv": b64(cv, 1000), "wu": b64(wu, 100), "wv": b64(wv, 100), "gravity": b64(grav, 10)}
    for s in doc["sources"]:
        if s["layer"] == "Relieve" and key in FINE:
            s.update(source=fine["source"], file="IBCSO_v2_ice-surface.tif", sha256=fine["source_file_sha256"]); continue
        s["sha256"] = hashlib.sha256(raw(s["file"])).hexdigest()
    s = lambda u, v: np.hypot(u, v)[np.isfinite(u)]
    doc["stats"] = {"mean_current_ms": round(float(s(cu, cv).mean()), 3), "max_current_ms": round(float(s(cu, cv).max()), 3), "mean_wind_ms": round(float(s(wu, wv).mean()), 2), "max_wind_ms": round(float(s(wu, wv).max()), 2), "min_relief_m": int(np.nanmin(relief)), "max_relief_m": int(np.nanmax(relief))}
    (HERE / "data" / f"{key}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf8"); print(key, doc["stats"])
