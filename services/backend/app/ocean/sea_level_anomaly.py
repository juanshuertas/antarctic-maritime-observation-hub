"""Sea-level anomaly candidates at Southern Ocean tide gauges with the telemanom LSTM detector.

The detector validated on NASA SMAP/MSL telemetry (``anomaly.py``, ``scripts/benchmark_telemanom.py``)
is applied to the non-tidal residual of the same five gauges used by the sea-level forecast:

  channel   r(t) = observed level - trailing 30-day median - UTide astronomical tide   (metres)
  drivers   ERA5 sea-level pressure (vs. its trailing 30-day mean) and 10 m wind u, v at the gauge
            -- they play the role of the spacecraft command channels: the LSTM learns how the
            residual normally answers to the weather, so a storm surge it can explain is not an error.

The LSTM is trained on ``TRAIN_FROM``..``TEST_FROM`` and predicts r one hour ahead from the previous
72 h. Smoothed prediction errors are thresholded with the paper's nonparametric method and pruning,
evaluated in daily batches against the trailing 30 days. Detected sequences are CANDIDATES for human
review: there are no expert labels for these gauges, so precision and recall here are unknown. They
can be sensor faults, datum steps, spikes or real events the weather drivers do not explain
(seiches, meteotsunamis, ice effects); the product reports what was measured, not the cause.

Data: UHSLC fast-delivery hourly sea level (not quality-controlled) and ERA5 via Open-Meteo.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

from . import anomaly, sea_level
from .common import cached_download, finite_or_none, iso, sha256_bytes

TRAIN_FROM = date(2021, 1, 1)
TRAIN_FROM_FALLBACK = sea_level.TRAIN_START  # gauges with long gaps (Base Prat) train on 2017-2022
MIN_TRAIN_H = 24 * 120
TEST_FROM = date(2023, 1, 1)
TIDE_FROM = sea_level.TRAIN_START            # tide fitted on 2017..TEST_FROM, like the forecast
CONFIG = replace(
    anomaly.TelemanomConfig(),
    l_s=72,             # 3 days of hourly values (paper: 250 one-minute values)
    epochs=20,          # paper 35; early stopping usually ends sooner
    patience=5,
    batch_size=24,      # one day per evaluation batch (paper: 70 one-minute values)
    window_size=30,     # 30 days of history per threshold
    error_buffer=6,     # hours pulled around an anomalous error (paper: 100 values)
)
COLUMNS = ["residual_m", "mslp_vs_30d_hpa", "wind_u_ms", "wind_v_ms"]


def _hours(d: date) -> int:
    return (d.toordinal() - date(1970, 1, 1).toordinal()) * 24


def _stamp(hour: int) -> str:
    return iso(datetime.fromtimestamp(int(hour) * 3600, timezone.utc))


def build_channel(uhslc_text: str, era5: dict[str, np.ndarray], lat: float) -> dict[str, np.ndarray]:
    """Hourly grid from TIDE_FROM with the residual channel and the weather drivers (NaN = missing)."""
    hours_all, level_all = sea_level.parse_uhslc_csv(uhslc_text)
    t0 = _hours(TIDE_FROM)
    sel = hours_all >= t0
    hours, level = hours_all[sel], level_all[sel]
    grid = np.arange(int(hours.min()), int(hours.max()) + 1)
    raw = sea_level._align(grid, hours, level)
    clean = sea_level.despike(raw)                         # only for the tide fit and the baseline
    base = sea_level.trailing_median(grid, clean)
    fit = np.isfinite(clean - base) & (grid < _hours(TEST_FROM))
    coef = sea_level.fit_tide(grid[fit], (clean - base)[fit], lat)
    tide = sea_level.predict_tide(coef, grid)
    resid = raw - base - tide                              # raw: spikes and steps stay visible
    mslp = sea_level._align(grid, era5["hour"], era5["mslp"])
    u = sea_level._align(grid, era5["hour"], era5["u"])
    v = sea_level._align(grid, era5["hour"], era5["v"])
    p_dev = mslp - sea_level.trailing_mean(mslp)
    return {"hour": grid, "data": np.column_stack([resid, p_dev, u, v]), "tide_constituents": int(len(coef.name))}


def windows_with_mask(data: np.ndarray, l_s: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Windows over a series with gaps: (X with NaN filled by 0, y, valid) where valid means the
    whole input window and the target are finite. Invalid windows are never trained or scored."""
    X, y = anomaly.make_windows(np.nan_to_num(data, nan=0.0), l_s)
    finite = np.isfinite(data).all(axis=1).astype(np.int64)
    csum = np.concatenate([[0], np.cumsum(finite)])
    idx = np.arange(len(y))
    window_ok = (csum[idx + l_s] - csum[idx]) == l_s
    valid = window_ok & np.isfinite(data[l_s:, 0])
    return X, y, valid


