"""Sediment-thickness prediction from gravity, magnetics and bathymetry.

Research question (from Khalifa University, Prof. Fateh Bouchaala):
    can magnetic anomalies (ADMAP-2), gravity (AntGG2021), bathymetry and GIS
    layers predict Antarctic marine sediment thickness in metres, validated
    against independent seismic observations?

This module answers it in a way that can survive review, which means it is
built to be able to say NO.  Four things make that possible:

1. SPATIAL BLOCK CROSS-VALIDATION WITH A BUFFER.
   Sediment thickness is strongly spatially autocorrelated.  Random k-fold
   on grid cells puts a cell's immediate neighbours in the training set, so
   the model scores brilliantly by interpolating its own training data and
   the result means nothing.  Here the region is cut into square blocks,
   whole blocks go to folds, and training cells within ``buffer_km`` of the
   held-out block are DROPPED.  This is the single most important line of
   defence and it will lower the reported scores.  That is the point.

2. A NEAREST-NEIGHBOUR BASELINE, not just a mean baseline.
   The honest question is not "is the model better than nothing" but "does
   geophysics add anything over knowing the value at the nearest place where
   somebody already shot a seismic line".  ``baseline_spatial_knn`` uses
   coordinates ONLY.  If the geophysical model cannot beat it, the verdict
   says so in plain words.

3. NO CIRCULAR FEATURES.
   Features are loaded through ``geophysics_catalog.assert_usable_as_feature``,
   which refuses GlobSed because GlobSed v3 compiles the very Lindeque grids
   used here as labels.

4. NO UNIT GUESSING.
   The Lindeque PANGAEA record does not state grid units.  ``label_units``
   is a required argument.  Passing the wrong one changes every reported
   metre by 1000x, so the module will not choose for you; it reports the
   observed range and refuses an implausible declaration.

sklearn is optional.  Without it the module still runs a closed-form ridge
in numpy, so the pipeline works on a bare field laptop.
"""
from __future__ import annotations

import json
import logging
import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .netcdf_grid import Grid, read_grid, block_stats_at
from .polar_stereographic import xy_to_lonlat
from .geophysics_catalog import (SOURCES_BY_KEY, assert_usable_as_feature,
                                 CATALOGUE_VERIFIED_ON, CircularityError,
                                 resolve_file, EXTRA_SEARCH_DIRS)

logger = logging.getLogger(__name__)

try:
    from sklearn.ensemble import (RandomForestRegressor,  # type: ignore
                                  HistGradientBoostingRegressor)
    HAVE_SKLEARN = True
except Exception:
    HAVE_SKLEARN = False

# Optional heavier boosters. HistGradientBoostingRegressor ships WITH
# scikit-learn and is already a LightGBM-class histogram booster, so the
# pipeline needs no extra install to get gradient boosting. LightGBM and
# XGBoost are used only if the user has them; neither is required, and the
# code never pretends one is present.
try:
    import lightgbm as _lgb  # type: ignore
    HAVE_LIGHTGBM = True
except Exception:
    _lgb = None
    HAVE_LIGHTGBM = False
try:
    import xgboost as _xgb  # type: ignore
    HAVE_XGBOOST = True
except Exception:
    _xgb = None
    HAVE_XGBOOST = False

try:
    from scipy.spatial import cKDTree  # type: ignore
    HAVE_KDTREE = True
except Exception:
    cKDTree = None  # type: ignore
    HAVE_KDTREE = False

DATA_ROOT_DEFAULT = Path("data/geophysics")

# Plausibility envelope for Antarctic margin total sediment thickness, in
# metres. Deep margin depocentres reach several km; >20 km would be a unit
# error, not a discovery.
PLAUSIBLE_THICKNESS_M = (0.0, 20000.0)

# A one-sided range check is not enough to catch a 1000x unit error. If the
# label grid is declared in metres but really holds kilometres, every value
# lands inside 0-20000 m and the check passes silently while the whole study
# is wrong by three orders of magnitude. So the GRID MAXIMUM is checked too:
# any region with enough seismic coverage to be worth modelling has somewhere
# thicker than 200 m. Both bounds together pin the units.
PLAUSIBLE_MAX_THICKNESS_M = (200.0, 20000.0)


# --------------------------------------------------------------- data classes
@dataclass
class Dataset:
    X: np.ndarray                 # (n, p)
    y: np.ndarray                 # (n,) metres
    xs: np.ndarray                # (n,) projected easting
    ys: np.ndarray                # (n,) projected northing
    feature_names: List[str]
    label_name: str
    label_units_declared: str
    notes: List[str] = field(default_factory=list)
    grid_summaries: Dict[str, Any] = field(default_factory=dict)

    def __len__(self) -> int:
        return int(self.y.size)


@dataclass
class FoldResult:
    fold: int
    n_train: int
    n_test: int
    n_dropped_to_buffer: int
    metrics: Dict[str, Dict[str, float]]


# ------------------------------------------------------------------- metrics
def _metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    m = np.isfinite(y_true) & np.isfinite(y_pred)
    yt, yp = y_true[m], y_pred[m]
    if yt.size == 0:
        return {"n": 0, "mae": float("nan"), "rmse": float("nan"),
                "r2": float("nan"), "bias": float("nan")}
    err = yp - yt
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((yt - yt.mean()) ** 2))
    return {
        "n": int(yt.size),
        "mae": float(np.mean(np.abs(err))),
        "rmse": float(math.sqrt(ss_res / yt.size)),
        # R2 is reported but is NOT the decision metric: on a held-out
        # spatial block with little internal variance it can go sharply
        # negative while the predictions are still useful. Skill score
        # against the baselines is the decision metric.
        "r2": float(1.0 - ss_res / ss_tot) if ss_tot > 0 else float("nan"),
        "bias": float(np.mean(err)),
    }


# -------------------------------------------------------------------- models
def _ridge_fit(X: np.ndarray, y: np.ndarray, alpha: float) -> np.ndarray:
    """Closed-form ridge on standardised X with an intercept column."""
    n, p = X.shape
    Xb = np.hstack([np.ones((n, 1)), X])
    A = Xb.T @ Xb
    reg = alpha * np.eye(p + 1)
    reg[0, 0] = 0.0                      # never penalise the intercept
    return np.linalg.solve(A + reg, Xb.T @ y)


def _ridge_predict(coef: np.ndarray, X: np.ndarray) -> np.ndarray:
    return np.hstack([np.ones((X.shape[0], 1)), X]) @ coef


