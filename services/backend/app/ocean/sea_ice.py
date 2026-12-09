"""Sea-ice extent forecasts by Southern Ocean sector, learned from the NSIDC Sea Ice Index.

Source: NSIDC Sea Ice Index G02135 v4, ``S_Sea_Ice_Index_Regional_Daily_Data`` (5-day trailing
mean extent by sector, 1978-present; credit "Sea Ice Index, National Snow and Ice Data Center").
The circumpolar total used here is the sum of the five sectors, so all six series share the
same 5-day smoothing.

Method, per sector and lead time h (days):
  * anomaly a(t) = extent(t) - climatology(day of year), climatology from TRAINING years only
    during evaluation (no leakage), from all complete years for the operational forecast;
  * gradient boosting learns the correction to damped anomaly persistence from recent
    anomalies, their tendency, the 365-day mean anomaly (regime) and the season (learning a
    correction, not the level, because post-2016 record lows lie outside the training range);
  * baselines: persistence, damped anomaly persistence (monthly regression), climatology;
  * evaluation on years the model never saw (2017 onward); the published value uses whichever
    method had the lowest MAE there, and its 80 % interval comes from residual quantiles
    calibrated on 2017-2020 and checked on 2021 onward.
"""
from __future__ import annotations

import io
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

import numpy as np

SOURCE_URL = "https://noaadata.apps.nsidc.org/NOAA/G02135/seaice_analysis/S_Sea_Ice_Index_Regional_Daily_Data_G02135_v4.0.xlsx"
DATASET_PAGE = "https://nsidc.org/data/g02135"
SECTORS = {
    "Weddell": "Mar de Weddell",
    "Bell-Amundsen": "Mares de Bellingshausen y Amundsen",
    "Ross": "Mar de Ross",
    "Pacific": "Sector Pacífico Occidental",
    "Indian": "Sector Índico",
}
TOTAL = "Total"
HORIZONS = (1, 7, 14, 30)
START = date(1989, 1, 1)          # daily (not every-other-day) passive microwave record
TRAIN_END_YEAR = 2016
CALIB_END_YEAR = 2020
NORMAL = (1991, 2020)             # WMO normal used only for the reported anomaly
MONTHS = {m: i for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July", "August",
     "September", "October", "November", "December"], start=1)}


def parse_regional_xlsx(data: bytes) -> dict[str, dict[date, float]]:
    """Return {sector: {date: extent in 10^6 km^2}} from the NSIDC regional daily workbook."""
    import openpyxl

    book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    out: dict[str, dict[date, float]] = {}
    for sector in SECTORS:
        rows = list(book[f"{sector}-Extent-km^2"].iter_rows(values_only=True))
        years = [int(y) if isinstance(y, (int, float)) else None for y in rows[0][2:]]
        series: dict[date, float] = {}
        month = None
        for row in rows[1:]:
            if isinstance(row[0], str) and row[0].strip() in MONTHS:
                month = MONTHS[row[0].strip()]
            day = row[1]
            if month is None or not isinstance(day, (int, float)):
                continue
            for year, value in zip(years, row[2:]):
                if year is None or not isinstance(value, (int, float)):
                    continue
                try:
                    d = date(year, month, int(day))
                except ValueError:  # 29 Feb in non-leap years
                    continue
                series[d] = float(value) / 1e6
        if not series:
            raise ValueError(f"No extent values parsed for {sector}")
        out[sector] = series
    common = set.intersection(*(set(s) for s in out.values()))
    out[TOTAL] = {d: sum(out[s][d] for s in SECTORS) for d in common}
    return out


def daily_array(series: dict[date, float], start: date = START) -> tuple[list[date], np.ndarray]:
    """Dense daily array from ``start`` to the last value; gaps of <=3 days linearly filled."""
    end = max(series)
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    x = np.array([series.get(d, np.nan) for d in days], dtype=float)
    idx = np.arange(len(x))
    ok = np.isfinite(x)
    filled = np.interp(idx, idx[ok], x[ok])
    gap = np.zeros(len(x), dtype=int)  # length of the NaN run each index belongs to
    run = 0
    for i in range(len(x)):
        run = run + 1 if not ok[i] else 0
        gap[i] = run
    for i in range(len(x) - 2, -1, -1):
        if not ok[i] and not ok[i + 1]:
            gap[i] = gap[i + 1]
    x = np.where(ok | (gap <= 3), filled, np.nan)
    return days, x