def detect_gauge(channel: dict[str, np.ndarray], cfg: anomaly.TelemanomConfig = CONFIG) -> dict[str, Any]:
    hour, data = channel["hour"], channel["data"]
    train_rows = (hour >= _hours(TRAIN_FROM_FALLBACK)) & (hour < _hours(TEST_FROM))
    mean = np.nanmean(data[train_rows], axis=0)
    std = np.nanstd(data[train_rows], axis=0)
    std[~np.isfinite(std) | (std == 0)] = 1.0
    z = (data - mean) / std

    X, y, valid = windows_with_mask(z, cfg.l_s)
    target_hour = hour[cfg.l_s:]
    train_from = TRAIN_FROM
    train = valid & (target_hour >= _hours(train_from)) & (target_hour < _hours(TEST_FROM))
    if train.sum() < MIN_TRAIN_H:
        train_from = TRAIN_FROM_FALLBACK
        train = valid & (target_hour >= _hours(train_from)) & (target_hour < _hours(TEST_FROM))
    test = valid & (target_hour >= _hours(TEST_FROM))
    if train.sum() < MIN_TRAIN_H or test.sum() < 24 * 60:
        raise ValueError(f"not enough complete windows (train {int(train.sum())} h, test {int(test.sum())} h)")

    import torch

    model, log = _train_on_windows(X[train], y[train], cfg)
    with torch.no_grad():
        y_hat_z = anomaly._predict_batches(model, torch.from_numpy(X[test])).numpy().astype(float)
    y_true = data[cfg.l_s:, 0][test]
    y_hat = y_hat_z * std[0] + mean[0]
    test_hours = target_hour[test]
    prev = data[cfg.l_s - 1:-1, 0][test]                  # r(t-1): persistence baseline
    ok_prev = np.isfinite(prev)
    # Thresholds are set on standardized values, as in telemanom (whose telemetry is scaled to
    # [-1, 1]); its guards against negligible errors assume that scale. Events are reported in metres.
    y_true_z = z[cfg.l_s:, 0][test]
    result = anomaly.detect(y_true_z, y_hat_z, cfg)
    e_s = result["smoothed_errors"] * std[0]

    events = []
    for (a, b), score in zip(result["sequences"], result["scores"]):
        err = np.abs(y_true[a:b + 1] - y_hat[a:b + 1])
        k = a + int(np.argmax(err))
        row = int(np.searchsorted(hour, test_hours[k]))
        events.append({
            "start": _stamp(test_hours[a]),
            "end": _stamp(test_hours[b]),
            "hours_flagged": int(b - a + 1),
            "span_h": int(test_hours[b] - test_hours[a] + 1),
            "peak_time": _stamp(test_hours[k]),
            "peak_error_m": round(float(err.max()), 3),
            "residual_at_peak_m": round(float(y_true[k]), 3),
            "expected_at_peak_m": round(float(y_hat[k]), 3),
            "direction": "above_expected" if y_true[k] > y_hat[k] else "below_expected",
            "mslp_vs_30d_hpa_at_peak": finite_or_none(data[row, 1], 1),
            "score": score,
        })
    mae = float(np.mean(np.abs(y_true - y_hat)))
    mae_persist = float(np.mean(np.abs(y_true[ok_prev] - prev[ok_prev])))
    return {
        "events": events,
        "evaluation": {
            "test_from": TEST_FROM.isoformat(),
            "test_hours_scored": int(test.sum()),
            "train_hours": int(train.sum()),
            "train_from": train_from.isoformat(),
            "lstm_one_step_mae_m": round(mae, 4),
            "persistence_one_step_mae_m": round(mae_persist, 4),
            "lstm_skill_vs_persistence": round(1 - mae / mae_persist, 3) if mae_persist else None,
            "epochs_run": log["epochs_run"],
            "best_val_mse_standardized": round(float(log["best_val_mse"]), 5),
            "global_threshold_z": result["global_z"],
            "smoothed_error_median_m": round(float(np.median(e_s)), 4),
        },
        "data_end": _stamp(int(hour.max())),
    }


