#!/usr/bin/env python3
"""Publish the IBM Quantum results as one map layer for every OLEA map.

    python scripts/build_quantum_map_layers.py \\
        --run research/quantum_kernel --run research/quantum_kernel/run_52878206279

Reads ``layers_qpu.geojson`` and ``results_qpu.json`` of each real-QPU run (written by
``scripts/run_quantum_kernel.py``); when a dataset appears in more than one run, the run with more
shots per circuit wins. Writes ``apps/web/public/data/science/quantum_kernel_layers.geojson``: one
point per sample with what was observed, what the quantum-kernel model and the classical RBF model
predicted out of fold, and who got it right. It then records its size and SHA-256 in
``science/scientific_products.json``. Nothing here is made up: every value comes from the run files.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SCIENCE = REPO / "apps" / "web" / "public" / "data" / "science"
OUT = SCIENCE / "quantum_kernel_layers.geojson"
REGISTRY = SCIENCE / "scientific_products.json"

SECTOR = {  # dataset -> (sector, question in plain words)
    "seaice_navigation": ("Navegación", "¿Hay hielo marino aquí, solo con datos de la atmósfera (ERA5)?"),
    "gfw_ais_gaps": ("Seguridad marítima", "¿Este evento GFW es una pausa de señal AIS o otro evento?"),
    "fauna_conservation": ("Conservación", "¿Este registro OBIS/GBIF es de pingüinos o de otra fauna?"),
    "krill_fisheries": ("Pesca", "Densidad de krill en lances de alta densidad (log10 ind/m²)"),
    "field4d": ("Ciencia de campo 4D", "Densidad de microfitoplancton (log10 células/L) por lugar, profundidad y fecha"),
    "field5d": ("Ciencia de campo 5D", "Densidad de microfitoplancton con la temperatura como quinta dimensión"),
}


def who(task: str, observed: float, quantum: float, classical: float) -> str:
    if task == "classification":
        q, c = round(quantum) == round(observed), round(classical) == round(observed)
    else:  # the model closer to the observation, by 0.05 log10 at least
        dq, dc = abs(quantum - observed), abs(classical - observed)
        if abs(dq - dc) < 0.05:
            q = c = dq <= 0.3
        else:
            q, c = dq < dc, dc < dq
    return {(True, True): "ambos", (True, False): "solo_cuantico", (False, True): "solo_clasico"}.get((q, c), "ninguno")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run", type=Path, action="append", required=True, help="folder of a real-QPU run")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--no-register", action="store_true")
    a = ap.parse_args(argv)

    best: dict[str, tuple[int, dict, list]] = {}
    for folder in a.run:
        res = json.loads((folder / "results_qpu.json").read_text(encoding="utf-8"))
        layer = json.loads((folder / "layers_qpu.geojson").read_text(encoding="utf-8"))
        shots, run = int(res["run"].get("shots") or 0), res["run"]
        for name in res["results"]:
            if name not in SECTOR:
                continue
            feats = [f for f in layer["features"] if f["properties"]["dataset"] == name]
            if feats and (name not in best or shots > best[name][0]):
                best[name] = (shots, {"device": run.get("device"), "job_id": run.get("job_id"), "shots": shots,
                                      "metrics": {k: res["results"][name][k] for k in ("classical_rbf", "quantum_kernel")}}, feats)

    features, runs = [], {}
    for name, (shots, run, feats) in sorted(best.items()):
        sector, question = SECTOR[name]
        runs[name] = {"sector": sector, "question": question, **run}
        for f in feats:
            p = f["properties"]
            task, obs, q, c = p["task"], float(p["observed"]), float(p["quantum"]), float(p["classical"])
            props = {"capa": name, "sector": sector, "pregunta": question, "tarea": task,
                     "observado": round(obs, 4), "cuantico": round(q, 4), "clasico": round(c, 4),
                     "acierta": who(task, obs, q, c), "equipo": run["device"], "job": run["job_id"], "disparos": shots,
                     "nombre": f"{sector}: {'acierta solo el cuántico' if who(task, obs, q, c) == 'solo_cuantico' else 'cuántico vs clásico'}"}
            props.update({f"x_{k}": v for k, v in p["features"].items() if k not in ("latitude", "longitude")})
            features.append({"type": "Feature", "geometry": f["geometry"], "properties": props})

    doc = {"type": "FeatureCollection",
           "metadata": {"title": "Núcleo cuántico OLEA en IBM Quantum: predicciones por punto",
                        "method": "SVM / kernel ridge con núcleo de fidelidad ZZ (un qubit por variable) frente a RBF clásico; "
                                  "predicciones fuera de pliegue (validación cruzada)",
                        "note": "Experimento: el mapa sigue con su camino clásico. 'acierta' dice qué modelo acertó en cada punto.",
                        "runs": runs},
           "features": features}
    a.out.parent.mkdir(parents=True, exist_ok=True)
    raw = (json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")
    a.out.write_bytes(raw)
    print(f"{a.out}: {len(features)} points, {len(raw)} bytes")
    if not a.no_register:
        reg = json.loads(REGISTRY.read_text(encoding="utf-8"))
        reg[a.out.name] = {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
        REGISTRY.write_text(json.dumps(reg, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"registered in {REGISTRY.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
