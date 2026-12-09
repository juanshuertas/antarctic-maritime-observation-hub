"""Build the Spilhaus surface-current field used by the One Ocean map.

Source: Open-Meteo Marine API, variable ``ocean_current_velocity`` / ``ocean_current_direction``,
which serves the MeteoFrance SMOC product at 0.08 deg ("Eulerian, waves and tides", i.e. the
total surface current). Every sample is requested for the SAME valid hour so the field is one
consistent snapshot.

Sampling: ocean points only (Spilhaus land mask), every 2.5 deg south of 40 S (the focus of OLEA),
every 3 deg from 38 S to 66 N and every 3 x 6 deg in the Arctic. About 4,800 points, paced to stay
well inside Open-Meteo's free limits (each coordinate counts as one call).

Output (apps/web/public/data/science/):
  spilhaus_currents.bin   int16 little-endian, 4 planes of N x N, millimetres per second:
                          [vx, vy] velocity in projected ESRI:54099 metres per real second,
                          [u, v]   real eastward / northward current.
                          Row j runs from y=-half to +half, column i from x=-half to +half.
                          -32768 = no data (land, outside the projection or no sample nearby).
  spilhaus_currents.json  metadata, interpolation method and every raw sample (provenance).
Both are registered with SHA-256 in scientific_products.json.

Usage:
  python scripts/build_spilhaus_currents.py --data C:/AMOH/data            # reuse latest cache
  python scripts/build_spilhaus_currents.py --data C:/AMOH/data --refresh  # new snapshot
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import ssl
import time
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image
from pyproj import Geod, Transformer
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
SCIENCE = ROOT / "apps/web/public/data/science"
API = "https://marine-api.open-meteo.com/v1/marine"
HALF = 15_000_000
N = 181
NODATA = -32768
CHUNK = 100
MAX_COORDS_PER_MINUTE = 400
IDW_NEIGHBOURS = 6
IDW_RADIUS_KM = 450.0
EARTH_KM = 6371.0088

forward = Transformer.from_crs(4326, "ESRI:54099", always_xy=True)
inverse = Transformer.from_crs("ESRI:54099", 4326, always_xy=True)
geod = Geod(ellps="WGS84")


def ocean_mask():
    """Spilhaus land raster published with the map: palette index 1 = ocean."""
    pixels = np.array(Image.open(SCIENCE / "one_ocean_land.png"))
    size = pixels.shape[0]

    def is_ocean(x, y):
        i = np.clip(((np.asarray(x) / HALF + 1) / 2 * size).astype(int), 0, size - 1)
        j = np.clip(((1 - np.asarray(y) / HALF) / 2 * size).astype(int), 0, size - 1)
        return pixels[j, i] == 1

    return is_ocean


def sample_points(is_ocean):
    bands = [(-77.5, -40.0, 2.5, 2.5), (-37.0, 66.0, 3.0, 3.0), (69.0, 87.0, 3.0, 6.0)]
    points = []
    for lat0, lat1, dlat, dlon in bands:
        for lat in np.arange(lat0, lat1 + 1e-9, dlat):
            for lon in np.arange(-180.0, 180.0, dlon):
                points.append((round(float(lon), 2), round(float(lat), 2)))
    lon, lat = np.array(points).T
    x, y = forward.transform(lon, lat)
    keep = np.isfinite(x) & np.isfinite(y)
    keep[keep] = is_ocean(x[keep], y[keep])
    return [p for p, k in zip(points, keep) if k]


def ssl_context():
    bundle = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    return ssl.create_default_context(cafile=bundle) if bundle else ssl.create_default_context()


def fetch(points, hour, cache):
    cache.mkdir(parents=True, exist_ok=True)
    context = ssl_context()
    records = []
    started = time.monotonic()
    for start in range(0, len(points), CHUNK):
        chunk = points[start:start + CHUNK]
        path = cache / f"chunk_{start // CHUNK:03d}.json"
        if not path.exists():
            query = urllib.parse.urlencode({
                "latitude": ",".join(str(lat) for _, lat in chunk),
                "longitude": ",".join(str(lon) for lon, _ in chunk),
                "hourly": "ocean_current_velocity,ocean_current_direction",
                "start_hour": hour, "end_hour": hour, "timezone": "GMT",
            })
            # Pace by coordinates, not requests: Open-Meteo counts each location as one call.
            budget = (start + len(chunk)) / MAX_COORDS_PER_MINUTE * 60
            wait = budget - (time.monotonic() - started)
            if wait > 0:
                time.sleep(wait)
            for attempt in range(4):
                try:
                    with urllib.request.urlopen(f"{API}?{query}", timeout=60, context=context) as response:
                        payload = response.read()
                    break
                except Exception:
                    if attempt == 3:
                        raise
                    time.sleep(20 * (attempt + 1))
            path.write_bytes(payload)
            print(f"  {start + len(chunk)}/{len(points)} coordinates", flush=True)
        body = json.loads(path.read_bytes())
        body = body if isinstance(body, list) else [body]
        for (lon, lat), item in zip(chunk, body):
            hourly = item.get("hourly", {})
            speed = (hourly.get("ocean_current_velocity") or [None])[0]
            direction = (hourly.get("ocean_current_direction") or [None])[0]
            time_utc = (hourly.get("time") or [None])[0]
            if speed is None or direction is None or time_utc != hour:
                continue
            records.append({"lon": lon, "lat": lat, "grid_lon": item["longitude"], "grid_lat": item["latitude"],
                            "kmh": float(speed), "toward_deg": float(direction)})
    return records


def unit(lon, lat):
    lon, lat = np.radians(lon), np.radians(lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=-1)


def build_grid(records, is_ocean):
    lon_s = np.array([r["grid_lon"] for r in records])
    lat_s = np.array([r["grid_lat"] for r in records])
    speed = np.array([r["kmh"] for r in records]) / 3.6
    toward = np.radians([r["toward_deg"] for r in records])
    u_s, v_s = speed * np.sin(toward), speed * np.cos(toward)
    tree = cKDTree(unit(lon_s, lat_s))

    axis = np.linspace(-HALF, HALF, N)
    x, y = np.meshgrid(axis, axis)
    lon, lat = inverse.transform(x, y)
    valid = np.isfinite(lon) & np.isfinite(lat)
    valid[valid] = is_ocean(x[valid], y[valid])
    planes = np.full((4, N, N), NODATA, dtype="<i2")

    idx = np.argwhere(valid)
    glon, glat = lon[valid], lat[valid]
    chord = 2 * math.sin(IDW_RADIUS_KM / EARTH_KM / 2)
    dist, nearest = tree.query(unit(glon, glat), k=IDW_NEIGHBOURS, distance_upper_bound=chord)
    found = np.isfinite(dist)
    weights = np.where(found, 1.0 / np.maximum(dist, 1e-6) ** 2, 0.0)
    total = weights.sum(axis=1)
    ok = total > 0
    safe = np.where(found, nearest, 0)
    u = (weights * u_s[safe]).sum(axis=1) / np.where(ok, total, 1)
    v = (weights * v_s[safe]).sum(axis=1) / np.where(ok, total, 1)

    # Projected velocity: step 10 km along the current bearing and measure the projected
    # displacement, so particles advected in ESRI:54099 metres follow the real trajectory.
    step = 10_000.0
    s = np.hypot(u, v)
    azimuth = np.degrees(np.arctan2(u, v))
    lon2, lat2, _ = geod.fwd(glon, glat, azimuth, np.full_like(glon, step))
    x2, y2 = forward.transform(lon2, lat2)
    x1, y1 = x[valid], y[valid]
    dx, dy = (x2 - x1) / step * s, (y2 - y1) / step * s
    scale = np.hypot(x2 - x1, y2 - y1) / step
    # Reject steps that jump a projection seam (scale far from the local Spilhaus value).
    ok &= np.isfinite(dx) & np.isfinite(dy) & (scale < 12)
    for plane, values in enumerate((dx, dy, u, v)):
        mm = np.clip(np.round(values * 1000), -32767, 32767).astype("<i2")
        planes[plane, idx[ok, 0], idx[ok, 1]] = mm[ok]
    return planes, int(ok.sum())


def update_manifest(names):
    path = SCIENCE / "scientific_products.json"
    index = json.loads(path.read_bytes())
    for name in names:
        content = (SCIENCE / name).read_bytes()
        index[name] = {"bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}
    path.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=Path(os.environ.get("OLEA_DATA", "C:/AMOH/data")))
    parser.add_argument("--refresh", action="store_true", help="download a new snapshot")
    args = parser.parse_args()

    root = args.data / "ocean_cache/spilhaus_currents"
    is_ocean = ocean_mask()
    points = sample_points(is_ocean)
    snapshots = sorted(p for p in root.glob("*") if p.is_dir()) if root.exists() else []
    if args.refresh or not snapshots:
        hour = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:00")
        cache = root / hour.replace(":", "")
        print(f"Requesting {len(points)} ocean points for {hour} UTC")
    else:
        cache = snapshots[-1]
        stamp = cache.name
        hour = f"{stamp[:13]}:{stamp[13:15]}"
        print(f"Reusing cached snapshot {hour} UTC")
    retrieved = datetime.now(timezone.utc).isoformat(timespec="seconds")
    records = fetch(points, hour, cache)
    if len(records) < 0.8 * len(points):
        raise SystemExit(f"Only {len(records)}/{len(points)} samples returned; not publishing.")
    planes, nodes = build_grid(records, is_ocean)

    binary = planes.tobytes()
    (SCIENCE / "spilhaus_currents.bin").write_bytes(binary)
    speeds = np.array([r["kmh"] for r in records]) / 3.6
    meta = {
        "kind": "total surface ocean current (Eulerian + waves + tides), single valid hour",
        "model": "MeteoFrance SMOC 0.08 deg via Open-Meteo Marine API",
        "source": API + "?hourly=ocean_current_velocity,ocean_current_direction",
        "license": "Open-Meteo data CC BY 4.0; underlying model Copernicus Marine Service / Meteo-France",
        "valid_time_utc": hour + "Z",
        "retrieved_utc": retrieved,
        "crs": "ESRI:54099",
        "half": HALF, "n": N, "nodata": NODATA,
        "layout": "int16 LE, planes [vx, vy, u, v] in mm/s; vx,vy = ESRI:54099 metres per real second; "
                  "u,v = real east/north; row j from y=-half to +half, column i from x=-half",
        "interpolation": f"inverse-distance weighting (power 2) of the {IDW_NEIGHBOURS} nearest samples within "
                         f"{IDW_RADIUS_KM:.0f} km; ocean nodes of the published Spilhaus land mask only. "
                         "Samples every 2.5-3 deg do not resolve eddies or narrow boundary currents.",
        "sampling": "ocean points every 2.5 deg south of 40 S, 3 deg from 38 S to 66 N, 3 x 6 deg north of 69 N",
        "sample_count": len(records), "requested_points": len(points), "grid_nodes_with_data": nodes,
        "speed_m_s": {"median": round(float(np.median(speeds)), 3), "p95": round(float(np.percentile(speeds, 95)), 3),
                      "max": round(float(speeds.max()), 3)},
        "bin_sha256": hashlib.sha256(binary).hexdigest(),
        "samples_columns": ["lon", "lat", "model_grid_lon", "model_grid_lat", "speed_km_h", "toward_deg"],
        "samples": [[r["lon"], r["lat"], round(r["grid_lon"], 3), round(r["grid_lat"], 3), r["kmh"], r["toward_deg"]]
                    for r in records],
    }
    (SCIENCE / "spilhaus_currents.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    update_manifest(("spilhaus_currents.json", "spilhaus_currents.bin"))
    print(f"{len(records)} samples -> {nodes} Spilhaus nodes; median {meta['speed_m_s']['median']} m/s")


if __name__ == "__main__":
    main()
