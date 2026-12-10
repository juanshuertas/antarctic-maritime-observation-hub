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


def point(key, name, coordinates, kind, description, source, **extra):
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": coordinates},
        "properties": {
            "id": key, "name": name, "kind": kind,
            "description": description, "source_url": source, **extra,
        },
    }


def main():
    facilities = records("olea_cobertura_comnap_2021_2026.csv")
    routes = records("olea_rutas_2021_2026.csv")
    status = json.loads((AUDIT / "olea_estado_visual_mapa.json").read_text(encoding="utf-8"))
    candidate = set(status["location_candidate_station_ids"])
    recognized = set(status["recognized_location_ids"])
    stations = {int(row["id_comnap"]) for row in facilities if row["tipo"] == "Station"}
    if not recognized <= candidate <= stations:
        raise ValueError("Los estados de ubicación deben apuntar a estaciones COMNAP")
    features = []
    for row in facilities:
        facility_id = int(row["id_comnap"])
        key = str(facility_id)
        if key in status["public_visual_evidence_counts"]:
            state = "evidencia_pendiente"
            headline = "Originales vistos; fecha de toma o licencia pendiente."
        elif facility_id in recognized:
            state = "etiqueta_reconocida"
            headline = "Etiqueta de lugar reconocida; galería sin comprobar."
        elif facility_id in candidate:
            state = "enlace_candidato"
            headline = "Ubicación candidata de Instagram; publicaciones sin comprobar."
        elif facility_id in stations:
            state = "sin_enlace"
            headline = "No se halló un ID de lugar en esta pasada; no implica ausencia de publicaciones."
        else:
            state = "apoyo"
            headline = "Instalación de apoyo; fuera del recuento de 83 estaciones."
        detail = status["station_observations"].get(key)
        description = " ".join((f'{row["programa"]} · {row["tipo"]}.', headline,
                                detail or "", "Punto del catálogo, no coordenada de captura.")).replace("  ", " ")
        features.append(point(
            f"comnap-{facility_id}", row["nombre"],
            [float(row["lon_catalogo"]), float(row["lat_catalogo"])],
            "catalogo", description,
            row["publicacion_institucional"] or row["fuente_catalogo"],
            review_status=state, audit_date=status["cutoff"],
            visual_reviewed_count=status["public_visual_evidence_counts"].get(key, 0),
            ml_admitted_count=0,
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

    metrics = json.loads((AUDIT / "piloto-camara-satelite/metricas.json").read_text(encoding="utf-8"))
    camera = metrics["numbers"]["camera_ridge"]["mae_pp"]
    calendar = metrics["numbers"]["calendar_ridge"]["mae_pp"]
    features.append(point(
        "pilot-limnopolar-ll-cam2", "Livingston · piloto LL-CAM2 frente a NASA CERES",
        [-61.1013611, -62.6485556], "piloto",
        (f'Piloto histórico 2025; {metrics["train"]} fotogramas de entrenamiento y '
         f'{metrics["test"]} de prueba cronológica. Error medio absoluto: {camera:.2f} puntos '
         f'porcentuales (cámara) frente a {calendar:.2f} (calendario). No se despliega. '
         'CERES es una media regional diaria, no una lectura instantánea en la cámara. '
         'Posición publicada para LL-CAM2 en 2022 usada como referencia; no verificada para 2025. '
         'No valida fauna, océano, hielo ni icebergs y no usa imágenes sociales.'),
        "https://zenodo.org/records/19076110", review_status="piloto_exploratorio",
        audit_date=status["cutoff"],
        metrics_url="https://github.com/juanshuertas/antarctic-maritime-observation-hub/blob/feat/telemetry-anomaly-lstm/docs/olea-visual-ml/piloto-camara-satelite/README.md",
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
