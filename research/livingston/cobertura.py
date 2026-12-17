"""Ejecuta solo la comprobación de cobertura de Livingston."""

import argparse
from pathlib import Path

from catalogos import guardar_json, obtener
from escenas import diagnostico
from figuras import figura
from informe import informe


def ejecutar(root, offline=None):
    folder, config, manifest, results = obtener(root, offline)
    summary = diagnostico(config, results)
    guardar_json(folder / "diagnostico.json", summary)
    (folder / "semanas.svg").write_text(figura(summary["veranos"]), encoding="utf-8", newline="\n")
    report = folder / "informe.html"
    report.write_text(informe(config, manifest, summary), encoding="utf-8", newline="\n")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True, help="Directorio local de datos")
    parser.add_argument("--offline", help="Nombre UTC de la ejecución guardada")
    args = parser.parse_args()
    try:
        print(ejecutar(args.data, args.offline))
        print("Informe generado. Coincidencia AIS/SAR indeterminada. Comparación detenida.")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, f"No se pudo verificar la cobertura. {exc}\n")
