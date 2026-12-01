"""Publish the real KU sediment-thickness validation (spatial block CV) for the web inspector.

Input: the run in C:/AMOH/data/derived/geophysics/khalifa-ml-cpu (``synthetic_fixtures: false``),
labels from Lindeque et al. 2016 (doi:10.1594/PANGAEA.864906). The older
derived/geophysics/khalifa_data.js is a synthetic-fixture run and is rejected here.
"""
import argparse
import hashlib
import json
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public/data/science"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, default=Path("C:/AMOH/data/derived/geophysics/khalifa-ml-cpu-2deg"))
    parser.add_argument("--block-deg", type=float, default=2.0,
                        help="Geographic block size used by scripts/run_ku_block_cv_2deg.py (0 = projected km blocks)")
    parser.add_argument("--compare", type=Path, default=Path("C:/AMOH/data/derived/geophysics/khalifa-ml-cpu"),
                        help="Earlier 150 km projected-block run, kept as a sensitivity check")
    args = parser.parse_args()
    run = args.run
    summary = json.loads((run / "khalifa_summary.json").read_bytes())
    if summary.get("synthetic_fixtures") is not False:
        raise SystemExit("Refusing a synthetic-fixture run")
    result = summary["result"]
    metrics = {name: {k: (round(v, 2) if isinstance(v, float) else v) for k, v in m.items()}
               for name, m in result["metrics_out_of_fold"].items() if m.get("n")}
    points = []
    for f in json.loads((run / "sediment_thickness_prediction_wgs84.geojson").read_bytes())["features"]:
        lon, lat = f["geometry"]["coordinates"][:2]
        p = f["properties"]
        points.append([round(lon, 4), round(lat, 4), p["observed_m"], p["predicted_m"], p["lo_m"], p["hi_m"]])
    labels = [s for s in summary["catalogue"]["sources"] if s["role"] == "label"]
    doc = {
        "kind": "ku_sediment_thickness_validation",
        "generated_at": result["generated_at"],
        "status": "validated_against_compiled_reference",
        "label": {"name": result["label"]["name"], "units": "m",
                  "sources": [{"doi": s["doi"], "title": s["title"]} for s in labels]},
        "scheme": {"name": result["validation"]["scheme"],
                   "blocks": f"{args.block_deg:g}° × {args.block_deg:g}° (lon/lat)" if args.block_deg else f"{result['validation']['block_km']:g} km",
                   "block_km": None if args.block_deg else result["validation"]["block_km"],
                   "excluded_doi": "10.1594/PANGAEA.869912",
                   "buffer_km": result["validation"]["buffer_km"], "folds": result["validation"]["n_folds_used"],
                   "samples": result["validation"]["n_samples"], "spatial_blocks": result["validation"]["n_spatial_blocks"]},
        "features": result["features"],
        "metrics_out_of_fold": metrics,
        "best_model": result["best_model"],
        "best_baseline": result["best_baseline"],
        "hypothesis_supported": result["hypothesis_supported"],
        "verdict_es": ("El mejor modelo (random forest) obtiene MAE ≈ {mae:.0f} m, RMSE ≈ {rmse:.0f} m y sesgo ≈ {bias:.1f} m "
                       "frente al grid compilado, pero NO supera la interpolación espacial k-NN (MAE ≈ {kmae:.0f} m). "
                       "La gravimetría y la magnetometría todavía no aportan habilidad sobre la proximidad a líneas sísmicas.").format(
            mae=metrics[result["best_model"]]["mae"], rmse=metrics[result["best_model"]]["rmse"],
            bias=metrics[result["best_model"]]["bias"], kmae=metrics["baseline_spatial_knn"]["mae"]),
        "caveats": result["caveats"],
        "prediction_interval": result["prediction_interval"],
        "control": "Cada punto es una celda de 5 km con espesor del grid compilado (interpolación de interpretación sísmica), no un pick sísmico directo.",
        "independent_controls_note": ("Los testigos PANGAEA miden metros de penetración superficial, no kilómetros de espesor "
                                      "sedimentario hasta el basamento: no sirven como etiqueta independiente."),
        "columns": ["lon", "lat", "observed_m", "predicted_m", "lo_m", "hi_m"],
        "points": points,
    }
    if args.compare.is_dir():
        earlier = json.loads((args.compare / "khalifa_summary.json").read_bytes())["result"]
        doc["sensitivity"] = {"blocks": f"{earlier['validation']['block_km']:g} km (EPSG:3031)",
            "metrics_out_of_fold": {k: {m: (round(v, 2) if isinstance(v, float) else v) for m, v in vals.items()}
                                    for k, vals in earlier["metrics_out_of_fold"].items() if vals.get("n")}}
    payload = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    target = PUBLIC / "ku_validation.json"
    target.write_bytes(payload)
    print(target, len(points), len(payload), hashlib.sha256(payload).hexdigest())


if __name__ == "__main__":
    main()
