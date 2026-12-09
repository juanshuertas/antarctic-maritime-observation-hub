"""Publish selected historical research layers from verified local inputs."""
import argparse
from datetime import date, timedelta
from hashlib import file_digest
import json
from pathlib import Path
from shutil import copy2
from tempfile import TemporaryDirectory

from netCDF4 import Dataset
import numpy as np

from run_sea_ice_spatial_pilot import BOUNDS, LEADS, evaluate, observation, scenes
from setup_sea_ice_research import SOURCES

ROOT = Path(__file__).resolve().parents[1]
SCIENCE = ROOT / "apps/web/public/data/science"
METADATA = ROOT / "apps/web/src/lib/polar-research-products.json"
INITIAL = date(2025, 8, 1)
ERA5_TIME = "2026-06-21T12:00:00"
ERA5_CREDIT = "Contiene información modificada de Copernicus Climate Change Service (2026)"
OSI_CREDIT = "EUMETSAT OSI SAF OSI-438 · Copyright © 2025 EUMETSAT · CC BY 4.0"
ASF_CREDIT = "ASF DAAC · Contiene datos Copernicus Sentinel modificados (2025)"
REPOSITORIES = {
    "SeaIceExtent": ("Segmentación SAR", "Huellas Sentinel-1 disponibles; pendiente el preprocesamiento y una segmentación validada."),
    "oceanbench": ("Evaluación oceánica", "Pendientes pronósticos y observaciones comparables en una rejilla común."),
    "cryocast": ("Pronóstico de hielo", "OSI-438 disponible como referencia; pendientes pronósticos coincidentes con las fechas del piloto."),
    "earth2studio": ("Acceso a datos y ejecución de modelos", "Seis capas de reanálisis ERA5 disponibles; pendiente una corrida de pronóstico austral."),
    "aurora": ("Pronóstico atmosférico", "Pendiente una corrida austral con entradas compatibles y verificación de los resultados."),
    "terratorch": ("Inferencia geoespacial con Prithvi-EO", "Pendientes pesos del modelo elegido, escenas compatibles y validación local."),
    "icepyx": ("Acceso a ICESat-2", "Pendiente la selección de pasadas y el control de calidad de los datos altimétricos."),
}


def write_json(path, payload, *, pretty=False):
    options = {"indent": 2} if pretty else {"separators": (",", ":")}
    path.write_bytes((json.dumps(payload, ensure_ascii=False, allow_nan=False, **options) + "\n").encode())


def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def points(lon, lat, values, valid):
    return [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(float(x), 5), round(float(y), 5)]},
         "properties": {"value": round(float(z), 2)}}
        for x, y, z in zip(lon[valid], lat[valid], values[valid], strict=True)
    ]


def stage_layer(output, identifier, label, description, group, unit, credit, palette, features, provenance):
    if not features:
        raise ValueError(f"Empty layer: {identifier}")
    write_json(output / f"{identifier}.geojson", {
        "type": "FeatureCollection", "features": features, "provenance": provenance, "credit": credit,
    })
    return {"id": identifier, "label": label, "description": description, "group": group,
            "unit": unit, "credit": credit, "palette": palette, "count": len(features)}


def era5_layers(data, output):
    source = data / "earth2/antarctica/era5_arco_20260621T12.nc"
    provenance = {"date_utc": ERA5_TIME + "Z", "source": "ARCO-ERA5 via NVIDIA Earth2Studio",
                  "source_url": "https://github.com/google-research/arco-era5", "netcdf_sha256": digest(source)}
    with Dataset(source) as dataset:
        if dataset.time_utc != ERA5_TIME or dataset.source != provenance["source"]:
            raise ValueError("Unexpected ERA5 input")
        lat, lon = (np.asarray(dataset[key][:]) for key in ("lat", "lon"))
        longitude, latitude = np.meshgrid((lon + 180) % 360 - 180, lat)
        # Take native samples at 1° × 3° and omit the duplicated pole.
        sampled = (latitude % 1 == 0) & (longitude % 3 == 0) & (latitude >= -85) & (latitude <= -50)
        configs = (
            ("t2m", "Temperatura del aire a 2 m", "atmosphere_weather", "°C", [-65, -20, 10], 1, -273.15),
            ("sst", "Temperatura superficial del mar", "ocean_circulation", "°C", [-2, 3, 11], 1, -273.15),
            ("sic", "Concentración de hielo marino", "cryosphere", "%", [0, 50, 100], 100, 0),
            ("wind10m", "Rapidez del viento a 10 m", "atmosphere_weather", "m/s", [0, 12, 25], 1, 0),
            ("msl", "Presión a nivel medio del mar", "atmosphere_weather", "hPa", [940, 980, 1030], .01, 0),
            ("swh", "Altura significativa del oleaje", "ocean_circulation", "m", [0, 5, 12], 1, 0),
        )
        for variable, label, group, unit, palette, scale, offset in configs:
            if variable == "wind10m":
                field = np.hypot(dataset["u10m"][:], dataset["v10m"][:])
            else:
                field = dataset[variable][:]
            values = field.astype(float).filled(np.nan) * scale + offset
            yield stage_layer(output, f"polar_era5_{variable}", f"ERA5 · {label}",
                          "Reanálisis histórico del 21-06-2026 a las 12:00 UTC. "
                          "Puntos de una submuestra de 1° × 3° entre 85° S y 50° S.",
                          group, unit, ERA5_CREDIT, palette,
                          points(longitude, latitude, values, sampled & np.isfinite(values)), provenance)


