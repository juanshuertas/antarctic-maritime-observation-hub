#!/usr/bin/env python3
"""One command: check data -> decide units -> train -> export -> summary.

    python scripts/run_khalifa_pipeline.py                 # auto units
    python scripts/run_khalifa_pipeline.py --label-units km
    python scripts/run_khalifa_pipeline.py --label-units m --forest-backend cuml
    python scripts/run_khalifa_pipeline.py --fixtures /tmp/fx_signal

Writes two things, both of which the static GitHub Pages view reads so it
works with no backend and no network:

    data/derived/geophysics/khalifa_summary.json
    data/derived/geophysics/sediment_thickness_prediction.geojson

"Auto units" is not the code guessing. ``inspect_label_units`` reports which
unit is physically consistent, and the run proceeds ONLY if exactly one is.
If both or neither are, it stops and tells a human to read the paper.
"""
from __future__ import annotations

import argparse
import json
import os
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
# Raw data live outside the repo (AGENTS.md); override with OLEA_DATA.
DATA_HOME = Path(os.environ.get("OLEA_DATA", "C:/AMOH/data"))
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.services import geophysics_catalog as cat          # noqa: E402
from app.services.geophysics_ml import (                     # noqa: E402
    build_dataset, train_and_validate, export_prediction_grid,
    export_map_layer, inspect_label_units, FeatureBuildError, CudaForestUnavailable,
    HAVE_SKLEARN)
from app.services.polar_stereographic import self_test as proj_self_test
from app.services.netcdf_grid import available_backends      # noqa: E402

LABEL_KEY = "lindeque2016_sedthick"
LABEL_FILE = "sedthick_total_v2_5km_epsg3031.nc"


