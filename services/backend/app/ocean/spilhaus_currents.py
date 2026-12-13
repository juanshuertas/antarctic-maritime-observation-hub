"""Spilhaus surface-current field for the One Ocean map (MeteoFrance SMOC via Open-Meteo Marine).

Source: Open-Meteo Marine API, variable ``ocean_current_velocity`` / ``ocean_current_direction``,
which serves the MeteoFrance SMOC product at 0.08 deg ("Eulerian, waves and tides", i.e. the
total surface current). Every sample is requested for the SAME valid hour so the field is one
consistent snapshot.

Sampling: ocean points only (Spilhaus land mask), every 2.5 deg south of 40 S (the focus of OLEA),
every 3 deg from 38 S to 66 N and every 3 x 6 deg in the Arctic. About 4,900 points, paced to stay
well inside Open-Meteo's free limits (each coordinate counts as one call).

``build`` returns the two products:
  spilhaus_currents.bin   int16 little-endian, 4 planes of N x N, millimetres per second:
                          [vx, vy] velocity in projected ESRI:54099 metres per real second,
                          [u, v]   real eastward / northward current.
                          Row j runs from y=-half to +half, column i from x=-half to +half.
                          -32768 = no data (land, outside the projection or no sample nearby).
  spilhaus_currents.json  metadata, interpolation method and every raw sample (provenance).

Used by ``scripts/build_spilhaus_currents.py`` (static copy in data/science/) and by the
``currents`` job of ``scripts/run_ocean_forecasts.py`` (daily copy in data/live/ocean/).
Needs pyproj >= 3.8 (PROJ >= 9.6 defines ESRI:54099). A fetch that returns fewer than 80 % of
the points raises: nothing is published from a partial field.
"""
from __future__ import annotations

import hashlib
import json
import math
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np
from PIL import Image
from pyproj import Geod, Transformer
from scipy.spatial import cKDTree

from .common import http_get

API = "https://marine-api.open-meteo.com/v1/marine"
HALF = 15_000_000
N = 181
NODATA = -32768
CHUNK = 100
MAX_COORDS_PER_MINUTE = 400
IDW_NEIGHBOURS = 6
IDW_RADIUS_KM = 450.0
EARTH_KM = 6371.0088
MIN_SHARE = 0.8

forward = Transformer.from_crs(4326, "ESRI:54099", always_xy=True)
inverse = Transformer.from_crs("ESRI:54099", 4326, always_xy=True)
geod = Geod(ellps="WGS84")


def ocean_mask(land_png: Path):
    """Spilhaus land raster published with the map: palette index 1 = ocean."""
    pixels = np.array(Image.open(land_png))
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


def fetch(points, hour: str, cache: Path, getter: Callable[..., bytes] | None = None, log=print):
    """Request every point for one valid hour, caching each chunk so a rerun resumes."""
    cache.mkdir(parents=True, exist_ok=True)
    records = []
    started = time.monotonic()
    for start in range(0, len(points), CHUNK):
        chunk = points[start:start + CHUNK]
        path = cache / f"chunk_{start // CHUNK:03d}.json"
        if not path.exists():
            params = {
                "latitude": ",".join(str(lat) for _, lat in chunk),
                "longitude": ",".join(str(lon) for lon, _ in chunk),
                "hourly": "ocean_current_velocity,ocean_current_direction",
                "start_hour": hour, "end_hour": hour, "timezone": "GMT",
            }
            # Pace by coordinates, not requests: Open-Meteo counts each location as one call.
            budget = (start + len(chunk)) / MAX_COORDS_PER_MINUTE * 60
            wait = budget - (time.monotonic() - started)
            if wait > 0:
                time.sleep(wait)
            payload = (getter or http_get)(API, params, timeout=60, retries=4, backoff=20.0)
            path.write_bytes(payload)
            log(f"  {start + len(chunk)}/{len(points)} coordinates")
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


def snapshot_dir(cache_root: Path, refresh: bool, now: datetime | None = None) -> tuple[Path, str]:
    """Pick the cache folder and valid hour: a new hour on refresh (or empty cache), else the latest."""
    snapshots = sorted(p for p in cache_root.glob("*") if p.is_dir()) if cache_root.exists() else []
    if refresh or not snapshots:
        hour = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:00")
        return cache_root / hour.replace(":", ""), hour
    stamp = snapshots[-1].name
    return snapshots[-1], f"{stamp[:13]}:{stamp[13:15]}"


def prune(cache_root: Path, keep: int) -> None:
    """Keep only the newest ``keep`` raw snapshots (CI cache stays small)."""
    snapshots = sorted(p for p in cache_root.glob("*") if p.is_dir()) if cache_root.exists() else []
    for old in snapshots[:-keep] if keep > 0 else snapshots:
        shutil.rmtree(old, ignore_errors=True)


def build(land_png: Path, cache: Path, hour: str, getter: Callable[..., bytes] | None = None,
          log=print) -> tuple[dict[str, Any], bytes]:
    """Fetch one valid hour and return (metadata JSON, int16 field bytes)."""
    is_ocean = ocean_mask(land_png)
    points = sample_points(is_ocean)
    log(f"Requesting {len(points)} ocean points for {hour} UTC")
    retrieved = datetime.now(timezone.utc).isoformat(timespec="seconds")
    records = fetch(points, hour, cache, getter, log)
    if len(records) < MIN_SHARE * len(points):
        raise RuntimeError(f"Only {len(records)}/{len(points)} SMOC samples returned; not publishing.")
    planes, nodes = build_grid(records, is_ocean)
    binary = planes.tobytes()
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
    return meta, binary
