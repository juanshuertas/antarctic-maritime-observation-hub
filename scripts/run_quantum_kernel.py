#!/usr/bin/env python3
"""Run OLEA's quantum-kernel processing on a simulator or on IBM Quantum.

    python scripts/run_quantum_kernel.py                                   # exact, free (default)
    python scripts/run_quantum_kernel.py --backend fake --shots 256        # IBM noise model, free
    python scripts/run_quantum_kernel.py --backend qpu --dry-run           # plan only, nothing sent
    IBM_QUANTUM_TOKEN=... IBM_QUANTUM_INSTANCE=crn:... \\
        python scripts/run_quantum_kernel.py --backend qpu                 # real QPU, one job
    python scripts/run_quantum_kernel.py --csv export.csv --columns lat,lon,depth_m,t_days,temp_c \\
        --target value --task regression --datasets none                  # a 4D/5D map export

On --backend qpu the shots are chosen to fill the budget (default: the instance's remaining
allocation minus a safety margin, at most 540 s), and the job is not sent if it would not fit.
The token is read from the environment only and is never printed or written.
See services/backend/app/ocean/quantum_kernel.py and docs/OLEA_QUANTUM_KERNEL.md.
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.ocean import quantum_kernel as qk  # noqa: E402


def write_outputs(out: dict, folder: Path, backend: str) -> None:
    """Results for the maps:
    * results_<backend>.json: metrics per dataset (quantum vs classical vs baseline) and the run log;
    * layers_<backend>.geojson: one point per sample with its observed value and the out-of-fold
      quantum and classical predictions, ready for the polar, One Ocean and 3D/4D/5D maps;
    * kernels_<backend>.npz: every kernel matrix with its angles and targets, to reuse without
      spending QPU time again (e.g. new models on the same quantum kernel);
    * SUMMARY_<backend>.md: a readable table."""
    import numpy as np

    kernels = out.pop("_kernels", {})
    points = out.pop("points", [])
    (folder / f"results_{backend}.json").write_text(json.dumps(out, indent=1, default=str) + "\n", encoding="utf-8")
    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(p["lon"], 5), round(p["lat"], 5)]},
              "properties": {k: v for k, v in p.items() if k not in ("lat", "lon")}} for p in points]
    meta = {"generated_utc": out.get("generated_utc"), "backend": backend, "device": out["run"].get("device"),
            "job_id": out["run"].get("job_id"), "note": "Out-of-fold predictions; experiment, not a published product."}
    (folder / f"layers_{backend}.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "metadata": meta, "features": feats}, ensure_ascii=False) + "\n",
        encoding="utf-8")
    arrays = {}
    for name, d in kernels.items():
        for key, value in d.items():
            arrays[f"{name}__{key}"] = np.asarray(value)
    np.savez_compressed(folder / f"kernels_{backend}.npz", **arrays)
    lines = [f"# Núcleo cuántico OLEA — {backend}", "", f"Equipo: {meta['device'] or backend}. Job: {meta['job_id'] or '-'}.",
             f"Disparos: {out['run'].get('shots', '-')}. Circuitos: {out['run'].get('kernel_circuits')}.", "",
             "| Conjunto | Tarea | Puntos | Clásico RBF | Cuántico |", "|---|---|---|---|---|"]
    for name, r in out.get("results", {}).items():
        key = "balanced_accuracy" if r["task"] == "classification" else "rmse_log10"
        lines.append(f"| {name} | {r['task']} | {r['points']} | {r['classical_rbf'].get(key)} | {r['quantum_kernel'].get(key)} |")
    lines += ["", "Clasificación: exactitud balanceada (más alto es mejor). Regresión: RMSE log10 (más bajo es mejor)."]
    (folder / f"SUMMARY_{backend}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote results, layers, kernels and summary to {folder}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--backend", choices=["statevector", "fake", "qpu"], default="statevector")
    ap.add_argument("--datasets", default=",".join(qk.DATASETS),
                    help="comma list of %s, or 'none'" % ",".join(qk.DATASETS))
    ap.add_argument("--gfw", type=Path, help="gfw_events.geojson from collect_gfw_events.py: AIS gaps vs other events (5D)")
    ap.add_argument("--csv", type=Path, help="extra dataset: a CSV exported from the map")
    ap.add_argument("--columns", help="feature columns of --csv (2-8, one qubit each)")
    ap.add_argument("--target", help="target column of --csv")
    ap.add_argument("--task", choices=["classification", "regression"], default="regression")
    ap.add_argument("--group", help="optional group column of --csv for grouped CV")
    ap.add_argument("--shots", type=int, help="shots per circuit (default: fill the budget on qpu, 1024 on fake)")
    ap.add_argument("--qpu-seconds-budget", type=float, default=qk.QPU_SECONDS_BUDGET_MAX)
    ap.add_argument("--qpu-backend", help="IBM QPU name (default: least busy)")
    ap.add_argument("--dry-run", action="store_true", help="with --backend qpu: plan only, send nothing")
    ap.add_argument("--retrieve", metavar="JOB_ID", help="with --backend qpu: rebuild results from a finished job (no new QPU time)")
    ap.add_argument("--no-tune", action="store_true", help="skip the free bandwidth tuning on the exact kernel")
    ap.add_argument("--out", type=Path, default=REPO / "research" / "quantum_kernel")
    args = ap.parse_args(argv)

    names = [] if args.datasets.strip() in ("", "none") else [n.strip() for n in args.datasets.split(",")]
    unknown = [n for n in names if n not in qk.DATASETS]
    if unknown:
        ap.error(f"unknown datasets: {unknown}")
    datasets = [qk.DATASETS[n]() for n in names]
    if args.gfw:
        if args.gfw.is_file():
            try:
                datasets.append(qk.load_gfw(args.gfw))
            except ValueError as exc:
                print(f"Skipping GFW events: {exc}")
        else:
            print(f"Skipping GFW events: {args.gfw} not found")
    if args.csv:
        if not args.columns or not args.target:
            ap.error("--csv needs --columns and --target")
        datasets.append(qk.load_csv(args.csv, [c.strip() for c in args.columns.split(",")], args.target,
                                    args.task, args.group, name=args.csv.stem))
    if not datasets:
        ap.error("no dataset selected")

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        out = qk.run(datasets, backend=args.backend, shots=args.shots,
                     qpu_seconds_budget=args.qpu_seconds_budget, qpu_name=args.qpu_backend,
                     dry_run=args.dry_run, tune_first=not args.no_tune, retrieve_job=args.retrieve)

    args.out.mkdir(parents=True, exist_ok=True)
    if out.get("dry_run"):
        (args.out / "plan.json").write_text(json.dumps(out, indent=1, default=str) + "\n", encoding="utf-8")
        print(f"Wrote {args.out / 'plan.json'}")
        return 0
    write_outputs(out, args.out, args.backend)
    for ds_name, res in out.get("results", {}).items():
        q, c = res["quantum_kernel"], res["classical_rbf"]
        print(f"{ds_name}: quantum {q} | classical {c}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
