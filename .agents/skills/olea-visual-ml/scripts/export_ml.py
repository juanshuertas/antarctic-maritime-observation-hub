import argparse
import csv
from datetime import date
from pathlib import Path

REQUIRED = (
    "url", "medio_id", "revision_visual", "evidencia_visual", "etiquetas",
    "fecha_observacion", "origen_fecha", "lugar", "precision_espacial",
    "fuente_lugar", "permiso_ml", "fuente_permiso", "archivo_local",
)


def eligible(row, source_dir):
    if any(not (row.get(key) or "").strip() for key in REQUIRED):
        return False
    if row["revision_visual"] != "aprobada" or row["permiso_ml"] != "verificado":
        return False
    try:
        observed = date.fromisoformat(row["fecha_observacion"])
    except ValueError:
        return False
    return observed.month in (12, 1, 2) and (source_dir / row["archivo_local"]).is_file()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error("Usa rutas distintas para la auditoría y el manifiesto ML.")
    with args.source.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        fields = list(dict.fromkeys([*(reader.fieldnames or []), *REQUIRED]))
        rows = list(reader)
    reviews = {}
    for row in rows:
        key = tuple((row.get(field) or "").strip() for field in ("url", "medio_id"))
        if not all(key):
            continue
        if key in reviews and reviews[key] != row:
            parser.error(f"Revisiones incompatibles para {key}.")
        reviews[key] = row
    source_dir = args.source.resolve().parent
    selected = [row for row in reviews.values() if eligible(row, source_dir)]
    with args.output.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        writer.writerows(selected)
    print(f"{len(rows)} filas evaluadas, {len(selected)} medios exportados.")


if __name__ == "__main__":
    main()