def json_report(value):
    """Use JSON null for metrics without a finite value."""
    if isinstance(value, dict):
        return {key: json_report(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_report(item) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-root", default=str(DATA_HOME / "geophysics"))
    ap.add_argument("--fixtures", default=None,
                    help="use a synthetic fixture dir instead (testing only)")
    ap.add_argument("--label-units", choices=["m", "km"], default=None)
    ap.add_argument("--forest-backend", choices=["cpu", "cuml"], default="cpu",
                    help="train the random forest with scikit-learn or NVIDIA cuML")
    ap.add_argument("--block-km", type=float, default=150.0)
    ap.add_argument("--buffer-km", type=float, default=50.0)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--max-points", type=int, default=None)
    ap.add_argument("--out", default=str(DATA_HOME / "derived" /
                                        "geophysics"))
    args = ap.parse_args()

    root = Path(args.fixtures or args.data_root)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    synthetic = args.fixtures is not None

    def say(s=""):
        print(s, flush=True)

    say("=" * 70)
    say("OLEA x Khalifa -- sediment thickness pipeline")
    say(f"catalogue verified {cat.CATALOGUE_VERIFIED_ON}")
    say(f"data root: {root}")
    say(f"netcdf backends: {available_backends()}  sklearn: {HAVE_SKLEARN}")
    if synthetic:
        say("*** SYNTHETIC FIXTURES -- results are NOT science ***")
    say("=" * 70)

    lpath = root / LABEL_KEY / LABEL_FILE
    if not lpath.exists():
        say(f"\nFAIL: label grid missing: {lpath}")
        say("Run first:")
        say("  python scripts/download_geophysics.py --role label --role feature")
        return 2

    # ---- step 1: units -------------------------------------------------
    say("\n[1/4] label units")
    ins = inspect_label_units(root, LABEL_KEY, LABEL_FILE)
    ok_units = ins.get("units_consistent_with_physics", [])
    say(f"  raw range: {ins['grid']['value_min']:.4f} .. "
        f"{ins['grid']['value_max']:.4f}")
    say(f"  physically consistent unit(s): {ok_units}")
    units = args.label_units
    if units is None:
        if len(ok_units) == 1:
            units = ok_units[0]
            say(f"  -> using '{units}' (the only consistent reading)")
        else:
            say("\nFAIL: cannot determine units automatically.")
            say(f"  {ins['note_on_ambiguity']}")
            say(f"  {ins['published_cross_check']}")
            say("  Re-run with --label-units m|km once a human has decided.")
            return 3
    else:
        say(f"  -> using '{units}' (given on the command line)")
        if ok_units and units not in ok_units:
            say(f"  WARNING: '{units}' is NOT in {ok_units}; expect a refusal")

    # ---- step 2: dataset ----------------------------------------------
    say("\n[2/4] build dataset")
    try:
        ds = build_dataset(root, label_key=LABEL_KEY, label_file=LABEL_FILE,
                           label_units=units, max_points=args.max_points)
    except cat.CircularityError as exc:
        say(f"\nFAIL (circularity guard): {exc}")
        return 4
    except FeatureBuildError as exc:
        say(f"\nFAIL: {exc}")
        return 5
    say(f"  samples: {len(ds)}")
    say(f"  features: {ds.feature_names}")
    say(f"  y: {ds.y.min():.0f} .. {ds.y.max():.0f} m "
        f"(mean {ds.y.mean():.0f})")
    for n in ds.notes:
        say(f"  note: {n}")

    # ---- step 3: validate ---------------------------------------------
    say("\n[3/4] spatial block CV (blocked + buffered)")
    try:
        res = train_and_validate(ds, block_km=args.block_km,
                                 buffer_km=args.buffer_km, n_folds=args.folds,
                                 forest_backend=args.forest_backend)
    except CudaForestUnavailable as exc:
        say(f"  FAIL: {exc}")
        return 8
    if res.get("status") != "ok":
        say(f"\nFAIL: {res.get('status')}: {res.get('message')}")
        (out_dir / "khalifa_summary.json").write_text(
            json.dumps({"status": res.get("status"), "detail": res},
                       indent=2), encoding="utf-8")
        return 6
    v = res["validation"]
    if res["cuda_forest_runtime"]:
        runtime = res["cuda_forest_runtime"]
        say(f"  trained random forest with {runtime['library']} "
            f"{runtime['version']} on {runtime['device']}")
    say(f"  blocks {v['n_spatial_blocks']} | folds {v['n_folds_used']} | "
        f"train cells dropped to buffer "
        f"{v['total_train_cells_dropped_to_buffer']}")
    say(f"  {'model/baseline':26s} {'MAE m':>9s} {'RMSE m':>9s} {'R2':>7s}")
    for k, m in res["metrics_out_of_fold"].items():
        say(f"  {k:26s} {m['mae']:9.1f} {m['rmse']:9.1f} {m['r2']:7.3f}")
    say(f"  skills: " + ", ".join(
        f"{k.replace('baseline_','')}={'n/a' if s is None else f'{s*100:+.1f}%'}"
        for k, s in res["skill_scores"].items()))
    say(f"  gates: {res['gates']}")
    say(f"\n  VERDICT: {res['verdict']}")
    if res["permutation_importance_mae_m"]:
        say("\n  permutation importance (m of MAE added when shuffled):")
        for k, val in res["permutation_importance_mae_m"].items():
            say(f"    {k:28s} {val:+9.1f}")

    # ---- step 4: export -----------------------------------------------
    say("\n[4/4] export")
    gj = out_dir / "sediment_thickness_prediction.geojson"
    exp = export_prediction_grid(ds, res, gj, stride=2)
    say(f"  EPSG:3031 (para GIS): {exp['path']}  ({exp['n_points']} pts, "
        f"{exp['bytes']/1e6:.2f} MB)")

    # The observatory map needs lon/lat. Verify the reprojection BEFORE
    # using it: a silently wrong polar stereographic inverse puts every
    # point in the wrong hemisphere and still produces a plausible map.
    say("  verificando reproyección EPSG:3031 -> WGS84 ...")
    if not proj_self_test(verbose=False):
        say("  FAIL: el autotest de reproyección no pasó; NO se escribe la "
            "capa del mapa. Corre "
            "services/backend/app/services/polar_stereographic.py para ver cuál "
            "control falla.")
        return 7
    say("    autotest OK (polo, paralelo estándar, eje +X, ida y vuelta)")
    # Keep exploratory runs separate from the published synthetic demo.
    map_gj = out_dir / "sediment_thickness_prediction_wgs84.geojson"
    mexp = export_map_layer(ds, res, map_gj, stride=2)
    say(f"  WGS84 (para el mapa): {mexp['path']}  ({mexp['n_points']} pts, "
        f"{mexp['bytes']/1e6:.2f} MB)")
    say(f"    lon {mexp['lon_range'][0]:.1f}..{mexp['lon_range'][1]:.1f}  "
        f"lat {mexp['lat_range'][0]:.1f}..{mexp['lat_range'][1]:.1f}")

    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "synthetic_fixtures": synthetic,
        "data_disclaimer": ("RESULTS FROM SYNTHETIC FIXTURES -- not science"
                            if synthetic else
                            "results from downloaded published datasets"),
        "catalogue": cat.catalogue_report(),
        "label_units_inspection": ins,
        "label_units_used": units,
        "run_parameters": {"block_km": args.block_km,
                           "buffer_km": args.buffer_km,
                           "n_folds": args.folds,
                           "max_points": args.max_points,
                           "forest_backend": args.forest_backend},
        "result": res,
        "export": exp,
        "export_map_layer": mexp,
    }
    spath = out_dir / "khalifa_summary.json"
    report = json.dumps(json_report(summary), indent=2, default=str, allow_nan=False)
    spath.write_text(report + "\n", encoding="utf-8")
    say(f"  {spath}  ({spath.stat().st_size/1e6:.2f} MB)")

    # Also emit a JS shim. Browsers refuse fetch() of a local file over
    # file://, so opening the page by double-clicking it would show nothing
    # at all without this. The page tries fetch first and falls back to the
    # shim, which means it works from GitHub Pages AND from a bare folder
    # on a ship with no web server.
    jpath = out_dir / "khalifa_data.js"
    jpath.write_text(
        "/* generated by scripts/run_khalifa_pipeline.py -- do not edit */\n"
        "window.KHALIFA_DATA = " + report + ";\n", encoding="utf-8")
    say(f"  {jpath}  ({jpath.stat().st_size/1e6:.2f} MB)")
    say("\nPágina: pages/khalifa/index.html")
    say(f"Mapa exploratorio (WGS84): {map_gj}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
