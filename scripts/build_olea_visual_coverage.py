"""Build the public visual-audit coverage layer from documented references."""
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "docs/olea-visual-ml"
SCIENCE = ROOT / "apps/web/public/data/science"


def records(filename):
    with (AUDIT / filename).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def point(key, name, coordinates, kind, description, source):
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": coordinates},
        "properties": {
            "id": key, "name": name, "kind": kind,
            "description": description, "source_url": source,
        },
    }


def main():
    facilities = records("olea_cobertura_comnap_2021_2026.csv")
    routes = records("olea_rutas_2021_2026.csv")
    features = []
    for row in facilities:
        source = row["publicacion_institucional"] or row["fuente_catalogo"]
        features.append(point(
            f'comnap-{row["id_comnap"]}', row["nombre"],
            [float(row["lon_catalogo"]), float(row["lat_catalogo"])],
            "catalogo", f'{row["programa"]} · {row["tipo"]} · '
            'Coordenadas COMNAP de la instalación. Revisión de Instagram pendiente.',
            source,
        ))

    endpoints = {
        "Wolf’s Fang": ([8.8, -(71 + 31 / 60)], "White Desert, coordenada publicada al minuto"),
        **{
            row["nombre"].split()[0]: (
                [float(row["lon_catalogo"]), float(row["lat_catalogo"])], "COMNAP"
            )
            for row in facilities if row["nombre"] in {"Rothera", "Wilkins Aerodrome"}
        },
    }
    for endpoint, (coordinates, credit) in endpoints.items():
        events = [row for row in routes if endpoint in row["lugar_o_tramo"]]
        details = " | ".join(
            f'{row["fecha_o_periodo"]}: {row["actor"]} ({row["estado_evidencia"]})'
            for row in events
        )
        features.append(point(
            f'logistics-{endpoint}', endpoint, coordinates, "logistica",
            f'Punto de referencia ({credit}). {details}', events[0]["fuente"],
        ))

    output = SCIENCE / "olea_visual_coverage.geojson"
    encoded = (json.dumps({"type": "FeatureCollection", "features": features},
                          ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    output.write_bytes(encoded)
    manifest = SCIENCE / "scientific_products.json"
    entries = json.loads(manifest.read_text(encoding="utf-8"))
    entries[output.name] = {"bytes": len(encoded), "sha256": hashlib.sha256(encoded).hexdigest()}
    manifest.write_bytes((json.dumps(entries, separators=(",", ":")) + "\n").encode())


if __name__ == "__main__":
    main()