def day_of_year(d: date) -> int:
    """0..364 on a non-leap calendar (29 Feb shares 28 Feb)."""
    return (date(2001, d.month, min(d.day, 28) if d.month == 2 else d.day) - date(2001, 1, 1)).days


def climatology(x: np.ndarray, doy: np.ndarray, use: np.ndarray, smooth: int = 15) -> np.ndarray:
    clim = np.full(365, np.nan)
    for k in range(365):
        vals = x[(doy == k) & use & np.isfinite(x)]
        if len(vals):
            clim[k] = vals.mean()
    if np.isnan(clim).any():
        good = np.isfinite(clim)
        clim = np.interp(np.arange(365), np.arange(365)[good], clim[good], period=365)
    kernel = np.ones(2 * smooth + 1) / (2 * smooth + 1)
    padded = np.concatenate([clim[-smooth:], clim, clim[:smooth]])
    return np.convolve(padded, kernel, mode="valid")


def _features(a: np.ndarray, doy: np.ndarray, clim: np.ndarray, h: int) -> np.ndarray:
    n = len(a)

    def lag(k: int) -> np.ndarray:
        out = np.full(n, np.nan)
        out[k:] = a[:-k] if k else a
        return out

    def rolling_mean(k: int) -> np.ndarray:
        out = np.full(n, np.nan)
        csum = np.cumsum(np.where(np.isfinite(a), a, 0.0))
        cnt = np.cumsum(np.isfinite(a))
        out[k - 1:] = (csum[k - 1:] - np.concatenate([[0], csum[:-k]])) / np.maximum(
            1, cnt[k - 1:] - np.concatenate([[0], cnt[:-k]]))
        return out

    angle = 2 * np.pi * doy / 365.0
    clim_change = clim[(doy + h) % 365] - clim[doy]
    return np.column_stack([
        a, lag(1), lag(3), lag(7), lag(14), a - lag(7), rolling_mean(30), rolling_mean(365),
        np.sin(angle), np.cos(angle), clim_change,
    ])


@dataclass
class SectorResult:
    sector: str
    payload: dict[str, Any]


def _model():
    from sklearn.ensemble import HistGradientBoostingRegressor

    return HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_leaf_nodes=15,
                                         min_samples_leaf=40, l2_regularization=1.0, random_state=20261208)


