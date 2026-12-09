"""Sea-level forecasts at Southern Ocean tide gauges: harmonic tide + learned meteorological residual.

Training data (all real, all public):
  * UHSLC fast-delivery hourly sea level (https://uhslc.soest.hawaii.edu), one file per gauge;
  * ERA5 hourly mean-sea-level pressure and 10 m wind at the gauge (Open-Meteo archive API).
Operational inputs:
  * IOC Sea Level Station Monitoring Facility, last days of the same gauge (current residual);
  * Open-Meteo forecast API, hourly pressure and wind for the next 72 h.

Model per gauge:
  1. UTide harmonic analysis on the training years -> astronomical tide (can be predicted ahead).
  2. Residual r = observed - tide (storm surge, inverse barometer, seasonal effects).
  3. Gradient boosting predicts r(t0+L) for leads L = 1..72 h from the residual at t0, pressure and
     wind at t0 and t0+L and the season. Trained on ERA5, evaluated on years never seen in training
     against: tide only, inverse barometer, persistence of r(t0), persistence + barometric change.
     Evaluation uses ERA5 as a stand-in for a perfect weather forecast: operational errors are larger.
Every level (training and live) is measured against the trailing 30-day median of the gauge, which
removes datum steps in the non-quality-controlled records and is what the live IOC feed allows.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np

from .common import cached_download, http_get, iso, sha256_bytes

UHSLC_URL = "https://uhslc.soest.hawaii.edu/data/csv/fast/hourly/h{id:03d}.csv"
IOC_URL = "https://www.ioc-sealevelmonitoring.org/service.php"
ERA5_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"


@dataclass(frozen=True)
class Gauge:
    key: str
    name: str
    uhslc_id: int
    ioc_code: str
    ioc_sensors: tuple[str, ...]
    lat: float
    lon: float


# Gauges with UHSLC fast-delivery data up to 2026 AND a live IOC feed (verified 9 Dec 2026).
GAUGES = (
    Gauge("faraday", "Faraday / Vernadsky (Península Antártica)", 700, "vern", ("pr1", "rad", "prs"), -65.25, -64.27),
    Gauge("prat", "Base Prat (Shetland del Sur)", 730, "prat3", ("rad", "pr2"), -62.4783, -59.665),
    Gauge("ushuaia", "Ushuaia (Canal Beagle)", 600, "ushu", ("ra2", "rad", "prs"), -54.805, -68.2891),
    Gauge("stanley", "Port Stanley (Malvinas/Falkland)", 290, "stan2", ("ra2", "rad", "pr1"), -51.75, -57.9333),
    Gauge("deseado", "Puerto Deseado (Patagonia)", 286, "dese", ("rad", "prs"), -47.7535, -65.9147),
)
TRAIN_START = date(2017, 1, 1)
TEST_START = date(2024, 1, 1)
LEADS = np.arange(1, 73, 3)          # 1, 4, ..., 70 h for training/evaluation
ORIGIN_STEP_H = 6
IB_M_PER_HPA = -0.01                 # inverse barometer: -1 cm per hPa
BASE_DAYS = 30                       # trailing baseline that every level is measured against
MIN_VALID_SHARE = 0.5                # quality gate: share of valid hours since 2017
MAX_TIDE_MAE_M = 0.20                # quality gate: tide-only test error


# ----------------------------------------------------------------------------- parsing

def parse_uhslc_csv(text: str) -> tuple[np.ndarray, np.ndarray]:
    """Return (hours since 1970 as int64, sea level in metres) with missing values dropped."""
    rows = np.loadtxt(text.splitlines(), delimiter=",", dtype=np.int64, ndmin=2)
    valid = rows[:, 4] > -30000
    rows = rows[valid]
    days = (np.array([date(int(y), int(m), int(d)).toordinal() for y, m, d in rows[:, :3]], dtype=np.int64)
            - date(1970, 1, 1).toordinal())
    hours = days * 24 + rows[:, 3]
    return hours, rows[:, 4].astype(float) / 1000.0


def _hour_index(stamps: list[str]) -> np.ndarray:
    return np.array([int(datetime.fromisoformat(s).replace(tzinfo=timezone.utc).timestamp() // 3600)
                     for s in stamps], dtype=np.int64)


def parse_open_meteo_hourly(payload: dict[str, Any]) -> dict[str, np.ndarray]:
    h = payload["hourly"]
    speed = np.array(h["wind_speed_10m"], dtype=float)
    direction = np.radians(np.array(h["wind_direction_10m"], dtype=float))
    return {
        "hour": _hour_index(h["time"]),
        "mslp": np.array(h["pressure_msl"], dtype=float),
        # meteorological convention: direction the wind blows FROM
        "u": -speed * np.sin(direction),
        "v": -speed * np.cos(direction),
    }


def parse_ioc(payload: list[dict[str, Any]], sensors: tuple[str, ...]) -> tuple[np.ndarray, np.ndarray, str | None]:
    """Hourly means (hour index, metres) from the first available preferred sensor."""
    by_sensor: dict[str, list[tuple[float, float]]] = {}
    for row in payload:
        try:
            t = datetime.strptime(row["stime"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
            by_sensor.setdefault(row["sensor"], []).append((t, float(row["slevel"])))
        except (KeyError, TypeError, ValueError):
            continue
    for sensor in sensors:
        rows = by_sensor.get(sensor)
        if not rows or len(rows) < 48:
            continue
        t = np.array([r[0] for r in rows])
        z = np.array([r[1] for r in rows])
        # Robust spike removal around a running median (IOC data are not quality controlled).
        order = np.argsort(t)
        t, z = t[order], z[order]
        med = np.array([np.median(z[max(0, i - 15):i + 16]) for i in range(len(z))])
        dev = np.abs(z - med)
        mad = np.median(dev) or 1e-3
        keep = dev < 6 * 1.4826 * mad
        hours = (t[keep] // 3600).astype(np.int64)
        uniq, inv = np.unique(hours, return_inverse=True)
        sums = np.bincount(inv, weights=z[keep])
        counts = np.bincount(inv)
        return uniq, sums / counts, sensor
    return np.array([], dtype=np.int64), np.array([]), None


# ----------------------------------------------------------------------------- downloads

def download_era5(gauge: Gauge, start: date, end: date, cache: Path | None,
                  getter: Callable[..., bytes] = http_get) -> dict[str, np.ndarray]:
    """ERA5 at the gauge in calendar-year chunks (stable cache names; halved on failure)."""
    parts: list[dict[str, np.ndarray]] = []
    for year in range(start.year, end.year + 1):
        a, b = max(start, date(year, 1, 1)), min(end, date(year, 12, 31))
        parts.extend(_era5_chunk(gauge, a, b, cache, getter))
    hours = np.concatenate([p["hour"] for p in parts])
    order = np.argsort(hours)
    return {k: np.concatenate([p[k] for p in parts])[order] for k in ("hour", "mslp", "u", "v")}


def _era5_chunk(gauge: Gauge, a: date, b: date, cache: Path | None, getter) -> list[dict[str, np.ndarray]]:
    name = f"era5/{gauge.key}_{a.isoformat()}_{b.isoformat()}.json"
    complete = b < date.today() - timedelta(days=10)
    if cache is not None and (cache / name).is_file() and complete:
        return [parse_open_meteo_hourly(json.loads((cache / name).read_bytes()))]
    params = {"latitude": gauge.lat, "longitude": gauge.lon, "start_date": a.isoformat(), "end_date": b.isoformat(),
              "hourly": "pressure_msl,wind_speed_10m,wind_direction_10m", "wind_speed_unit": "ms", "timezone": "GMT"}
    try:
        payload = json.loads(getter(ERA5_URL, params, timeout=170, retries=1))
    except RuntimeError:
        if (b - a).days < 20:
            raise
        mid = a + (b - a) / 2
        halves = [_era5_payload(gauge, a, mid, getter), _era5_payload(gauge, mid + timedelta(days=1), b, getter)]
        payload = {"hourly": {k: halves[0]["hourly"][k] + halves[1]["hourly"][k] for k in halves[0]["hourly"]}}
    if cache is not None and complete:
        (cache / name).parent.mkdir(parents=True, exist_ok=True)
        (cache / name).write_text(json.dumps(payload), encoding="utf-8")
    return [parse_open_meteo_hourly(payload)]


def _era5_payload(gauge: Gauge, a: date, b: date, getter) -> dict[str, Any]:
    """Raw Open-Meteo archive payload for [a, b], splitting the interval when a request fails."""
    params = {"latitude": gauge.lat, "longitude": gauge.lon, "start_date": a.isoformat(), "end_date": b.isoformat(),
              "hourly": "pressure_msl,wind_speed_10m,wind_direction_10m", "wind_speed_unit": "ms", "timezone": "GMT"}
    try:
        return json.loads(getter(ERA5_URL, params, timeout=170, retries=1))
    except RuntimeError:
        if (b - a).days < 20:
            raise
        mid = a + (b - a) / 2
        first, second = _era5_payload(gauge, a, mid, getter), _era5_payload(gauge, mid + timedelta(days=1), b, getter)
        return {"hourly": {k: first["hourly"][k] + second["hourly"][k] for k in first["hourly"]}}


# ----------------------------------------------------------------------------- modelling

def _align(index: np.ndarray, hours: np.ndarray, values: np.ndarray) -> np.ndarray:
    out = np.full(len(index), np.nan)
    pos = np.searchsorted(hours, index)
    pos = np.clip(pos, 0, len(hours) - 1)
    hit = hours[pos] == index
    out[hit] = values[pos[hit]]
    return out


def fit_tide(hours: np.ndarray, level: np.ndarray, lat: float):
    import utide

    t = hours / 24.0  # days since 1970 (utide accepts float days with epoch)
    return utide.solve(t, level, lat=lat, epoch="1970-01-01", method="ols", conf_int="none",
                       trend=False, nodal=True, verbose=False)


def predict_tide(coef, hours: np.ndarray) -> np.ndarray:
    import utide

    return utide.reconstruct(hours / 24.0, coef, epoch="1970-01-01", verbose=False).h


def trailing_mean(values: np.ndarray, window: int = BASE_DAYS * 24, min_count: int = 20 * 24) -> np.ndarray:
    """Mean of the previous ``window`` hourly values (inclusive), NaN where too few are valid."""
    ok = np.isfinite(values)
    csum = np.concatenate([[0.0], np.cumsum(np.where(ok, values, 0.0))])
    cnt = np.concatenate([[0], np.cumsum(ok)])
    idx = np.arange(len(values))
    lo = np.maximum(0, idx - window + 1)
    n = cnt[idx + 1] - cnt[lo]
    out = (csum[idx + 1] - csum[lo]) / np.maximum(n, 1)
    return np.where(n >= min_count, out, np.nan)


def wind_history(target_hours: np.ndarray, hours: np.ndarray, values: np.ndarray) -> np.ndarray:
    """Mean wind component at t, t−3, t−6 and t−9 hours."""
    samples = np.stack([_align(target_hours - lag, hours, values) for lag in range(0, 12, 3)])
    valid = np.isfinite(samples)
    counts = valid.sum(axis=0)
    return np.divide(np.where(valid, samples, 0).sum(axis=0), counts,
                     out=np.full(len(target_hours), np.nan), where=counts > 0)


def build_samples(hour: np.ndarray, resid: np.ndarray, mslp: np.ndarray, u: np.ndarray, v: np.ndarray,
                  origins: np.ndarray, leads: np.ndarray, p_base: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Rows (origin, lead) -> features, target, and the persistence/IB terms needed by baselines."""
    n = len(hour)
    o = np.repeat(origins, len(leads))
    lead = np.tile(leads, len(origins))
    t = o + lead
    ok = t < n
    o, lead, t = o[ok], lead[ok], t[ok]
    r0 = np.nanmean(np.stack([resid[np.clip(o - k, 0, n - 1)] for k in range(3)]), axis=0)
    doy = ((hour[t] // 24) % 365.25) / 365.25 * 2 * np.pi
    u_prev = wind_history(hour[t], hour, u)
    v_prev = wind_history(hour[t], hour, v)
    # Pressure is measured against its own trailing 30-day mean at the origin, like sea level.
    X = np.column_stack([lead, r0, mslp[t] - p_base[o], mslp[o] - p_base[o], mslp[t] - mslp[o], u[t], v[t],
                         u_prev, v_prev, np.sin(doy), np.cos(doy)])
    return X, resid[t], np.column_stack([r0, mslp[t], mslp[o], p_base[o]])


FEATURES = ["lead_h", "r0_m", "mslp_t_vs_30d", "mslp_0_vs_30d", "dmslp", "u_t", "v_t", "u_12h", "v_12h", "sin_doy", "cos_doy"]


def _model():
    from sklearn.ensemble import HistGradientBoostingRegressor

    return HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=31,
                                         min_samples_leaf=50, l2_regularization=1.0, random_state=20261208)


def trailing_median(hour: np.ndarray, values: np.ndarray, days: int = BASE_DAYS, min_days: int = 20) -> np.ndarray:
    """Median of the previous ``days`` completed daily medians, mapped back to each hour.

    Fast-delivery and IOC data carry datum steps after sensor changes (Base Prat: ~25 cm). Measuring
    every level against this trailing baseline removes the steps and matches what can be computed
    live from the last 30 days of IOC data. Hours with fewer than ``min_days`` valid days get NaN.
    """
    day = hour // 24
    d0 = int(day.min())
    ndays = int(day.max()) - d0 + 1
    daily = np.full(ndays, np.nan)
    ok = np.isfinite(values)
    order = np.argsort(day[ok], kind="stable")
    dk, vk = day[ok][order] - d0, values[ok][order]
    if len(dk):
        bounds = np.flatnonzero(np.diff(dk)) + 1
        for chunk_d, chunk_v in zip(np.split(dk, bounds), np.split(vk, bounds)):
            if len(chunk_v) >= 12:
                daily[int(chunk_d[0])] = np.median(chunk_v)
    base = np.full(ndays, np.nan)
    for i in range(ndays):
        win = daily[max(0, i - days):i]
        if np.isfinite(win).sum() >= min_days:
            base[i] = np.nanmedian(win)
    return base[(day - d0).astype(int)]


def despike(values: np.ndarray, window: int = 25, k: float = 6.0) -> np.ndarray:
    """Flag spikes using only the previous hourly values and their local robust scale."""
    out = values.copy()
    finite = np.isfinite(values)
    from numpy.lib.stride_tricks import sliding_window_view

    padded = np.pad(values, (window, 0), constant_values=np.nan)
    history = sliding_window_view(padded, window)[:-1]
    eligible = finite & (np.isfinite(history).sum(axis=1) >= window // 2 + 1)
    recent = history[eligible]
    med = np.nanmedian(recent, axis=1)
    mad = np.nanmedian(np.abs(recent - med[:, None]), axis=1)
    out[eligible] = np.where(np.abs(values[eligible] - med) > k * 1.4826 * np.maximum(mad, 1e-3),
                             np.nan, values[eligible])
    return out


def train_and_evaluate(gauge: Gauge, uhslc_text: str, era5: dict[str, np.ndarray]) -> dict[str, Any]:
    hours_all, level_all = parse_uhslc_csv(uhslc_text)
    t0 = (TRAIN_START.toordinal() - date(1970, 1, 1).toordinal()) * 24
    sel = hours_all >= t0
    hours, level = hours_all[sel], level_all[sel]
    test_h = (TEST_START.toordinal() - date(1970, 1, 1).toordinal()) * 24

    grid = np.arange(hours.min(), hours.max() + 1)
    obs = despike(_align(grid, hours, level))
    base = trailing_median(grid, obs)
    obs_rel = obs - base                       # level relative to the trailing 30-day median
    fit_mask = np.isfinite(obs_rel) & (grid < test_h)
    coef = fit_tide(grid[fit_mask], obs_rel[fit_mask], gauge.lat)
    tide = predict_tide(coef, grid)
    resid = obs_rel - tide
    mslp = _align(grid, era5["hour"], era5["mslp"])
    u = _align(grid, era5["hour"], era5["u"])
    v = _align(grid, era5["hour"], era5["v"])

    origins = np.arange(3, len(grid) - 1, ORIGIN_STEP_H)
    p_base = trailing_mean(mslp)
    X, y, aux = build_samples(grid, resid, mslp, u, v, origins, LEADS, p_base)
    origin_index = np.repeat(origins, len(LEADS))
    target_index = origin_index + np.tile(LEADS, len(origins))
    origin_hour = grid[origin_index[target_index < len(grid)]]
    valid = np.isfinite(X).all(axis=1) & np.isfinite(y)
    train = valid & (origin_hour < test_h - 72)
    test = valid & (origin_hour >= test_h)
    model = _model().fit(X[train], y[train])

    r0, p_t, p_0, p_b = aux[:, 0], aux[:, 1], aux[:, 2], aux[:, 3]
    preds = {
        "ml": model.predict(X[test]),
        "tide_only": np.zeros(int(test.sum())),
        "inverse_barometer": IB_M_PER_HPA * (p_t[test] - p_b[test]),
        "persistence": r0[test],
        "persistence_plus_barometer": r0[test] + IB_M_PER_HPA * (p_t[test] - p_0[test]),
    }
    truth = y[test]
    lead_test = X[test, 0]
    skill: dict[str, Any] = {}
    per_lead: dict[str, dict[str, float]] = {}
    quantiles: dict[str, dict[str, list[float]]] = {}
    for name, p in preds.items():
        err = p - truth
        skill[name] = {
            "mae_m": round(float(np.mean(np.abs(err))), 4),
            "rmse_m": round(float(np.sqrt(np.mean(err ** 2))), 4),
            "mae_by_lead_m": {str(int(L)): round(float(np.mean(np.abs(err[lead_test == L]))), 4)
                              for L in (1, 25, 49, 70) if np.any(lead_test == L)},
        }
        per_lead[name] = {str(int(L)): float(np.mean(np.abs(err[lead_test == L]))) for L in np.unique(lead_test)}
        quantiles[name] = {str(int(L)): [round(float(x), 4) for x in np.quantile(err[lead_test == L], [0.1, 0.9])]
                           for L in np.unique(lead_test)}
    best_baseline = min((k for k in preds if k != "ml"), key=lambda k: skill[k]["mae_m"])
    selected = {L: min(per_lead, key=lambda k: per_lead[k][L]) for L in per_lead["ml"]}
    # Refit on every available year for the operational model.
    final = _model().fit(X[valid], y[valid])
    return {
        "coef": coef, "final_model": final, "quantiles": quantiles, "per_lead": per_lead,
        "summary": {
            "uhslc_span": [iso(datetime.fromtimestamp(int(hours.min()) * 3600, timezone.utc)),
                           iso(datetime.fromtimestamp(int(hours.max()) * 3600, timezone.utc))],
            "tide_fit_years": f"{TRAIN_START.year}-{TEST_START.year - 1}",
            "test_from": TEST_START.isoformat(),
            "n_train": int(train.sum()), "n_test": int(test.sum()),
            "skill_test": skill,
            "best_baseline": best_baseline,
            "ml_skill_vs_best_baseline": round(1 - skill["ml"]["mae_m"] / skill[best_baseline]["mae_m"], 3),
            "selected_by_lead": {L: selected[L] for L in sorted(selected, key=int)},
            "tide_constituents": int(len(coef.name)),
            "residual_std_m": round(float(np.nanstd(resid)), 4),
            "valid_hours_share": round(float(np.isfinite(resid).mean()), 3),
        },
    }


def operational_forecast(gauge: Gauge, trained: dict[str, Any], ioc_payload: list[dict[str, Any]] | None,
                         forecast_payload: dict[str, Any], now: datetime) -> dict[str, Any]:
    """72 h forecast from now, relative to the gauge's training-period mean sea level."""
    met = parse_open_meteo_hourly(forecast_payload)
    now_h = int(now.timestamp() // 3600)
    future = np.arange(now_h + 1, now_h + 73)
    tide_future = predict_tide(trained["coef"], future)

    obs_hours, obs_level, sensor = (np.array([], dtype=np.int64), np.array([]), None)
    if ioc_payload:
        obs_hours, obs_level, sensor = parse_ioc(ioc_payload, gauge.ioc_sensors)
    r0 = None
    observed = []
    offset = None
    if len(obs_hours) >= 72:
        tide_obs = predict_tide(trained["coef"], obs_hours)
        offset = float(np.median(obs_level - tide_obs))   # IOC sensor datum -> trailing 30-day baseline
        resid_obs = obs_level - tide_obs - offset
        recent = obs_hours >= now_h - 6
        if recent.sum() >= 2:
            r0 = float(np.mean(resid_obs[recent][-3:]))
        last72 = obs_hours >= now_h - 72
        observed = [{"time": iso(datetime.fromtimestamp(int(h) * 3600, timezone.utc)), "level_m": round(float(z - offset), 3)}
                    for h, z in zip(obs_hours[last72], obs_level[last72])]

    mslp = _align(np.concatenate([[now_h], future]), met["hour"], met["mslp"])
    past = met["mslp"][(met["hour"] > now_h - BASE_DAYS * 24) & (met["hour"] <= now_h)]
    p_base_now = float(np.nanmean(past)) if np.isfinite(past).sum() >= 20 * 24 else np.nan
    u = _align(future, met["hour"], met["u"])
    v = _align(future, met["hour"], met["v"])
    u_prev = wind_history(future, met["hour"], met["u"])
    v_prev = wind_history(future, met["hour"], met["v"])
    rows = []
    needs_r0 = {"ml", "persistence", "persistence_plus_barometer"}
    used: set[str] = set()
    for i, h in enumerate(future):
        lead = i + 1
        key = str(int(min(LEADS, key=lambda L: abs(L - lead))))
        doy = ((h // 24) % 365.25) / 365.25 * 2 * np.pi
        have_met = bool(np.isfinite([mslp[0], mslp[i + 1], u[i], v[i], p_base_now]).all())
        options = [m for m in trained["per_lead"]
                   if (r0 is not None or m not in needs_r0) and (have_met or m in ("tide_only", "persistence"))]
        method = min(options, key=lambda m: trained["per_lead"][m][key])
        if method == "ml":
            x = np.array([[lead, r0, mslp[i + 1] - p_base_now, mslp[0] - p_base_now, mslp[i + 1] - mslp[0], u[i], v[i],
                           u_prev[i], v_prev[i], np.sin(doy), np.cos(doy)]])
            r = float(trained["final_model"].predict(x)[0])
        elif method == "persistence_plus_barometer":
            r = r0 + IB_M_PER_HPA * (mslp[i + 1] - mslp[0])
        elif method == "persistence":
            r = r0
        elif method == "inverse_barometer":
            r = IB_M_PER_HPA * (mslp[i + 1] - p_base_now)
        else:
            r = 0.0
        used.add(method)
        q = trained["quantiles"][method][key]
        level = float(tide_future[i] + r)
        rows.append({
            "time": iso(datetime.fromtimestamp(int(h) * 3600, timezone.utc)),
            "level_m": round(level, 3),
            "tide_m": round(float(tide_future[i]), 3),
            "residual_m": round(r, 3),
            "p10_m": round(level - q[1], 3),
            "p90_m": round(level - q[0], 3),
            "method": method,
        })
    method = "+".join(sorted(used)) if used else None
    peak = max(rows, key=lambda r: r["level_m"]) if rows else None
    return {
        "method": method,
        "ioc_sensor": sensor,
        "ioc_offset_m": round(offset, 4) if offset is not None else None,
        "residual_now_m": round(r0, 3) if r0 is not None else None,
        "observed_last_72h": observed,
        "forecast": rows,
        "peak_72h": peak,
    }


def fetch_ioc(gauge: Gauge, now: datetime, getter: Callable[..., bytes] = http_get) -> list[dict[str, Any]]:
    params = {"query": "data", "code": gauge.ioc_code, "format": "json",
              "timestart": (now - timedelta(days=29)).strftime("%Y-%m-%d"),
              "timestop": (now + timedelta(days=1)).strftime("%Y-%m-%d")}
    return json.loads(getter(IOC_URL, params, timeout=90))


def fetch_forecast(gauge: Gauge, getter: Callable[..., bytes] = http_get) -> dict[str, Any]:
    params = {"latitude": gauge.lat, "longitude": gauge.lon, "hourly": "pressure_msl,wind_speed_10m,wind_direction_10m",
              "wind_speed_unit": "ms", "timezone": "GMT", "past_days": 31, "forecast_days": 4}
    return json.loads(getter(FORECAST_URL, params, timeout=60))


def run(cache: Path | None, now: datetime) -> dict[str, Any]:
    results = []
    sources = []
    for gauge in GAUGES:
        entry: dict[str, Any] = {"key": gauge.key, "name": gauge.name, "lat": gauge.lat, "lon": gauge.lon,
                                 "uhslc_id": gauge.uhslc_id, "ioc_code": gauge.ioc_code}
        try:
            raw = cached_download(UHSLC_URL.format(id=gauge.uhslc_id), cache, f"uhslc/h{gauge.uhslc_id:03d}.csv",
                                  max_age_h=24 * 6, timeout=120)
            sources.append({"url": UHSLC_URL.format(id=gauge.uhslc_id), "sha256": sha256_bytes(raw)})
            text = raw.decode("ascii")
            last_h, _ = parse_uhslc_csv(text[-4000:].split("\n", 1)[1])
            end = datetime.fromtimestamp(int(last_h.max()) * 3600, timezone.utc).date()
            era5 = download_era5(gauge, TRAIN_START, end, cache)
            trained = train_and_evaluate(gauge, text, era5)
            entry["model"] = trained["summary"]
            q = trained["summary"]
            tide_mae = q["skill_test"]["tide_only"]["mae_m"]
            if q["valid_hours_share"] < MIN_VALID_SHARE or tide_mae > MAX_TIDE_MAE_M:
                entry["status"] = "data_quality"
                entry["reason"] = (f"Datos fast-delivery con huecos o saltos: {100 * q['valid_hours_share']:.0f} % de horas válidas, "
                                   f"error de la marea sola {100 * tide_mae:.0f} cm en prueba (límites {100 * MIN_VALID_SHARE:.0f} % y "
                                   f"{100 * MAX_TIDE_MAE_M:.0f} cm). No se publica pronóstico hasta tener datos con control de calidad.")
                results.append(entry)
                continue
            ioc = None
            try:
                ioc = fetch_ioc(gauge, now)
            except RuntimeError as exc:
                entry["ioc_error"] = str(exc)[:200]
            entry.update(operational_forecast(gauge, trained, ioc, fetch_forecast(gauge), now))
            entry["status"] = "ok"
        except Exception as exc:  # one gauge failing must not hide the others
            entry["status"] = "unavailable"
            entry["reason"] = f"{type(exc).__name__}: {str(exc)[:300]}"
        results.append(entry)
    return {
        "product": "olea_sea_level_forecast",
        "generated_utc": iso(now),
        "kind": "forecast",
        "datum": "metros respecto a la mediana de los últimos 30 días del mareógrafo (absorbe los saltos de datum de los datos sin control de calidad)",
        "sources": {
            "training_sea_level": "UHSLC fast-delivery hourly (University of Hawaii Sea Level Center)",
            "training_weather": "ERA5 via Open-Meteo archive API (pressure_msl, wind 10 m)",
            "live_sea_level": "IOC Sea Level Station Monitoring Facility (not quality controlled; spikes removed)",
            "forecast_weather": "Open-Meteo forecast API (best_match model blend)",
            "files": sources,
        },
        "method": {
            "tide": "UTide harmonic analysis (OLS, nodal corrections) on 2017-2023, spikes removed, levels relative to the trailing 30-day median",
            "residual_model": "scikit-learn HistGradientBoostingRegressor, leads 1-72 h",
            "features": FEATURES,
            "baselines": ["tide_only", "inverse_barometer", "persistence", "persistence_plus_barometer"],
            "evaluation": "origins from 2024-01-01 never seen in training; ERA5 used as perfect weather, so live errors are larger",
            "selection": "each lead hour uses the method with the lowest test MAE among those whose inputs are available",
            "interval": "80 % from test residual quantiles of the selected method at that lead",
            "fallback": "without a recent IOC observation only tide + inverse barometer (or tide only) can be used, and each row says which",
        },
        "gauges": results,
    }