def _train_on_windows(X: np.ndarray, y: np.ndarray, cfg: anomaly.TelemanomConfig):
    """``anomaly.train_lstm`` on pre-built (masked) windows; same model, loss and early stopping."""
    import torch

    torch.manual_seed(cfg.seed)
    n_val = max(1, int(round(len(X) * cfg.validation_split)))
    Xt, yt = torch.from_numpy(X[:-n_val]), torch.from_numpy(y[:-n_val].astype(np.float32))
    Xv, yv = torch.from_numpy(X[-n_val:]), torch.from_numpy(y[-n_val:].astype(np.float32))
    model = anomaly._build_model(X.shape[2], cfg)
    opt = torch.optim.Adam(model.parameters(), lr=cfg.learning_rate)
    loss_fn = torch.nn.MSELoss()
    gen = torch.Generator().manual_seed(cfg.seed)
    best_val, best_state, wait, epochs = np.inf, None, 0, 0
    for _ in range(cfg.epochs):
        epochs += 1
        model.train()
        perm = torch.randperm(len(Xt), generator=gen)
        for k in range(0, len(Xt), cfg.lstm_batch_size):
            b = perm[k:k + cfg.lstm_batch_size]
            opt.zero_grad()
            loss_fn(model(Xt[b]), yt[b]).backward()
            opt.step()
        model.eval()
        with torch.no_grad():
            val = float(loss_fn(anomaly._predict_batches(model, Xv), yv))
        if val < best_val - cfg.min_delta:
            best_val, wait = val, 0
            best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
        else:
            wait += 1
            if wait >= cfg.patience:
                break
    if best_state is not None:
        model.load_state_dict(best_state)
    model.eval()
    return model, {"epochs_run": epochs, "best_val_mse": best_val}


def _summary(events: list[dict[str, Any]], data_end: str) -> dict[str, Any]:
    end = datetime.fromisoformat(data_end.replace("Z", "+00:00"))
    recent = lambda days: sum(1 for e in events
                              if datetime.fromisoformat(e["peak_time"].replace("Z", "+00:00")) >= end - timedelta(days=days))
    by_year: dict[str, int] = {}
    for e in events:
        by_year[e["peak_time"][:4]] = by_year.get(e["peak_time"][:4], 0) + 1
    latest = max(events, key=lambda e: e["peak_time"]) if events else None
    largest = max(events, key=lambda e: e["peak_error_m"]) if events else None
    return {"n_events": len(events), "n_last_90d": recent(90), "n_last_365d": recent(365), "by_year": by_year,
            "latest": latest, "largest": largest}