def _damping(a: np.ndarray, target: np.ndarray, months: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Monthly least-squares factor r so that a(t+h) ~ r * a(t) (index 1..12)."""
    damp = np.zeros(13)
    for m in range(1, 13):
        sel = mask & (months == m)
        denom = float(np.dot(a[sel], a[sel]))
        damp[m] = float(np.dot(a[sel], target[sel]) / denom) if denom > 0 else 0.0
    return damp


def _mae(err: np.ndarray) -> float | None:
    err = err[np.isfinite(err)]
    return float(np.mean(np.abs(err))) if len(err) else None


def forecast_sector(sector: str, series: dict[date, float]) -> SectorResult:
    days, x = daily_array(series)
    years = np.array([d.year for d in days])
    months = np.array([d.month for d in days])
    doy = np.array([day_of_year(d) for d in days])
    last = len(x) - 1
    while not np.isfinite(x[last]):
        last -= 1
    last_complete_year = days[last].year - 1

    train_years = years <= TRAIN_END_YEAR
    clim_train = climatology(x, doy, train_years)
    clim_all = climatology(x, doy, years <= last_complete_year)
    clim_normal = climatology(x, doy, (years >= NORMAL[0]) & (years <= NORMAL[1]))

    skill: dict[str, Any] = {}
    forecasts = []
    for h in HORIZONS:
        # ---- evaluation (climatology and model from training years only) -------------
        a = x - clim_train[doy]
        feats = _features(a, doy, clim_train, h)
        target = np.full(len(a), np.nan)
        target[:-h] = a[h:]
        valid = np.isfinite(feats).all(axis=1) & np.isfinite(target)
        tr = valid & train_years & (np.arange(len(a)) + h < len(a))
        tr &= np.concatenate([years[h:] <= TRAIN_END_YEAR, np.zeros(h, bool)])  # target also in train years
        te = valid & (years > TRAIN_END_YEAR)
        damp = _damping(a, target, months, tr)
        # The record-low years after 2016 lie outside the training range and trees cannot
        # extrapolate a level, so the model learns the CORRECTION to damped persistence.
        model = _model().fit(feats[tr], target[tr] - damp[months[tr]] * a[tr])
        truth = target[te]
        preds = {
            "ml": damp[months[te]] * a[te] + model.predict(feats[te]),
            "damped_persistence": damp[months[te]] * a[te],
            "persistence": a[te] + clim_train[doy[te]] - clim_train[(doy[te] + h) % 365],
            "climatology": np.zeros(int(te.sum())),
        }
        maes = {k: _mae(v - truth) for k, v in preds.items()}
        best = min((k for k in maes if maes[k] is not None), key=lambda k: maes[k])
        test_years = years[te] + 0  # origin years
        resid = preds[best] - truth
        calib = test_years <= CALIB_END_YEAR
        check = ~calib
        lo_q, hi_q = (np.quantile(resid[calib], [0.1, 0.9]) if calib.any() else (np.nan, np.nan))
        coverage = float(np.mean((resid[check] >= lo_q) & (resid[check] <= hi_q))) if check.any() else None
        skill[str(h)] = {
            "mae_mkm2": {k: (round(v, 4) if v is not None else None) for k, v in maes.items()},
            "selected": best,
            "ml_skill_vs_best_baseline": (
                round(1 - maes["ml"] / min(v for k, v in maes.items() if k != "ml" and v is not None), 3)),
            "n_test": int(te.sum()),
            "coverage_80_2021_on": (round(coverage, 3) if coverage is not None else None),
        }

        # ---- operational forecast (refit on everything available) -------------------
        a_all = x - clim_all[doy]
        feats_all = _features(a_all, doy, clim_all, h)
        target_all = np.full(len(a_all), np.nan)
        target_all[:-h] = a_all[h:]
        ok = np.isfinite(feats_all).all(axis=1) & np.isfinite(target_all)
        valid_date = days[last] + timedelta(days=h)
        clim_valid = clim_all[day_of_year(valid_date)]
        damp_all = _damping(a_all, target_all, months, ok)
        if best == "ml":
            final = _model().fit(feats_all[ok], target_all[ok] - damp_all[months[ok]] * a_all[ok])
            anomaly = float(damp_all[months[last]] * a_all[last] + final.predict(feats_all[last:last + 1])[0])
        elif best == "damped_persistence":
            anomaly = float(damp_all[months[last]] * a_all[last])
        elif best == "persistence":
            anomaly = float(x[last] - clim_valid)
        else:
            anomaly = 0.0
        value = clim_valid + anomaly
        forecasts.append({
            "horizon_days": h,
            "valid_date": valid_date.isoformat(),
            "extent_mkm2": round(value, 3),
            "p10_mkm2": round(value - hi_q, 3) if np.isfinite(hi_q) else None,
            "p90_mkm2": round(value - lo_q, 3) if np.isfinite(lo_q) else None,
            "anomaly_vs_1991_2020_mkm2": round(value - clim_normal[day_of_year(valid_date)], 3),
            "method": best,
        })

    payload = {
        "sector": sector,
        "label_es": SECTORS.get(sector, "Océano Austral (suma de los 5 sectores)"),
        "latest_date": days[last].isoformat(),
        "latest_extent_mkm2": round(float(x[last]), 3),
        "latest_anomaly_vs_1991_2020_mkm2": round(float(x[last] - clim_normal[doy[last]]), 3),
        "forecasts": forecasts,
        "skill": skill,
    }
    return SectorResult(sector, payload)


def run(data: bytes, source_sha256: str, generated_utc: str) -> dict[str, Any]:
    series = parse_regional_xlsx(data)
    sectors = [forecast_sector(name, values).payload for name, values in series.items()]
    return {
        "product": "olea_sea_ice_extent_forecast",
        "generated_utc": generated_utc,
        "kind": "forecast",
        "source": {
            "name": "NSIDC Sea Ice Index G02135 v4 — regional daily extent (5-day trailing mean)",
            "url": SOURCE_URL, "page": DATASET_PAGE, "sha256": source_sha256,
            "credit": "Sea Ice Index, National Snow and Ice Data Center",
        },
        "method": {
            "model": "damped anomaly persistence + scikit-learn HistGradientBoostingRegressor learning its correction, one per sector and lead time",
            "baselines": ["persistence", "damped_persistence", "climatology"],
            "training_years": f"{START.year}-{TRAIN_END_YEAR}",
            "test_years": f"{TRAIN_END_YEAR + 1}-present (never seen in training)",
            "interval": "80 % from residual quantiles calibrated 2017-2020; coverage reported for 2021 onward",
            "selection": "published value uses the method with the lowest test MAE for that sector and lead time",
            "note": "Total = sum of the five NSIDC sectors. Extent is area with >=15 % concentration.",
        },
        "horizons_days": list(HORIZONS),
        "sectors": sectors,
    }