def _knn_predict(train_xy: np.ndarray, train_y: np.ndarray,
                 test_xy: np.ndarray, k: int = 5) -> np.ndarray:
    """Inverse-distance k-NN on coordinates only. The baseline to beat.

    Uses a KD-tree. The brute-force version materialised an
    n_test x n_train distance matrix, which on the full ~20k-cell label grid
    is 3.1 GB unchunked and dominated the runtime even chunked. The tree
    makes running on EVERY cell practical, which matters: subsampling to
    make the baseline affordable would have weakened precisely the baseline
    the model has to beat.
    """
    k = max(1, min(k, train_xy.shape[0]))
    if HAVE_KDTREE:
        tree = cKDTree(train_xy)
        dd, idx = tree.query(test_xy, k=k, workers=-1)
        if k == 1:
            dd = dd[:, None]
            idx = idx[:, None]
        w = 1.0 / np.maximum(dd, 1.0)
        return (w * train_y[idx]).sum(1) / w.sum(1)
    # scipy-free fallback, chunked to bound memory
    out = np.empty(test_xy.shape[0], dtype=float)
    step = max(1, int(4e6 // max(1, train_xy.shape[0])))
    for s0 in range(0, test_xy.shape[0], step):
        q = test_xy[s0:s0 + step]
        d = np.sqrt(((q[:, None, :] - train_xy[None, :, :]) ** 2).sum(-1))
        idx = np.argpartition(d, k - 1, axis=1)[:, :k]
        dd = np.take_along_axis(d, idx, axis=1)
        w = 1.0 / np.maximum(dd, 1.0)
        out[s0:s0 + step] = (w * train_y[idx]).sum(1) / w.sum(1)
    return out


# ------------------------------------------------------------- feature build
class FeatureBuildError(RuntimeError):
    pass


def _resolve(data_root: Path, key: str, filename: str) -> Path:
    """Locate a catalogue file, honouring the real on-disk layout.

    Falls back to the canonical path so the caller still gets a sensible
    "missing file" message naming where it SHOULD be.
    """
    found = resolve_file(data_root, key, filename)
    return found if found is not None else (data_root / key / filename)


def build_dataset(data_root: Path | str = DATA_ROOT_DEFAULT,
                  label_key: str = "lindeque2016_sedthick",
                  label_file: str = "sedthick_total_v2_5km_epsg3031.nc",
                  label_units: Optional[str] = None,
                  include_magnetic_2s_infill: bool = True,
                  max_points: Optional[int] = None,
                  seed: int = 20261031,
                  nasa_predictors: Tuple[str, ...] = ()) -> Dataset:
    """Sample every predictor at the label grid's own cells.

    The label grid defines the sampling geometry, so the study region is
    determined by where independent seismic constraint actually exists.
    The region was not chosen first and the data fitted to it afterwards.
    """
    root = Path(data_root)
    notes: List[str] = []
    summaries: Dict[str, Any] = {}

    if label_units not in ("m", "km"):
        raise FeatureBuildError(
            "label_units must be explicitly 'm' or 'km'. The PANGAEA record "
            "for Lindeque et al. (2016) does not state grid units, and "
            "guessing changes every predicted metre by a factor of 1000. "
            "Inspect the grid first with inspect_label_units()."
        )

    lpath = _resolve(root, label_key, label_file)
    ygrid = read_grid(lpath, name="sediment_thickness")
    summaries["label"] = ygrid.summary()

    mask = np.isfinite(ygrid.values)
    if not mask.any():
        raise FeatureBuildError(f"label grid {lpath} has no finite cells")

    iy, ix = np.nonzero(mask)
    xs = ygrid.x[ix].astype(float)
    ys = ygrid.y[iy].astype(float)
    yv = ygrid.values[iy, ix].astype(float)

    scale = 1000.0 if label_units == "km" else 1.0
    y_m = yv * scale
    notes.append(f"label declared in '{label_units}', multiplied by {scale} "
                 f"to reach metres")

    lo, hi = PLAUSIBLE_THICKNESS_M
    frac_bad = float(np.mean((y_m < lo) | (y_m > hi)))
    if frac_bad > 0.02:
        raise FeatureBuildError(
            f"{frac_bad:.1%} of labels fall outside the plausible range "
            f"{lo}-{hi} m after applying label_units='{label_units}'. "
            f"Observed raw range was {float(np.nanmin(yv)):.3f} to "
            f"{float(np.nanmax(yv)):.3f}. The declared units are almost "
            f"certainly wrong -- try the other one."
        )

    mx_lo, mx_hi = PLAUSIBLE_MAX_THICKNESS_M
    y_max = float(np.nanmax(y_m))
    if not (mx_lo <= y_max <= mx_hi):
        other = "km" if label_units == "m" else "m"
        other_max = y_max * (1000.0 if label_units == "m" else 1e-3)
        hint = (f"Declaring '{other}' instead would give a maximum of "
                f"{other_max:.1f} m, which IS in range -- that is almost "
                f"certainly the right unit."
                if mx_lo <= other_max <= mx_hi else
                f"Declaring '{other}' gives {other_max:.1f} m, also out of "
                f"range, so the problem is the grid, not the unit flag.")
        raise FeatureBuildError(
            f"the thickest label cell is {y_max:.1f} m after applying "
            f"label_units='{label_units}', outside the plausible maximum "
            f"{mx_lo}-{mx_hi} m for a margin sediment depocentre. "
            f"Lindeque et al. (2016) report pre-glacial depocentres of "
            f"1.3-4.0 km, so a maximum of {y_max:.1f} m cannot be right. "
            f"{hint}"
        )
    keep = (y_m >= lo) & (y_m <= hi)
    if not keep.all():
        notes.append(f"dropped {int((~keep).sum())} label cells outside "
                     f"{lo}-{hi} m")
    xs, ys, y_m = xs[keep], ys[keep], y_m[keep]

    if max_points and y_m.size > max_points:
        rng = np.random.default_rng(seed)
        sel = rng.choice(y_m.size, size=max_points, replace=False)
        sel.sort()
        xs, ys, y_m = xs[sel], ys[sel], y_m[sel]
        notes.append(f"subsampled to {max_points} label cells (seed {seed}) "
                     f"for speed; full run should use max_points=None")

    cols: List[np.ndarray] = []
    names: List[str] = []

    # Cell size of the LABEL grid: the resolution everything is brought to.
    label_cell = float(ygrid.dx) or 5000.0

    def add(colname: str, vals: np.ndarray) -> None:
        cols.append(vals)
        names.append(colname)

    def add_grid(colname: str, g: Grid) -> None:
        """Sample a predictor onto the label cells, resolution-aware.

        A predictor COARSER than or equal to the label grid is read at the
        nearest cell. A predictor materially FINER is aggregated over the
        label cell with mean AND standard deviation, because discarding the
        sub-cell variation of a potential field throws away real
        short-wavelength signal. ADMAP-2B is 1500 m against a 5000 m label
        grid: roughly 11 measurements per label cell, of which nearest-cell
        sampling would keep one.
        """
        ratio = label_cell / max(float(g.dx), 1e-9)
        if ratio >= 1.5:
            st = block_stats_at(g, xs, ys, label_cell)
            add(colname, st["mean"])
            add(colname + "_blockstd", st["std"])
            notes.append(
                f"'{colname}' is {g.dx:.0f} m against a {label_cell:.0f} m "
                f"label grid ({ratio:.1f}x finer), so it was aggregated per "
                f"label cell: mean plus '{colname}_blockstd', the "
                f"within-cell standard deviation. For a potential field "
                f"that spread is gradient, i.e. signal; nearest-cell "
                f"sampling would have kept ~1 of "
                f"{ratio*ratio:.0f} values and discarded it. "
                f"Median cells per block: "
                f"{float(np.nanmedian(st['count'])):.0f}.")
        else:
            add(colname, g.sample_nearest(xs, ys))

    # ---- gravity -------------------------------------------------------
    gsrc = assert_usable_as_feature("antgg2021_gravity")
    for f in gsrc.files:
        role = f.get("variable_role", "")
        if not role.startswith("x_"):
            continue
        p = _resolve(root, gsrc.key, f["name"])
        if not p.exists():
            notes.append(f"MISSING feature file {p.name} -- skipped")
            continue
        g = read_grid(p, name=role)
        summaries[role] = g.summary()
        add_grid(role, g)

    # ---- magnetics -----------------------------------------------------
    msrc = assert_usable_as_feature("admap2_magnetic_opensource")
    mag2b = _resolve(root, msrc.key, "ADMAP_2B_2017_epsg3031_gdal_SF0.9725.nc")
    mag2s = _resolve(root, msrc.key, "ADMAP_2S_epsg3031_gdal.nc")
    mag_col: Optional[np.ndarray] = None
    infill_flag: Optional[np.ndarray] = None
    mag_std: Optional[np.ndarray] = None
    if mag2b.exists():
        g2b = read_grid(mag2b, name="x_magnetic_anomaly")
        summaries["x_magnetic_anomaly_2B"] = g2b.summary()
        ratio2b = label_cell / max(float(g2b.dx), 1e-9)
        if ratio2b >= 1.5:
            st2b = block_stats_at(g2b, xs, ys, label_cell)
            mag_col = st2b["mean"]
            mag_std = st2b["std"]
            notes.append(
                f"ADMAP-2B is {g2b.dx:.0f} m against the {label_cell:.0f} m "
                f"label grid, so it was block-aggregated: "
                f"'x_magnetic_anomaly' is the cell mean and "
                f"'x_magnetic_blockstd' the within-cell spread "
                f"(a magnetic-gradient proxy). Median "
                f"{float(np.nanmedian(st2b['count'])):.0f} measurements "
                f"per label cell.")
        else:
            mag_col = g2b.sample_nearest(xs, ys)
        infill_flag = np.zeros_like(mag_col)
        if include_magnetic_2s_infill and mag2s.exists():
            g2s = read_grid(mag2s, name="x_magnetic_anomaly_2S")
            summaries["x_magnetic_anomaly_2S"] = g2s.summary()
            fill = g2s.sample_nearest(xs, ys)
            gap = ~np.isfinite(mag_col) & np.isfinite(fill)
            mag_col = np.where(gap, fill, mag_col)
            infill_flag = gap.astype(float)
            notes.append(
                f"ADMAP-2B had gaps at {int(gap.sum())}/{gap.size} label "
                f"cells; filled from ADMAP-2S (satellite-derived) and "
                f"flagged in 'x_magnetic_is_infilled'. 2S is partly a model "
                f"where 2B is empty, so this column must stay visible to "
                f"the reader."
            )
        elif include_magnetic_2s_infill:
            notes.append("ADMAP-2S not on disk; magnetic gaps left as NaN")
    elif mag2s.exists():
        g2s = read_grid(mag2s, name="x_magnetic_anomaly")
        summaries["x_magnetic_anomaly_2S"] = g2s.summary()
        mag_col = g2s.sample_nearest(xs, ys)
        infill_flag = np.ones_like(mag_col)
        notes.append("WARNING: only ADMAP-2S present, so EVERY magnetic "
                     "value is from the satellite-infilled edition. Results "
                     "must be reported as such.")
    else:
        notes.append("MISSING both ADMAP grids -- no magnetic feature")

    if mag_col is not None:
        add("x_magnetic_anomaly", mag_col)
        if mag_std is not None:
            add("x_magnetic_blockstd", mag_std)
        add("x_magnetic_is_infilled", infill_flag)

    # ---- bathymetry ----------------------------------------------------
    bsrc = SOURCES_BY_KEY["ibcso_v2_bathymetry"]
    bpath = None
    # Preferred: the EPSG:3031 5 km product written by
    # scripts/build_ku_derived_predictors.py (reprojected from EPSG:9354,
    # exact block mean plus a companion *_blockstd roughness grid).
    reproj = root / bsrc.key / "IBCSO_v2_bed_epsg3031_5km.nc"
    if reproj.exists():
        gb = read_grid(reproj, name="x_bathymetry_depth")
        summaries["x_bathymetry_depth"] = gb.summary()
        add("x_bathymetry_depth", gb.sample_nearest(xs, ys))
        rstd = reproj.with_name(reproj.stem + "_blockstd.nc")
        if rstd.exists():
            gs = read_grid(rstd, name="x_bathymetry_depth_blockstd")
            summaries["x_bathymetry_depth_blockstd"] = gs.summary()
            add("x_bathymetry_depth_blockstd", gs.sample_nearest(xs, ys))
        notes.append(
            "Bathymetry: IBCSO v2 bed reprojected EPSG:9354 -> EPSG:3031 "
            "(bilinear to a 500 m grid aligned on the label cell edges, then "
            "exact 10x10 block mean and standard deviation) by "
            "scripts/build_ku_derived_predictors.py. The blockstd column is "
            "seabed roughness inside each 5 km cell. Registered, not "
            "provisional.")
        bdirs = []
    else:
        bdirs = [root / bsrc.key] + [root.parent / e
                                     for e in EXTRA_SEARCH_DIRS.get(bsrc.key, [])]
    for bdir in bdirs:
        if not bdir.exists():
            continue
        for pat in ("*.nc", "*.tif", "*.tiff"):
            found = sorted(bdir.glob(pat))
            if found:
                bpath = found[0]
                break
        if bpath:
            break
    if reproj.exists():
        pass
    elif bpath is not None:
        gb = read_grid(bpath, name="x_bathymetry_depth")
        summaries["x_bathymetry_depth"] = gb.summary()
        if gb.crs_hint and "9354" not in str(gb.crs_hint) and \
           "3031" not in str(gb.crs_hint):
            notes.append(f"bathymetry CRS hint '{gb.crs_hint}' is neither "
                         f"EPSG:9354 nor EPSG:3031 -- verify registration "
                         f"before trusting these values")
        add_grid("x_bathymetry_depth", gb)
        notes.append(
            "Bathymetry sampled nearest-cell. NOTE: IBCSO v2 is EPSG:9354 "
            "at 500 m and the label grid is EPSG:3031 at 5 km. These two "
            "polar stereographic systems use different standard parallels, "
            "so this sampling is only valid once the bathymetry has been "
            "reprojected to EPSG:3031. reproject_bathymetry.py does that "
            "step; if you have not run it, treat this column as PROVISIONAL."
        )
    else:
        notes.append("MISSING bathymetry NetCDF in data/geophysics/"
                     f"{bsrc.key}/ -- no bathymetry feature. This is the "
                     "biggest single gap: bathymetry is the strongest "
                     "physical control on margin sediment thickness.")

    # ---- NASA MEaSUREs predictors (optional, explicit opt-in) ----------
    # BedMachine Antarctica v4 (NSIDC-0756) and MEaSUREs ice velocity
    # (NSIDC-0484), already on the 5 km label grid via
    # scripts/build_ku_derived_predictors.py. Opt-in because BedMachine stops
    # at +/-3333 km and ice velocity exists only over ice: adding them shrinks
    # the sample, so comparisons must be made on the same cells.
    nasa_files = {
        "bedmachine": [
            ("nasa_bedmachine_v4", "BedMachineV4_bed_epsg3031_5km.nc", "x_nasa_bedmachine_bed"),
            ("nasa_bedmachine_v4", "BedMachineV4_bed_epsg3031_5km_blockstd.nc", "x_nasa_bedmachine_bed_blockstd"),
            ("nasa_bedmachine_v4", "BedMachineV4_icethickness_epsg3031_5km.nc", "x_nasa_ice_thickness"),
            ("nasa_bedmachine_v4", "BedMachineV4_bederror_epsg3031_5km.nc", "x_nasa_bed_error"),
            ("nasa_bedmachine_v4", "BedMachineV4_frac_ocean_epsg3031_5km.nc", "x_nasa_frac_ocean"),
            ("nasa_bedmachine_v4", "BedMachineV4_frac_floating_ice_epsg3031_5km.nc", "x_nasa_frac_floating_ice"),
        ],
        "measures": [
            ("nasa_measures_ice_velocity", "MEaSUREs_icespeed_epsg3031_5km.nc", "x_nasa_ice_speed"),
        ],
    }
    for group in nasa_predictors:
        if group not in nasa_files:
            raise FeatureBuildError(f"unknown NASA predictor group '{group}'")
        for key, fname, col in nasa_files[group]:
            assert_usable_as_feature(key)
            p = root / key / fname
            if not p.exists():
                notes.append(f"MISSING NASA predictor {p} -- run "
                             f"scripts/build_ku_derived_predictors.py")
                continue
            g = read_grid(p, name=col)
            summaries[col] = g.summary()
            add(col, g.sample_nearest(xs, ys))
        notes.append(f"NASA predictor group '{group}' added "
                     f"(see data/geophysics/derived_predictors_manifest.json)")

    if not cols:
        raise FeatureBuildError(
            "no predictor was available on disk. Run "
            "scripts/download_geophysics.py --role feature first.")

    X = np.column_stack(cols)

    # Drop rows where any predictor is missing: imputing a geophysical
    # anomaly would invent observations that were never made.
    good = np.isfinite(X).all(axis=1) & np.isfinite(y_m)
    dropped = int((~good).sum())
    if dropped:
        notes.append(f"dropped {dropped}/{good.size} label cells with at "
                     f"least one missing predictor (no imputation: filling a "
                     f"geophysical anomaly would fabricate an observation)")
    X, y_m, xs, ys = X[good], y_m[good], xs[good], ys[good]

    if y_m.size < 100:
        raise FeatureBuildError(
            f"only {y_m.size} usable samples after masking; refusing to "
            f"train. Check predictor coverage over the label region.")

    return Dataset(X=X, y=y_m, xs=xs, ys=ys, feature_names=names,
                   label_name="total_sediment_thickness",
                   label_units_declared=label_units,
                   notes=notes, grid_summaries=summaries)


def inspect_label_units(data_root: Path | str = DATA_ROOT_DEFAULT,
                        label_key: str = "lindeque2016_sedthick",
                        label_file: str = "sedthick_total_v2_5km_epsg3031.nc"
                        ) -> Dict[str, Any]:
    """Report the raw label range and what each unit choice would imply.

    Deliberately does NOT decide. It gives a human the two readings and the
    published sanity check (Lindeque reports pre-glacial depocentres of
    1.3-4.0 km) so the call is made once, by a person, on the record.
    """
    g = read_grid(Path(data_root) / label_key / label_file)
    v = g.values[np.isfinite(g.values)]
    if v.size == 0:
        return {"error": "no finite cells"}
    out = {"grid": g.summary(),
           "raw_percentiles": {str(p): float(np.percentile(v, p))
                               for p in (0, 1, 50, 99, 100)}}
    for unit, scale in (("m", 1.0), ("km", 1000.0)):
        mx = float(np.max(v)) * scale
        out[f"if_units_{unit}"] = {
            "max_thickness_m": round(mx, 2),
            "max_in_plausible_depocentre_band": bool(
                PLAUSIBLE_MAX_THICKNESS_M[0] <= mx
                <= PLAUSIBLE_MAX_THICKNESS_M[1]),
            "all_cells_in_range": bool(
                PLAUSIBLE_THICKNESS_M[0] <= float(np.min(v)) * scale
                and mx <= PLAUSIBLE_THICKNESS_M[1]),
        }
    ok = [u for u in ("m", "km")
          if out[f"if_units_{u}"]["max_in_plausible_depocentre_band"]]
    out["units_consistent_with_physics"] = ok
    out["note_on_ambiguity"] = (
        "exactly one unit should appear in units_consistent_with_physics. "
        "If both do, the grid maximum is near the 200 m boundary and a human "
        "MUST read the source paper before proceeding. If neither does, the "
        "grid is not what this pipeline expects.")
    out["published_cross_check"] = (
        "Lindeque et al. (2016) report pre-glacial depocentres of 1.3-4.0 km. "
        "Whichever unit puts the grid maximum in the low thousands of metres "
        "is the correct one.")
    out["decision"] = "NOT MADE BY CODE -- pass label_units explicitly."
    return out


# ------------------------------------------------- spatial block validation
def spatial_blocks(xs: np.ndarray, ys: np.ndarray, block_km: float,
                   n_folds: int, seed: int) -> Tuple[np.ndarray, int]:
    """Assign each sample to a fold via its spatial block."""
    size = block_km * 1000.0
    bx = np.floor((xs - xs.min()) / size).astype(int)
    by = np.floor((ys - ys.min()) / size).astype(int)
    bid = bx * (by.max() + 1) + by
    uniq = np.unique(bid)
    rng = np.random.default_rng(seed)
    perm = rng.permutation(uniq.size)
    fold_of_block = {int(b): int(perm[i] % n_folds)
                     for i, b in enumerate(uniq)}
    folds = np.array([fold_of_block[int(b)] for b in bid])
    return folds, int(uniq.size)


class CudaForestUnavailable(RuntimeError):
    """The requested cuML backend cannot access a CUDA device."""


def _cuda_forest_runtime():
    try:
        import cuml
        import cupy
        from cuml.ensemble import RandomForestRegressor as CudaForest

        if cupy.cuda.runtime.getDeviceCount() < 1:
            raise RuntimeError("No CUDA device is visible.")
        device = cupy.cuda.runtime.getDevice()
        name = cupy.cuda.runtime.getDeviceProperties(device)["name"]
    except (ImportError, OSError, RuntimeError) as exc:
        raise CudaForestUnavailable(
            "cuML requires a supported NVIDIA GPU and a compatible RAPIDS "
            f"installation in Linux or WSL2. CUDA initialization failed: {exc}"
        ) from exc
    return CudaForest, {
        "library": "NVIDIA RAPIDS cuML",
        "version": cuml.__version__,
        "device": name.decode() if isinstance(name, bytes) else str(name),
    }


def _histogram_regressor(seed):
    return HistGradientBoostingRegressor(
        max_iter=400, learning_rate=0.06, min_samples_leaf=20,
        l2_regularization=1.0, early_stopping=True,
        validation_fraction=0.15, random_state=seed)


def train_and_validate(ds: Dataset, block_km: float = 150.0,
                       buffer_km: float = 50.0, n_folds: int = 5,
                       alpha: float = 1.0, knn_k: int = 5,
                       random_forest: bool = True,
                       seed: int = 20261031,
                       forest_backend: str = "cpu",
                       return_oof: bool = False,
                       conformal_bins: int = 1) -> Dict[str, Any]:
    """Spatially blocked, buffered CV of the model against three baselines.

    ``return_oof=True`` adds a private ``_oof`` key with the out-of-fold
    predictions, interval bounds and fold ids, for calibration diagnostics.
    It holds numpy arrays and must be removed before JSON serialisation.

    ``conformal_bins > 1`` switches the conformal step to a Mondrian
    (group-conditional) correction: calibration cells are binned by the
    midpoint of their raw quantile band (a function of the predictors only,
    so the guarantee holds per bin) and each bin gets its own widening.
    A single global widening is right on average but under-covers the
    thickest depocentres; per-bin widening targets 90 % in each bin.
    """
    xy = np.column_stack([ds.xs, ds.ys])
    folds, n_blocks = spatial_blocks(ds.xs, ds.ys, block_km, n_folds, seed)
    present = sorted(set(folds.tolist()))

    if n_blocks < n_folds * 2:
        return {"status": "insufficient_spatial_blocks",
                "n_blocks": n_blocks, "n_folds": n_folds,
                "message": (f"only {n_blocks} spatial blocks of {block_km} km "
                            f"cover the label region. With fewer than "
                            f"{n_folds*2} blocks a blocked CV is not "
                            f"meaningful. Reduce block_km or accept that the "
                            f"region is too small for this validation.")}

    if forest_backend not in ("cpu", "cuml"):
        raise ValueError(f"Unknown forest backend: {forest_backend}")
    use_cuda = random_forest and forest_backend == "cuml"
    if use_cuda:
        forest_class, cuda_runtime = _cuda_forest_runtime()
        forest_options = {"output_type": "numpy", "max_depth": 16}
    else:
        cuda_runtime = None
        forest_options = {"n_jobs": -1}
        if HAVE_SKLEARN:
            forest_class = RandomForestRegressor
    forest_id = "random_forest_cuml" if use_cuda else "random_forest"
    models = ["ridge", "baseline_mean", "baseline_bathy_only",
              "baseline_spatial_knn"]
    use_rf = random_forest and (use_cuda or HAVE_SKLEARN)
    use_gb = HAVE_SKLEARN
    if use_rf:
        models.insert(1, forest_id)
    if use_gb:
        models.insert(1, "hist_gradient_boosting")

    # Out-of-fold quantile predictions, for a per-point interval instead of
    # one global residual band applied to every cell. A margin depocentre
    # and a thin shelf cell do not deserve the same +/- metres, and saying
    # they do overstates confidence where the model is weakest.
    oof_lo = np.full(ds.y.size, np.nan)
    oof_hi = np.full(ds.y.size, np.nan)
    conformal_adjust: List[float] = []

    bathy_idx = (ds.feature_names.index("x_bathymetry_depth")
                 if "x_bathymetry_depth" in ds.feature_names else None)

    fold_results: List[FoldResult] = []
    oof: Dict[str, np.ndarray] = {m: np.full(ds.y.size, np.nan)
                                  for m in models}

    for f in present:
        te = folds == f
        tr_pool = ~te
        if te.sum() < 10 or tr_pool.sum() < 50:
            continue
        # buffer: drop training cells near any test cell
        if buffer_km > 0:
            bm = buffer_km * 1000.0
            te_xy = xy[te]
            pool_xy = xy[tr_pool]
            if HAVE_KDTREE:
                # Nearest test cell for every candidate training cell.
                dmin, _ = cKDTree(te_xy).query(pool_xy, k=1, workers=-1)
                keep = dmin > bm
            else:
                keep = np.ones(pool_xy.shape[0], dtype=bool)
                step = max(1, int(2e6 // max(1, te_xy.shape[0])))
                for s0 in range(0, pool_xy.shape[0], step):
                    q = pool_xy[s0:s0 + step]
                    d = np.sqrt(((q[:, None, :] - te_xy[None, :, :]) ** 2
                                 ).sum(-1)).min(1)
                    keep[s0:s0 + step] = d > bm
            tr_idx = np.nonzero(tr_pool)[0][keep]
            n_drop = int((~keep).sum())
        else:
            tr_idx = np.nonzero(tr_pool)[0]
            n_drop = 0
        te_idx = np.nonzero(te)[0]
        if tr_idx.size < 50:
            continue

        Xtr, ytr = ds.X[tr_idx], ds.y[tr_idx]
        Xte, yte = ds.X[te_idx], ds.y[te_idx]

        mu, sd = Xtr.mean(0), Xtr.std(0)
        sd[sd == 0] = 1.0
        Ztr, Zte = (Xtr - mu) / sd, (Xte - mu) / sd

        preds: Dict[str, np.ndarray] = {}
        coef = _ridge_fit(Ztr, ytr, alpha)
        preds["ridge"] = _ridge_predict(coef, Zte)
        if use_rf:
            rf = forest_class(n_estimators=300, min_samples_leaf=5,
                              random_state=seed, **forest_options)
            rf.fit(Xtr, ytr)
            preds[forest_id] = rf.predict(Xte)
        if use_gb:
            gb = _histogram_regressor(seed)
            gb.fit(Xtr, ytr)
            preds["hist_gradient_boosting"] = gb.predict(Xte)
            # CONFORMALIZED QUANTILE REGRESSION (Romano, Patterson & Candes,
            # NeurIPS 2019). Plain quantile regression was measured here
            # first and its 90% band held only 71.5% of held-out
            # observations: quantiles fitted on the training distribution
            # are too tight for a spatially held-out block, which is harder
            # than anything the model saw. An interval that claims 90% and
            # delivers 72% is worse than no interval, because it invites
            # confident decisions exactly where the model is weakest.
            #
            # The fix splits the training cells into a fit part and a
            # CALIBRATION part, measures how far the raw band actually
            # misses on calibration data, and widens the band by that
            # amount. The split is BY SPATIAL BLOCK, not at random: a
            # random calibration split would sit next to its own fit cells
            # and report the same over-confidence it is supposed to catch.
            cal_blocks = np.unique(folds[tr_idx])
            rng_c = np.random.default_rng(seed + f)
            n_cal_b = max(1, int(round(0.25 * cal_blocks.size)))
            cal_sel = set(rng_c.choice(cal_blocks, size=n_cal_b,
                                       replace=False).tolist())
            is_cal = np.array([int(b) in cal_sel for b in folds[tr_idx]])
            if is_cal.sum() >= 30 and (~is_cal).sum() >= 50:
                fit_i, cal_i = tr_idx[~is_cal], tr_idx[is_cal]
            else:   # too few blocks to calibrate; fall back to raw quantiles
                fit_i, cal_i = tr_idx, None

            qlo_m = HistGradientBoostingRegressor(
                loss="quantile", quantile=0.05, max_iter=300,
                learning_rate=0.06, min_samples_leaf=20,
                l2_regularization=1.0, early_stopping=True,
                validation_fraction=0.15, random_state=seed)
            qhi_m = HistGradientBoostingRegressor(
                loss="quantile", quantile=0.95, max_iter=300,
                learning_rate=0.06, min_samples_leaf=20,
                l2_regularization=1.0, early_stopping=True,
                validation_fraction=0.15, random_state=seed)
            qlo_m.fit(ds.X[fit_i], ds.y[fit_i])
            qhi_m.fit(ds.X[fit_i], ds.y[fit_i])

            lo_te = qlo_m.predict(Xte)
            hi_te = qhi_m.predict(Xte)

            if cal_i is not None:
                lo_c = qlo_m.predict(ds.X[cal_i])
                hi_c = qhi_m.predict(ds.X[cal_i])
                yc = ds.y[cal_i]
                # Conformity score: how far outside the band each
                # calibration point fell (negative when comfortably inside).
                scores = np.maximum(lo_c - yc, yc - hi_c)
                n_c = scores.size
                level = min(1.0, math.ceil((n_c + 1) * 0.90) / n_c)
                q_adj = float(np.quantile(scores, level))
                if conformal_bins > 1 and n_c >= 30 * conformal_bins:
                    mid_c = 0.5 * (lo_c + hi_c)
                    mid_te = 0.5 * (lo_te + hi_te)
                    edges = np.quantile(mid_c, np.linspace(0, 1, conformal_bins + 1)[1:-1])
                    b_c = np.searchsorted(edges, mid_c)
                    b_te = np.searchsorted(edges, mid_te)
                    adj_te = np.full(lo_te.shape, q_adj)
                    for k in range(conformal_bins):
                        sk = scores[b_c == k]
                        if sk.size >= 30:
                            lk = min(1.0, math.ceil((sk.size + 1) * 0.90) / sk.size)
                            adj_te[b_te == k] = float(np.quantile(sk, lk))
                    lo_te = lo_te - adj_te
                    hi_te = hi_te + adj_te
                else:
                    lo_te = lo_te - q_adj
                    hi_te = hi_te + q_adj
                conformal_adjust.append(q_adj)

            oof_lo[te_idx] = lo_te
            oof_hi[te_idx] = hi_te
        preds["baseline_mean"] = np.full(yte.size, float(ytr.mean()))
        if bathy_idx is not None:
            cb = _ridge_fit(Ztr[:, [bathy_idx]], ytr, alpha)
            preds["baseline_bathy_only"] = _ridge_predict(
                cb, Zte[:, [bathy_idx]])
        else:
            preds["baseline_bathy_only"] = np.full(yte.size, np.nan)
        preds["baseline_spatial_knn"] = _knn_predict(
            xy[tr_idx], ytr, xy[te_idx], k=knn_k)

        for m, p in preds.items():
            oof[m][te_idx] = p

        fold_results.append(FoldResult(
            fold=int(f), n_train=int(tr_idx.size), n_test=int(te_idx.size),
            n_dropped_to_buffer=n_drop,
            metrics={m: _metrics(yte, p) for m, p in preds.items()}))

    if not fold_results:
        return {"status": "no_usable_folds",
                "message": "every spatial fold was too small after "
                           "buffering. Lower buffer_km or block_km."}

    overall = {m: _metrics(ds.y, oof[m]) for m in models}

    # Two gates, not one. Beating any single baseline is not the research
    # question; each comparison answers something different and the claim
    # only stands if BOTH of the meaningful gates are passed.
    #
    #   vs baseline_mean          -- trivial. Failing it means the run is broken.
    #   vs baseline_bathy_only    -- GATE 1. Bathymetry is itself a predictor
    #                                and the strongest physical control on
    #                                margin sediment thickness. This gate asks
    #                                the actual Khalifa question: do GRAVITY
    #                                and MAGNETICS add anything beyond knowing
    #                                the water depth?
    #   vs baseline_spatial_knn   -- GATE 2. Coordinates only. This asks
    #                                whether the model beats simply reading
    #                                the value at the nearest place somebody
    #                                already shot a seismic line. Without this
    #                                gate a model can score well purely on
    #                                spatial autocorrelation.
    candidates = (["ridge"]
                  + (["hist_gradient_boosting"] if use_gb else [])
                  + ([forest_id] if use_rf else []))
    best_model = min(candidates, key=lambda m: overall[m]["mae"]
                     if np.isfinite(overall[m]["mae"]) else float("inf"))
    model_mae = overall[best_model]["mae"]

    def skill_vs(bname: str) -> Optional[float]:
        b = overall.get(bname, {}).get("mae")
        if b is None or not np.isfinite(b) or b <= 0 \
           or not np.isfinite(model_mae):
            return None
        return float(1.0 - model_mae / b)

    skills = {b: skill_vs(b) for b in ("baseline_mean",
                                       "baseline_bathy_only",
                                       "baseline_spatial_knn")}

    # Tolerance matters here. When there is genuinely no signal, a model
    # lands at roughly the training mean and scores a hair either side of
    # zero; that is the correct answer, not a bug. Only a model that is
    # MATERIALLY worse than the mean (>10%) indicates a wiring fault such as
    # a CRS misregistration or a shifted feature grid.
    sm = skills["baseline_mean"]
    gates = {
        "beats_mean": (sm is not None and sm > 0),
        "materially_worse_than_mean": (sm is not None and sm < -0.10),
        # A gate only counts if the model also beats the training mean.
        # Found 2026-12-03 on the 'nosignal' fixture: there the k-NN baseline
        # extrapolates badly across 150 km blocks (worse than the mean), so a
        # ridge sitting AT the mean "beat" k-NN and the verdict read
        # "PARTIALLY SUPPORTED" for data with no signal by construction.
        "gate1_beats_bathymetry_alone": (
            sm is not None and sm > 0
            and skills["baseline_bathy_only"] is not None
            and skills["baseline_bathy_only"] > 0),
        "gate2_beats_spatial_proximity": (
            sm is not None and sm > 0
            and skills["baseline_spatial_knn"] is not None
            and skills["baseline_spatial_knn"] > 0),
    }
    gate1 = gates["gate1_beats_bathymetry_alone"]
    gate2 = gates["gate2_beats_spatial_proximity"]
    hypothesis_supported = bool(gate1 and gate2)

    def pct(v: Optional[float]) -> str:
        return "n/a" if v is None else f"{v*100:+.1f}%"

    s1, s2 = pct(skills["baseline_bathy_only"]), pct(
        skills["baseline_spatial_knn"])

    if any(skills[key] is None for key in ("baseline_bathy_only", "baseline_spatial_knn")):
        verdict = (
            f"INCOMPLETE COMPARISON. {best_model} has MAE {model_mae:.0f} m "
            f"against the compiled reference. Skill against bathymetry alone: "
            f"{s1}. Skill against spatial k-NN: {s2}. An unavailable baseline "
            "leaves the corresponding hypothesis unevaluated.")
    elif hypothesis_supported:
        verdict = (
            f"SUPPORTED. {best_model} passes both gates under blocked, "
            f"buffered CV: {s1} MAE against bathymetry alone (so gravity and "
            f"magnetics do add information beyond water depth) and {s2} "
            f"against spatial k-NN (so it beats mere proximity to existing "
            f"seismic lines). MAE {model_mae:.0f} m on labels spanning "
            f"{float(ds.y.min()):.0f}-{float(ds.y.max()):.0f} m.")
    elif gate1 and not gate2:
        verdict = (
            f"NOT SUPPORTED (fails gate 2). {best_model} improves on "
            f"bathymetry alone ({s1}) but does NOT beat spatial k-NN on "
            f"coordinates alone ({s2}). That pattern means the apparent skill "
            f"comes from spatial autocorrelation in the label grid, not from "
            f"the geophysics. Interpolating from the nearest existing seismic "
            f"line is cheaper and at least as good.")
    elif gate2 and not gate1:
        verdict = (
            f"PARTIALLY SUPPORTED (fails gate 1). {best_model} beats spatial "
            f"k-NN ({s2}) but does NOT improve on bathymetry alone ({s1}). "
            f"The predictive work is being done by water depth; gravity and "
            f"magnetics are not contributing. Report this as a bathymetry "
            f"result, not a potential-field result.")
    elif not gates["beats_mean"]:
        # Raw skills can look positive here (e.g. against a k-NN that
        # extrapolates worse than the mean), so the text must not read as if
        # the model had beaten a baseline: no gate counts below the mean.
        verdict = (
            f"NOT SUPPORTED. {best_model} does not beat the training mean "
            f"({pct(sm)}), so neither gate counts (raw skill: {s1} against "
            f"bathymetry alone, {s2} against spatial k-NN). On this region "
            f"and these predictors, gravity, magnetics and bathymetry add "
            f"nothing once spatial leakage is removed.")
    else:
        verdict = (
            f"NOT SUPPORTED. {best_model} fails both gates: {s1} against "
            f"bathymetry alone and {s2} against spatial k-NN. On this region "
            f"and these predictors, gravity, magnetics and bathymetry add "
            f"nothing once spatial leakage is removed. This is a real "
            f"negative finding and worth reporting as one -- it bounds what "
            f"potential-field data can do here and justifies asking for "
            f"more seismic coverage instead.")

    if gates["materially_worse_than_mean"]:
        verdict = (f"RUN LOOKS BROKEN: the model is {abs(sm)*100:.0f}% worse "
                   f"than simply predicting the training mean. That is a "
                   f"wiring fault, not a weak signal -- check CRS "
                   f"registration and feature/label grid alignment before "
                   f"reading anything below. ") + verdict

    best_baseline = min(
        (b for b in skills if np.isfinite(overall[b]["mae"])),
        key=lambda b: overall[b]["mae"], default=None)

    # Permutation importance in METRES of added MAE: how much worse the
    # model gets when one predictor is shuffled. Reported in the label's own
    # unit so it is directly readable, rather than as a unitless score.
    importance: Dict[str, float] = {}
    if use_rf and len(ds) > 200:
        rng = np.random.default_rng(seed)
        rf = forest_class(n_estimators=200, min_samples_leaf=5,
                          random_state=seed, **forest_options)
        rf.fit(ds.X, ds.y)
        ref = _metrics(ds.y, rf.predict(ds.X))["mae"]
        for j, nm in enumerate(ds.feature_names):
            Xp = ds.X.copy()
            Xp[:, j] = rng.permutation(Xp[:, j])
            importance[nm] = float(_metrics(ds.y, rf.predict(Xp))["mae"] - ref)
        importance = dict(sorted(importance.items(), key=lambda kv: -kv[1]))

    resid = oof[best_model] - ds.y
    fin = np.isfinite(resid)

    # An interval that is never checked is decoration. A nominal 5-95%
    # band should contain about 90% of the held-out observations; if it
    # contains far less it is too narrow and overstates confidence, and if
    # far more it is too wide to be useful. Both are reported.
    interval: Dict[str, Any] = {"available": False}
    qfin = np.isfinite(oof_lo) & np.isfinite(oof_hi) & np.isfinite(ds.y)
    if qfin.sum() > 50:
        lo_q, hi_q, yv = oof_lo[qfin], oof_hi[qfin], ds.y[qfin]
        lo_s = np.minimum(lo_q, hi_q)
        hi_s = np.maximum(lo_q, hi_q)
        inside = float(np.mean((yv >= lo_s) & (yv <= hi_s)))
        width = hi_s - lo_s
        interval = {
            "available": True,
            "method": ("out-of-fold conformalized quantile regression "
                       "(HistGradientBoosting q=0.05/0.95, widened by a "
                       "spatially-blocked calibration split)"
                       + (f"; Mondrian correction over {conformal_bins} bins "
                          f"of predicted thickness" if conformal_bins > 1 else "")),
            "reference": ("Romano, Patterson & Candes (2019), "
                          "Conformalized Quantile Regression, NeurIPS"),
            "conformal_widening_m": (
                [round(v, 1) for v in conformal_adjust]
                if conformal_adjust else None),
            "nominal_coverage": 0.90,
            "empirical_coverage": round(inside, 4),
            "median_width_m": float(np.median(width)),
            "p10_width_m": float(np.percentile(width, 10)),
            "p90_width_m": float(np.percentile(width, 90)),
            "n_evaluated": int(qfin.sum()),
            "verdict": (
                "well calibrated" if abs(inside - 0.90) <= 0.05 else
                ("TOO NARROW: the band claims 90% but holds "
                 f"{inside:.0%}, so it understates uncertainty"
                 if inside < 0.90 else
                 f"conservative: holds {inside:.0%} against a nominal 90%, "
                 f"so it is wider than it needs to be")),
            "why_this_beats_a_global_band": (
                "a single p05-p95 residual band applies the same +/- metres "
                "to a 7 km depocentre and a thin shelf cell; these are "
                "conditional on the predictors, so the band widens where "
                "the model is actually unsure"),
        }

    out = {
        "status": "ok",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "catalogue_verified_on": CATALOGUE_VERIFIED_ON,
        "validation": {
            "scheme": "spatial block CV with exclusion buffer",
            "why": ("random k-fold would leak: sediment thickness is "
                    "spatially autocorrelated, so a cell's neighbours would "
                    "sit in the training set and the score would measure "
                    "interpolation, not prediction"),
            "block_km": block_km, "buffer_km": buffer_km,
            "n_folds_requested": n_folds, "n_folds_used": len(fold_results),
            "n_spatial_blocks": n_blocks,
            "n_samples": len(ds),
            "total_train_cells_dropped_to_buffer":
                sum(f.n_dropped_to_buffer for f in fold_results),
        },
        "label": {"name": ds.label_name,
                  "units_declared": ds.label_units_declared,
                  "units_used": "m",
                  "y_min_m": float(ds.y.min()), "y_max_m": float(ds.y.max()),
                  "y_mean_m": float(ds.y.mean()),
                  "y_std_m": float(ds.y.std())},
        "features": ds.feature_names,
        "sklearn_available": HAVE_SKLEARN,
        "models_compared": models,
        "cuda_forest_runtime": cuda_runtime,
        "metrics_out_of_fold": overall,
        "best_model": best_model,
        "best_baseline": best_baseline,
        "skill_scores": skills,
        "gates": gates,
        "gate_meanings": {
            "materially_worse_than_mean":
                "if true, suspect a wiring/CRS fault rather than a weak "
                "signal; scoring near the mean is the correct outcome when "
                "no signal exists",
            "gate1_beats_bathymetry_alone":
                "do gravity and magnetics add anything beyond water depth?",
            "gate2_beats_spatial_proximity":
                "does the model beat interpolating from the nearest existing "
                "seismic line, using coordinates alone?",
        },
        "hypothesis_supported": hypothesis_supported,
        "skill_score_vs_best_baseline": (
            skills.get(best_baseline) if best_baseline else None),
        "beats_baseline": hypothesis_supported,
        "verdict": verdict,
        "permutation_importance_mae_m": importance,
        "prediction_interval": interval,
        "optional_boosters": {"lightgbm": HAVE_LIGHTGBM,
                              "xgboost": HAVE_XGBOOST,
                              "note": ("HistGradientBoosting ships with "
                                       "scikit-learn and is used by default; "
                                       "LightGBM/XGBoost are not required")},
        "residual_spread_m": {
            "p05": float(np.percentile(resid[fin], 5)) if fin.any() else None,
            "p50": float(np.percentile(resid[fin], 50)) if fin.any() else None,
            "p95": float(np.percentile(resid[fin], 95)) if fin.any() else None,
            "note": ("use the p05-p95 width as the honest uncertainty band "
                     "on any predicted thickness map; it comes from "
                     "out-of-fold residuals, not from the training fit"),
        },
        "folds": [{"fold": f.fold, "n_train": f.n_train, "n_test": f.n_test,
                   "n_dropped_to_buffer": f.n_dropped_to_buffer,
                   "metrics": f.metrics} for f in fold_results],
        "data_notes": ds.notes,
        "grid_summaries": ds.grid_summaries,
        "caveats": [
            "Labels are a GRIDDED INTERPOLATION of seismic interpretation, "
            "not raw seismic picks. Errors in the published grid propagate "
            "into every metric here and are not quantified by this CV.",
            "Metrics are valid only inside the Lindeque coverage (Pacific "
            "margin of West Antarctica). Applying the model elsewhere in "
            "Antarctica is extrapolation into a different tectonic setting.",
            "A positive skill score shows statistical association, not a "
            "physical inversion. Do not present predicted thickness as a "
            "substitute for a seismic survey.",
        ],
    }
    if return_oof:
        out["_oof"] = {"pred": oof, "lo": oof_lo, "hi": oof_hi,
                       "fold": folds, "best_model": best_model}
    return out


def _refit_predictions(ds: Dataset, model_id: str, alpha: float, seed: int):
    if model_id == "ridge":
        mu, sd = ds.X.mean(0), ds.X.std(0)
        sd[sd == 0] = 1.0
        scaled = (ds.X - mu) / sd
        return _ridge_predict(_ridge_fit(scaled, ds.y, alpha), scaled)

    if model_id == "random_forest_cuml":
        forest, _ = _cuda_forest_runtime()
        model = forest(n_estimators=300, min_samples_leaf=5, max_depth=16,
                       random_state=seed, output_type="numpy")
    elif model_id == "random_forest" and HAVE_SKLEARN:
        model = RandomForestRegressor(n_estimators=300, min_samples_leaf=5,
                                      random_state=seed, n_jobs=-1)
    elif model_id == "hist_gradient_boosting" and HAVE_SKLEARN:
        model = _histogram_regressor(seed)
    else:
        raise RuntimeError(f"Cannot refit selected model: {model_id}")

    model.fit(ds.X, ds.y)
    return model.predict(ds.X)


def export_prediction_grid(ds: Dataset, result: Dict[str, Any],
                           out_path: Path | str,
                           alpha: float = 1.0,
                           seed: int = 20261031,
                           stride: int = 1) -> Dict[str, Any]:
    """Fit on everything and write predictions + uncertainty as GeoJSON.

    This is what the static GitHub Pages view reads, so it must carry the
    uncertainty band and the verdict with it: a map of predicted metres
    without the band invites exactly the over-reading the caveats warn about.
    """
    if result.get("status") != "ok":
        raise RuntimeError(f"refusing to export from a failed run: "
                           f"{result.get('status')}")
    best = result["best_model"]
    pred = _refit_predictions(ds, best, alpha, seed)

    band = result["residual_spread_m"]
    lo = band.get("p05") or 0.0
    hi = band.get("p95") or 0.0

    feats = []
    for i in range(0, ds.y.size, max(1, stride)):
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point",
                         "coordinates": [round(float(ds.xs[i]), 1),
                                         round(float(ds.ys[i]), 1)]},
            "properties": {
                "observed_m": round(float(ds.y[i]), 1),
                "predicted_m": round(float(pred[i]), 1),
                "residual_m": round(float(pred[i] - ds.y[i]), 1),
                "lo95_m": round(float(pred[i] + lo), 1),
                "hi95_m": round(float(pred[i] + hi), 1),
            },
        })

    gj = {
        "type": "FeatureCollection",
        "crs": {"type": "name",
                "properties": {"name": "urn:ogc:def:crs:EPSG::3031"}},
        "features": feats,
        "metadata": {
            "WARNING": ("coordinates are EPSG:3031 metres, NOT lon/lat. "
                        "A viewer that assumes WGS84 will place these points "
                        "in the wrong hemisphere."),
            "model": best,
            "cuda_forest_runtime": result.get("cuda_forest_runtime"),
            "verdict": result["verdict"],
            "beats_baseline": result["beats_baseline"],
            "skill_score_vs_best_baseline":
                result["skill_score_vs_best_baseline"],
            "uncertainty_band_m": {"p05": lo, "p95": hi},
            "features": ds.feature_names,
            "n_points_exported": len(feats),
            "stride": stride,
            "caveats": result["caveats"],
            "generated_at": datetime.now(timezone.utc).isoformat(),
        },
    }
    p = Path(out_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(gj), encoding="utf-8")
    return {"path": str(p), "n_points": len(feats),
            "bytes": p.stat().st_size}


def export_map_layer(ds: Dataset, result: Dict[str, Any],
                     out_path: Path | str,
                     alpha: float = 1.0, seed: int = 20261031,
                     stride: int = 2) -> Dict[str, Any]:
    """Write a WGS84 GeoJSON for the MapLibre observatory layer.

    Separate from export_prediction_grid on purpose. That one keeps the
    native EPSG:3031 metres, which is what any GIS analysis should use.
    This one reprojects to lon/lat because MapLibre speaks nothing else,
    and trims the property set so the browser is not asked to parse fields
    the map never shows.

    Reprojection is checked by polar_stereographic.self_test() against the
    pole, the standard parallel, the +X axis direction and a round-trip.
    Skipping it would drop every point in the wrong hemisphere.
    """
    if result.get("status") != "ok":
        raise RuntimeError(f"refusing to export from a failed run: "
                           f"{result.get('status')}")
    best = result["best_model"]
    pred = _refit_predictions(ds, best, alpha, seed)

    step = max(1, int(stride))
    xs, ys = ds.xs[::step], ds.ys[::step]
    obs, prd = ds.y[::step], pred[::step]
    lon, lat = xy_to_lonlat(xs, ys)

    band = result["residual_spread_m"]
    lo = band.get("p05") or 0.0
    hi = band.get("p95") or 0.0

    feats = []
    for i in range(lon.size):
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point",
                         "coordinates": [round(float(lon[i]), 5),
                                         round(float(lat[i]), 5)]},
            "properties": {
                "predicted_m": round(float(prd[i])),
                "observed_m": round(float(obs[i])),
                "residual_m": round(float(prd[i] - obs[i])),
                "lo_m": round(float(prd[i] + lo)),
                "hi_m": round(float(prd[i] + hi)),
            },
        })

    vals = prd[np.isfinite(prd)]
    ramp = [float(np.percentile(vals, q)) for q in (5, 25, 50, 75, 95)] \
        if vals.size else []

    gj = {
        "type": "FeatureCollection",
        "features": feats,
        "metadata": {
            "crs": "EPSG:4326 (WGS84 lon/lat), reprojected from EPSG:3031",
            "reprojection": "polar_stereographic.xy_to_lonlat, "
                            "Snyder (1987) PP 1395, self-tested",
            "model": best,
            "cuda_forest_runtime": result.get("cuda_forest_runtime"),
            "units": "metres of total sediment thickness",
            "verdict": result["verdict"],
            "hypothesis_supported": result["hypothesis_supported"],
            "uncertainty_band_m": {"p05": lo, "p95": hi},
            "colour_ramp_breaks_m": ramp,
            "synthetic": None,
            "caveats": result["caveats"],
            "attribution": ("Labels: Lindeque et al. (2016) "
                            "doi:10.1594/PANGAEA.864906 (CC-BY-3.0). "
                            "Predictors: AntGG2021 "
                            "doi:10.1594/PANGAEA.971238 (CC-BY-4.0); "
                            "ADMAP-2 via Eagles et al. (2024) "
                            "doi:10.1594/PANGAEA.965433 (CC-BY-4.0); "
                            "IBCSO v2 doi:10.1594/PANGAEA.937574."),
            "generated_at": datetime.now(timezone.utc).isoformat(),
        },
    }
    p = Path(out_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(gj), encoding="utf-8")
    return {"path": str(p), "n_points": len(feats),
            "bytes": p.stat().st_size,
            "lon_range": [float(lon.min()), float(lon.max())],
            "lat_range": [float(lat.min()), float(lat.max())],
            "ramp_breaks_m": ramp}