def run(cache: Path | None, now: datetime) -> tuple[dict[str, Any], dict[str, Any]]:
    """Returns (full JSON product, GeoJSON summary for the map)."""
    gauges, features, sources = [], [], []
    for g in sea_level.GAUGES:
        entry: dict[str, Any] = {"key": g.key, "name": g.name, "lat": g.lat, "lon": g.lon, "uhslc_id": g.uhslc_id}
        try:
            url = sea_level.UHSLC_URL.format(id=g.uhslc_id)
            raw = cached_download(url, cache, f"uhslc/h{g.uhslc_id:03d}.csv", max_age_h=24 * 6, timeout=120)
            sources.append({"url": url, "sha256": sha256_bytes(raw)})
            text = raw.decode("ascii")
            last_h, _ = sea_level.parse_uhslc_csv(text[-4000:].split("\n", 1)[1])
            end = datetime.fromtimestamp(int(last_h.max()) * 3600, timezone.utc).date()
            era5 = sea_level.download_era5(g, TIDE_FROM, end, cache)
            channel = build_channel(text, era5, g.lat)
            found = detect_gauge(channel)
            entry.update({"status": "ok", "tide_constituents": channel["tide_constituents"], **found,
                          "summary": _summary(found["events"], found["data_end"])})
        except Exception as exc:  # one gauge failing must not hide the others
            entry.update({"status": "unavailable", "reason": f"{type(exc).__name__}: {str(exc)[:300]}"})
        gauges.append(entry)
        s = entry.get("summary") or {}
        latest, largest, ev = s.get("latest") or {}, s.get("largest") or {}, entry.get("evaluation") or {}
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [g.lon, g.lat]},
            "properties": {
                "key": g.key, "name": g.name, "status": entry["status"],
                "reason": entry.get("reason"),
                "n_events": s.get("n_events"), "n_last_90d": s.get("n_last_90d"), "n_last_365d": s.get("n_last_365d"),
                "latest_peak_time": latest.get("peak_time"), "latest_peak_error_m": latest.get("peak_error_m"),
                "latest_direction": latest.get("direction"),
                "largest_peak_time": largest.get("peak_time"), "largest_peak_error_m": largest.get("peak_error_m"),
                "lstm_one_step_mae_m": ev.get("lstm_one_step_mae_m"),
                "persistence_one_step_mae_m": ev.get("persistence_one_step_mae_m"),
                "lstm_skill_vs_persistence": ev.get("lstm_skill_vs_persistence"),
                "test_hours_scored": ev.get("test_hours_scored"),
                "train_from": ev.get("train_from"),
                "data_end": entry.get("data_end"),
            },
        })
    method = {
        "detector": "LSTM one-step-ahead prediction + nonparametric dynamic thresholds with pruning (telemanom)",
        "reference": anomaly.REFERENCE,
        "channel": "residual = UHSLC hourly level - trailing 30-day median - UTide tide (fit 2017-2022)",
        "drivers": ["ERA5 mslp vs trailing 30-day mean", "ERA5 10 m wind u", "ERA5 10 m wind v"],
        "train_period": f"{TRAIN_FROM.isoformat()} .. {(TEST_FROM - timedelta(days=1)).isoformat()} "
                        f"(from {TRAIN_FROM_FALLBACK.isoformat()} when fewer than {MIN_TRAIN_H} complete hours)",
        "scored_period": f"{TEST_FROM.isoformat()} .. end of the UHSLC fast-delivery record",
        "config": CONFIG.as_dict(),
        "validation": "detector validated on expert-labeled NASA SMAP/MSL telemetry (research/telemanom_benchmark); "
                      "no expert labels exist for these gauges, so events are candidates for review",
    }
    product = {
        "product": "olea_sea_level_anomalies",
        "generated_utc": iso(now),
        "kind": "anomaly_candidates",
        "units": "metres of non-tidal residual",
        "sources": {"sea_level": "UHSLC fast-delivery hourly (not quality controlled)",
                    "weather": "ERA5 via Open-Meteo archive API", "files": sources},
        "method": method,
        "gauges": gauges,
    }
    geojson = {
        "type": "FeatureCollection",
        "metadata": {"product": "olea_sea_level_anomalies", "generated_utc": iso(now),
                     "detail": "sea_level_anomalies.json", "kind": "anomaly_candidates"},
        "features": features,
    }
    return product, geojson
