"""Khalifa sediment-thickness model: full PANGAEA + NASA predictors, calibrated.

What changes against the 1-Dec run (khalifa-ml-cpu-2deg):

* AntGG2021 second radial derivative now on disk (PANGAEA 971238), so all four
  AntGG grids enter.
* IBCSO v2 bed is reprojected EPSG:9354 -> EPSG:3031 and block-aggregated
  (mean + roughness) by scripts/build_ku_derived_predictors.py. Gate 1
  ("does gravity/magnetics add anything beyond water depth?") was
  unanswerable before because there was no bathymetry column at all.
* NASA MEaSUREs predictors: BedMachine Antarctica v4 (NSIDC-0756) and InSAR
  ice velocity (NSIDC-0484).

Design rules carried over unchanged from geophysics_ml.py: 2 deg x 2 deg
geographic CV blocks with a 50 km exclusion buffer (the published KU
scheme), k-NN on coordinates as the baseline to beat, no imputation, label
units passed explicitly, GlobSed refused as a feature.

Every comparison is made ON THE SAME CELLS: adding a predictor with smaller
coverage (BedMachine stops at +/-3333 km, ice velocity exists only over ice)
would otherwise change the sample and the metric at the same time. So the
experiments are nested in tiers, and within a tier every feature set is
scored on identical rows and identical folds.

Calibration means two things here, both reported:
  1. the 90 % conformalized quantile interval (Romano et al. 2019) is checked
     for empirical coverage overall, per fold, per thickness tercile and per
     BedMachine surface class -- an interval that is right on average can
     still be badly wrong where the sediment is thickest;
  2. the point predictions are checked for conditional bias by decile of the
     prediction (a reliability table).

    python scripts/run_ku_nasa_calibration.py --label-units m \
        --out C:/AMOH/data/derived/geophysics/khalifa-ml-nasa-calibrated
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore", category=RuntimeWarning)

REPO = Path(__file__).resolve().parents[1]
# Raw data live outside the repo (AGENTS.md); override with OLEA_DATA.
DATA_HOME = Path(os.environ.get("OLEA_DATA", "C:/AMOH/data"))
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.services import geophysics_ml as ml  # noqa: E402
from app.services.geophysics_catalog import catalogue_report  # noqa: E402
from app.services.polar_stereographic import xy_to_lonlat  # noqa: E402

BLOCK_DEG = 2.0
EXCLUDED_DOI = "10.1594/PANGAEA.869912"

POTENTIAL = ["x_gravity_anomaly", "x_bouguer_anomaly", "x_gravity_sigma",
             "x_second_radial_deriv", "x_magnetic_anomaly",
             "x_magnetic_blockstd", "x_magnetic_is_infilled"]
IBCSO = ["x_bathymetry_depth", "x_bathymetry_depth_blockstd"]
BEDMACHINE = ["x_nasa_bedmachine_bed", "x_nasa_bedmachine_bed_blockstd",
              "x_nasa_ice_thickness", "x_nasa_bed_error",
              "x_nasa_frac_ocean", "x_nasa_frac_floating_ice"]
SPEED = ["x_nasa_ice_speed"]


def geographic_blocks(xs, ys, block_km, n_folds, seed):
    lon, lat = xy_to_lonlat(np.asarray(xs), np.asarray(ys))
    bx = np.floor((np.asarray(lon) + 180.0) / BLOCK_DEG).astype(int)
    by = np.floor((np.asarray(lat) + 90.0) / BLOCK_DEG).astype(int)
    bid = bx * 1000 + by
    uniq = np.unique(bid)
    perm = np.random.default_rng(seed).permutation(uniq.size)
    fold_of_block = {int(b): int(perm[i] % n_folds) for i, b in enumerate(uniq)}
    return np.array([fold_of_block[int(b)] for b in bid]), int(uniq.size)


def subset(ds, rows, cols):
    idx = [ds.feature_names.index(c) for c in cols]
    return ml.Dataset(X=ds.X[rows][:, idx], y=ds.y[rows], xs=ds.xs[rows],
                      ys=ds.ys[rows], feature_names=list(cols),
                      label_name=ds.label_name,
                      label_units_declared=ds.label_units_declared,
                      notes=list(ds.notes), grid_summaries=ds.grid_summaries)


def calibration_tables(sub, res, frac_floating):
    o = res["_oof"]
    y, lo, hi, fold = sub.y, o["lo"], o["hi"], o["fold"]
    pred = o["pred"][o["best_model"]]
    ok = np.isfinite(lo) & np.isfinite(hi) & np.isfinite(pred)
    lo_s, hi_s = np.minimum(lo, hi), np.maximum(lo, hi)
    inside = (y >= lo_s) & (y <= hi_s)

    def cov(mask):
        m = mask & ok
        if m.sum() == 0:
            return None
        return {"n": int(m.sum()), "coverage": round(float(inside[m].mean()), 4),
                "below_band": round(float((y[m] < lo_s[m]).mean()), 4),
                "above_band": round(float((y[m] > hi_s[m]).mean()), 4),
                "median_width_m": round(float(np.median(hi_s[m] - lo_s[m])), 1)}

    t1, t2 = np.percentile(y[ok], [100 / 3, 200 / 3])
    out = {
        "nominal": 0.90,
        "overall": cov(np.ones_like(ok)),
        "by_fold": {str(int(f)): cov(fold == f) for f in np.unique(fold)},
        "by_label_tercile": {
            f"thin (< {t1:.0f} m)": cov(y < t1),
            f"mid ({t1:.0f}-{t2:.0f} m)": cov((y >= t1) & (y < t2)),
            f"thick (>= {t2:.0f} m)": cov(y >= t2),
        },
    }
    if frac_floating is not None:
        out["by_surface"] = {
            "open ocean (floating-ice fraction < 0.5)": cov(frac_floating < 0.5),
            "under ice shelf (floating-ice fraction >= 0.5)": cov(frac_floating >= 0.5),
        }
    # reliability of the point prediction: mean observed vs mean predicted
    dec = np.percentile(pred[ok], np.linspace(0, 100, 11))
    rel = []
    for a, b in zip(dec[:-1], dec[1:]):
        m = ok & (pred >= a) & (pred <= b)
        if m.sum():
            rel.append({"pred_range_m": [round(float(a)), round(float(b))],
                        "n": int(m.sum()),
                        "mean_pred_m": round(float(pred[m].mean()), 1),
                        "mean_obs_m": round(float(y[m].mean()), 1),
                        "bias_m": round(float((pred[m] - y[m]).mean()), 1)})
    out["reliability_by_prediction_decile"] = {"model": o["best_model"], "rows": rel}
    return out


def run(ds_all, rows, cols, name, args, notes_extra=None, floating=None, bins=1):
    sub = subset(ds_all, rows, cols)
    t0 = time.time()
    res = ml.train_and_validate(sub, block_km=args.block_km, buffer_km=args.buffer_km,
                                n_folds=args.folds, return_oof=True,
                                conformal_bins=bins)
    if res.get("status") != "ok":
        return {"name": name, "status": res.get("status"), "detail": res}
    calib = calibration_tables(sub, res, floating[rows] if floating is not None else None)
    res.pop("_oof")
    keep = ("metrics_out_of_fold", "best_model", "best_baseline", "skill_scores",
            "gates", "hypothesis_supported", "verdict",
            "permutation_importance_mae_m", "prediction_interval", "validation",
            "label", "folds")
    out = {"name": name, "status": "ok", "features": cols, "n_samples": len(sub),
           "seconds": round(time.time() - t0, 1), **{k: res[k] for k in keep}}
    out["calibration"] = calib
    if notes_extra:
        out["notes"] = notes_extra
    m = res["metrics_out_of_fold"]
    print(f"  {name:<44} n={len(sub):>6}  best={res['best_model']:<22} "
          f"MAE={m[res['best_model']]['mae']:.0f}  kNN={m['baseline_spatial_knn']['mae']:.0f}  "
          f"bathy={m['baseline_bathy_only']['mae'] if m['baseline_bathy_only']['n'] else float('nan'):.0f}  "
          f"cov90={calib['overall']['coverage'] if calib['overall'] else 'n/a'}  "
          f"({out['seconds']} s)", flush=True)
    return out


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-root", default=str(DATA_HOME / "geophysics"))
    ap.add_argument("--label-units", choices=["m", "km"], required=True)
    ap.add_argument("--max-points", type=int, default=30000)
    ap.add_argument("--block-km", type=float, default=150.0,
                    help="unused by the 2 deg geographic blocks; kept for the API")
    ap.add_argument("--buffer-km", type=float, default=50.0)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--min-tier-samples", type=int, default=500)
    ap.add_argument("--out", default=str(DATA_HOME / "derived" / "geophysics" /
                                          "khalifa-ml-nasa-calibrated"))
    args = ap.parse_args()

    cat_text = Path(sys.modules["app.services.geophysics_catalog"].__file__).read_text(encoding="utf-8")
    if EXCLUDED_DOI in cat_text:
        raise SystemExit(f"{EXCLUDED_DOI} is referenced by the catalogue; remove it first")
    ml.spatial_blocks = geographic_blocks

    print("building dataset (labels + every predictor, no imputation yet) ...", flush=True)
    # One build per tier. The label cells are subsampled with the same seed
    # BEFORE the no-imputation row drop, so tier B cells are a subset of tier
    # A cells and tier C a subset of B.
    tiers = {}
    ds_a = ml.build_dataset(args.data_root, label_units=args.label_units,
                            max_points=args.max_points)
    tiers["A"] = ds_a
    ds_b = ml.build_dataset(args.data_root, label_units=args.label_units,
                            max_points=args.max_points, nasa_predictors=("bedmachine",))
    tiers["B"] = ds_b
    try:
        ds_c = ml.build_dataset(args.data_root, label_units=args.label_units,
                                max_points=args.max_points,
                                nasa_predictors=("bedmachine", "measures"))
        tiers["C"] = ds_c
    except ml.FeatureBuildError as exc:
        tiers["C"] = None
        print(f"  tier C (ice velocity) not buildable: {exc}")

    for need in POTENTIAL + IBCSO:
        if need not in ds_a.feature_names:
            raise SystemExit(f"predictor {need} missing -- check downloads and "
                             f"build_ku_derived_predictors.py")

    experiments = []
    print("tier A: potential fields + IBCSO, all label cells where both exist", flush=True)
    rows = np.ones(len(ds_a), bool)
    experiments.append(run(ds_a, rows, POTENTIAL, "A1 potential fields only", args))
    experiments.append(run(ds_a, rows, POTENTIAL + IBCSO,
                           "A2 potential fields + IBCSO bathymetry", args))
    experiments.append(run(ds_a, rows, IBCSO, "A3 IBCSO bathymetry only (RF/GB)", args))
    experiments.append(run(ds_a, rows, POTENTIAL + IBCSO,
                           "A2m A2 with Mondrian interval (3 bins)", args, bins=3))

    fl = None
    if "x_nasa_frac_floating_ice" in ds_b.feature_names:
        fl = ds_b.X[:, ds_b.feature_names.index("x_nasa_frac_floating_ice")]
    print("tier B: inside the BedMachine v4 grid (same cells for both runs)", flush=True)
    rows = np.ones(len(ds_b), bool)
    experiments.append(run(ds_b, rows, POTENTIAL + IBCSO,
                           "B1 potential fields + IBCSO (BedMachine cells)", args, floating=fl))
    experiments.append(run(ds_b, rows, POTENTIAL + IBCSO + BEDMACHINE,
                           "B2 + NASA BedMachine v4", args, floating=fl))
    experiments.append(run(ds_b, rows, IBCSO + BEDMACHINE,
                           "B3 bathymetry + BedMachine, no potential fields", args, floating=fl))
    experiments.append(run(ds_b, rows, POTENTIAL + IBCSO + BEDMACHINE,
                           "B2m B2 with Mondrian interval (3 bins)", args, floating=fl, bins=3))

    ds_c = tiers["C"]
    if ds_c is not None and len(ds_c) >= args.min_tier_samples:
        print("tier C: ice-velocity cells (under ice shelves)", flush=True)
        rows = np.ones(len(ds_c), bool)
        flc = ds_c.X[:, ds_c.feature_names.index("x_nasa_frac_floating_ice")]
        experiments.append(run(ds_c, rows, POTENTIAL + IBCSO + BEDMACHINE,
                               "C1 B2 features (ice-velocity cells)", args, floating=flc))
        experiments.append(run(ds_c, rows, POTENTIAL + IBCSO + BEDMACHINE + SPEED,
                               "C2 + NASA MEaSUREs ice speed", args, floating=flc))
    else:
        n = 0 if ds_c is None else len(ds_c)
        experiments.append({"name": "C ice velocity", "status": "not_run",
                            "reason": f"only {n} sampled label cells have ice velocity "
                                      f"(< {args.min_tier_samples}); the labels are marine"})

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_p = Path(args.data_root) / "derived_predictors_manifest.json"
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generator": "scripts/run_ku_nasa_calibration.py",
        "synthetic_fixtures": False,
        "question": ("Can gravity (AntGG2021), magnetics (ADMAP-2), bathymetry "
                     "(IBCSO v2) and NASA MEaSUREs grids (BedMachine v4, ice "
                     "velocity) predict Antarctic margin sediment thickness "
                     "(Lindeque et al. 2016) better than water depth alone and "
                     "better than spatial interpolation?"),
        "label": {"doi": "10.1594/PANGAEA.864906", "units_declared": args.label_units,
                  "file": "sedthick_total_v2_5km_epsg3031.nc"},
        "validation_scheme": {"blocks": f"{BLOCK_DEG} x {BLOCK_DEG} deg geographic",
                              "buffer_km": args.buffer_km, "folds": args.folds,
                              "max_points": args.max_points, "seed": 20261031,
                              "excluded_doi": EXCLUDED_DOI},
        "tiers": {"A": len(ds_a), "B": len(ds_b),
                  "C": (len(ds_c) if ds_c is not None else 0)},
        "data_notes": {"A": ds_a.notes, "B": ds_b.notes},
        "derived_predictors_manifest_sha256": (sha256(manifest_p) if manifest_p.exists() else None),
        "catalogue": catalogue_report(),
        "experiments": experiments,
    }
    p = out_dir / "khalifa_calibration.json"
    p.write_text(json.dumps(report, indent=2, ensure_ascii=False, default=float), encoding="utf-8")
    print(f"report -> {p}  sha256 {sha256(p)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
