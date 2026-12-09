"""Circumpolar navigation forecast: waves, wind, currents and SST from public model output.

These are physical model forecasts (Open-Meteo Marine: ECMWF WAM / Météo-France MFWAM / NOAA
GFS-Wave blend, and the Open-Meteo weather forecast for wind), not observations and not an
OLEA model. OLEA only samples them on a fixed Southern Ocean grid, reduces them to 6-hourly
steps and labels each value with the standard WMO scales:

  * WMO sea-state code from significant wave height (code 6 "very rough" 4-6 m, 7 "high" 6-9 m,
    8 "very high" 9-14 m, 9 "phenomenal" >14 m);
  * Beaufort force from 10 m wind (8 gale >=34 kn, 10 storm >=48 kn, 12 hurricane force >=64 kn).

It also evaluates the Drake Passage crossing (Ushuaia -> Bahía Fildes, King George Island) for
departures over the next days at a stated speed, reporting the worst waves and wind on the way.
Not a substitute for official marine weather bulletins (METAREA VI / Armada / SHN / DMC).
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from .common import http_get, iso

MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
MARINE_VARS = ("wave_height", "wave_period", "wave_direction", "swell_wave_height",
               "ocean_current_velocity", "ocean_current_direction", "sea_surface_temperature")
WIND_VARS = ("wind_speed_10m", "wind_gusts_10m", "wind_direction_10m")
LATS = tuple(-45.0 - 2.5 * i for i in range(11))          # 45 S .. 70 S
LONS = tuple(-180.0 + 5.0 * i for i in range(72))         # every 5 degrees
STEP_H = 6
FORECAST_DAYS = 7
BATCH = 90                                                # locations per request

SEA_STATE = ((0.1, 1, "rizada"), (0.5, 2, "marejadilla"), (1.25, 3, "marejada"), (2.5, 4, "fuerte marejada"),
             (4.0, 5, "gruesa"), (6.0, 6, "muy gruesa"), (9.0, 7, "arbolada"), (14.0, 8, "montañosa"),
             (float("inf"), 9, "enorme"))
BEAUFORT_KN = (1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64)

USHUAIA = (-68.30, -54.80)
FILDES = (-58.95, -62.20)
ROUTE_KNOTS = 12.0


def sea_state(hs: float | None) -> tuple[int, str] | None:
    if hs is None:
        return None
    if hs <= 0:
        return 0, "calma"
    for limit, code, label in SEA_STATE:
        if hs <= limit:
            return code, label
    return 9, "enorme"


def beaufort(kn: float | None) -> int | None:
    if kn is None:
        return None
    return sum(1 for limit in BEAUFORT_KN if kn >= limit)


def _batched(points: list[tuple[float, float]], size: int):
    for i in range(0, len(points), size):
        yield points[i:i + size]


def _fetch(url: str, points: list[tuple[float, float]], variables: tuple[str, ...], extra: dict[str, Any],
           getter: Callable[..., bytes]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for chunk in _batched(points, BATCH):
        params = {"latitude": ",".join(f"{lat:g}" for lon, lat in chunk),
                  "longitude": ",".join(f"{lon:g}" for lon, lat in chunk),
                  "hourly": ",".join(variables), "timezone": "GMT", "forecast_days": FORECAST_DAYS, **extra}
        payload = json.loads(getter(url, params, timeout=120))
        out.extend(payload if isinstance(payload, list) else [payload])
    if len(out) != len(points):
        raise ValueError(f"Expected {len(points)} locations from {url}, got {len(out)}")
    return out


def _round(v: Any, digits: int = 1) -> float | None:
    return None if v is None else round(float(v), digits)


def build_grid(getter: Callable[..., bytes] = http_get) -> dict[str, Any]:
    points = [(lon, lat) for lat in LATS for lon in LONS]
    marine = _fetch(MARINE_URL, points, MARINE_VARS, {}, getter)
    wind = _fetch(WEATHER_URL, points, WIND_VARS, {"wind_speed_unit": "kn"}, getter)
    times = marine[0]["hourly"]["time"]
    keep = [i for i, t in enumerate(times) if int(t[11:13]) % STEP_H == 0]
    cells = []
    for (lon, lat), m, w in zip(points, marine, wind):
        mh, wh = m["hourly"], w["hourly"]
        hs = [mh["wave_height"][i] for i in keep]
        if all(v is None for v in hs):            # land, ice shelf or no wave-model coverage
            continue
        cells.append({
            "lon": lon, "lat": lat,
            "hs_m": [_round(v) for v in hs],
            "tp_s": [_round(mh["wave_period"][i]) for i in keep],
            "dir_deg": [_round(mh["wave_direction"][i], 0) for i in keep],
            "swell_m": [_round(mh["swell_wave_height"][i]) for i in keep],
            "current_kmh": [_round(mh["ocean_current_velocity"][i]) for i in keep],
            "current_dir_deg": [_round(mh["ocean_current_direction"][i], 0) for i in keep],
            "sst_c": [_round(mh["sea_surface_temperature"][i]) for i in keep],
            "wind_kn": [_round(wh["wind_speed_10m"][i], 0) for i in keep],
            "gust_kn": [_round(wh["wind_gusts_10m"][i], 0) for i in keep],
            "wind_dir_deg": [_round(wh["wind_direction_10m"][i], 0) for i in keep],
        })
    return {"times": [times[i] + "Z" for i in keep], "cells": cells}


def summarize(grid: dict[str, Any]) -> dict[str, Any]:
    """Share of ocean cells reaching WMO thresholds, per 6-hour step."""
    steps = []
    for k, t in enumerate(grid["times"]):
        hs = [c["hs_m"][k] for c in grid["cells"] if c["hs_m"][k] is not None]
        wind = [c["wind_kn"][k] for c in grid["cells"] if c["wind_kn"][k] is not None]
        steps.append({
            "time": t,
            "cells": len(hs),
            "max_hs_m": max(hs) if hs else None,
            "share_hs_ge_6m": round(sum(v >= 6 for v in hs) / len(hs), 3) if hs else None,
            "share_gale_ge_34kn": round(sum(v >= 34 for v in wind) / len(wind), 3) if wind else None,
        })
    return {"steps": steps}


def _great_circle(a: tuple[float, float], b: tuple[float, float], n: int) -> list[tuple[float, float]]:
    (lon1, lat1), (lon2, lat2) = [(math.radians(x), math.radians(y)) for x, y in (a, b)]
    p = (math.cos(lat1) * math.cos(lon1), math.cos(lat1) * math.sin(lon1), math.sin(lat1))
    q = (math.cos(lat2) * math.cos(lon2), math.cos(lat2) * math.sin(lon2), math.sin(lat2))
    omega = math.acos(max(-1.0, min(1.0, sum(x * y for x, y in zip(p, q)))))
    out = []
    for i in range(n + 1):
        f = i / n
        s1, s2 = math.sin((1 - f) * omega) / math.sin(omega), math.sin(f * omega) / math.sin(omega)
        v = [s1 * x + s2 * y for x, y in zip(p, q)]
        out.append((math.degrees(math.atan2(v[1], v[0])), math.degrees(math.atan2(v[2], math.hypot(v[0], v[1])))))
    return out


def route_distance_nm(points: list[tuple[float, float]]) -> float:
    total = 0.0
    for (lon1, lat1), (lon2, lat2) in zip(points, points[1:]):
        a = (math.sin(math.radians(lat2 - lat1) / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
             * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
        total += 2 * 3440.065 * math.asin(math.sqrt(a))
    return total


def drake_windows(now: datetime, getter: Callable[..., bytes] = http_get, knots: float = ROUTE_KNOTS) -> dict[str, Any]:
    """Worst Hs and wind met on the Ushuaia -> Fildes great circle for departures every 6 h."""
    route = _great_circle(USHUAIA, FILDES, 12)
    marine = _fetch(MARINE_URL, route, ("wave_height",), {}, getter)
    wind = _fetch(WEATHER_URL, route, ("wind_speed_10m",), {"wind_speed_unit": "kn"}, getter)
    def by_time(payload, variable):
        hourly = payload["hourly"]
        return {datetime.fromisoformat(t).replace(tzinfo=timezone.utc): value
                for t, value in zip(hourly["time"], hourly[variable])}

    waves = [by_time(payload, "wave_height") for payload in marine]
    winds = [by_time(payload, "wind_speed_10m") for payload in wind]
    legs = [0.0]
    for k in range(1, len(route)):
        legs.append(legs[-1] + route_distance_nm(route[k - 1:k + 1]))
    total_nm = legs[-1]
    start = now.replace(minute=0, second=0, microsecond=0)
    start += timedelta(hours=(STEP_H - start.hour % STEP_H) % STEP_H)
    windows = []
    for d in range(0, 5 * 24, STEP_H):
        depart = start + timedelta(hours=d)
        worst_hs = worst_wind = None
        complete = True
        for k, nm in enumerate(legs):
            t = depart + timedelta(hours=round(nm / knots))
            hs = waves[k].get(t)
            wkn = winds[k].get(t)
            if hs is None or wkn is None:
                complete = False
                worst_hs = worst_wind = None
                break
            worst_hs = hs if worst_hs is None else max(worst_hs, hs)
            worst_wind = wkn if worst_wind is None else max(worst_wind, wkn)
        state = sea_state(worst_hs)
        windows.append({
            "depart_utc": iso(depart),
            "arrive_utc": iso(depart + timedelta(hours=round(total_nm / knots))),
            "complete": complete,
            "max_hs_m": _round(worst_hs), "max_wind_kn": _round(worst_wind, 0),
            "wmo_sea_state": state[0] if state else None, "wmo_sea_state_es": state[1] if state else None,
            "beaufort": beaufort(worst_wind),
        })
    return {"from": "Ushuaia", "to": "Bahía Fildes (isla Rey Jorge)", "distance_nm": round(total_nm),
            "speed_kn": knots, "windows": windows}


def run(now: datetime, getter: Callable[..., bytes] = http_get) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return (summary product, grid product)."""
    grid = build_grid(getter)
    meta = {
        "generated_utc": iso(now), "kind": "model_forecast",
        "sources": {"waves_currents_sst": "Open-Meteo Marine API (ECMWF WAM / MFWAM / GFS-Wave blend)",
                    "wind": "Open-Meteo forecast API (best_match)", "url_marine": MARINE_URL, "url_weather": WEATHER_URL},
        "grid": {"lat": [LATS[0], LATS[-1], 2.5], "lon": [LONS[0], LONS[-1], 5.0], "step_h": STEP_H, "days": FORECAST_DAYS},
        "scales": {"sea_state": "WMO code 3700 (Douglas)", "wind": "Beaufort (knots)"},
        "disclaimer": "Salida de modelos públicos, no observaciones. No sustituye los partes meteorológicos marinos oficiales.",
    }
    summary = {"product": "olea_navigation_forecast", **meta, "summary": summarize(grid), "drake": drake_windows(now, getter)}
    grid_product = {"product": "olea_navigation_forecast_grid", **meta, **grid}
    return summary, grid_product