def osi_layers(cache, output):
    west, south, east, north = BOUNDS
    for lead in (0, *LEADS):
        day = INITIAL + timedelta(days=lead)
        values, lon, lat, source = observation(day, cache, offline=True)
        valid = (west <= lon) & (lon <= east) & (south <= lat) & (lat <= north) & np.isfinite(values)
        yield stage_layer(output, f"polar_osi438_{day:%Y%m%d}", f"OSI-438 · Hielo observado · {day}",
                      "Concentración histórica en el mar de Bellingshausen. "
                      "Cada punto representa el centro de una celda válida de 25 km.",
                      "cryosphere", "%", OSI_CREDIT, [0, 15, 100], points(lon, lat, values, valid), source)


def sar_layer(refresh, output):
    path = SCIENCE / "polar_sentinel1_footprints.geojson"
    if not refresh and path.exists():
        product = json.loads(path.read_text(encoding="utf-8"))
        features, provenance = product["features"], product["provenance"]
    else:
        catalog = scenes(INITIAL)
        if catalog["possibly_truncated"]:
            raise ValueError("ASF results may be truncated")
        features = [
            {"type": "Feature", "geometry": scene["footprint"],
             "properties": {"name": scene["id"], "date": scene["acquired_utc"]}}
            for scene in catalog["scenes"]
        ]
        provenance = {"query": catalog["query"], "source": "ASF DAAC Sentinel-1 EW GRD_MD HH+HV"}
    return stage_layer(output, "polar_sentinel1_footprints", "Sentinel-1 · Huellas SAR · agosto 2025",
                   "Cobertura de escenas candidatas entre el 1 y el 8 de agosto en Bellingshausen. "
                   "La huella indica cobertura de adquisición.", "cryosphere", "", ASF_CREDIT, [],
                   features, provenance)


def replace_products(output, destinations):
    backups = output / "backups"
    backups.mkdir()
    for destination in destinations:
        if destination.exists():
            copy2(destination, backups / destination.name)

    replaced = []
    try:
        for destination in destinations:
            (output / destination.name).replace(destination)
            replaced.append(destination)
    except OSError:
        for destination in reversed(replaced):
            backup = backups / destination.name
            if backup.exists():
                backup.replace(destination)
            else:
                destination.unlink()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True, help="Raw data root, such as C:/AMOH/data")
    parser.add_argument("--refresh-sar", action="store_true", help="Refresh the historical ASF catalog query")
    args = parser.parse_args()
    data = args.data.resolve()
    cache = data / "sea_ice_pilot"
    baseline = evaluate(INITIAL, cache, offline=True)
    repositories = [
        {"name": name, "url": f"https://github.com/{repo}/tree/{revision}", "role": role, "status": status}
        for repo, revision in SOURCES
        for name in [repo.split("/")[-1]]
        for role, status in [REPOSITORIES[name]]
    ]
    manifest = SCIENCE / "scientific_products.json"
    with TemporaryDirectory(prefix=".polar-research-", dir=SCIENCE) as directory:
        output = Path(directory)
        layers = [*era5_layers(data, output), *osi_layers(cache, output), sar_layer(args.refresh_sar, output)]
        write_json(output / METADATA.name, {
            "layers": layers, "repositories": repositories, "baseline": baseline,
        }, pretty=True)
        products = json.loads(manifest.read_text(encoding="utf-8"))
        destinations = []
        for layer in layers:
            path = output / f"{layer['id']}.geojson"
            products[path.name] = {"bytes": path.stat().st_size, "sha256": digest(path)}
            destinations.append(SCIENCE / path.name)
        write_json(output / manifest.name, dict(sorted(products.items())))
        replace_products(output, [*destinations, METADATA, manifest])


if __name__ == "__main__":
    main()
