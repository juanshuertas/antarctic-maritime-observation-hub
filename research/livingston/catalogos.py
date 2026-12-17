"""Metadatos públicos de adquisición de Sentinel-1. No consulta buques ni credenciales."""

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import urlopen

CONFIG = Path(__file__).with_name("estudio.json")
LIMITES = {"ASF": 5000, "CDSE": 1000}
API = {"ASF": "SearchAPI /param (sin versión en la ruta)", "CDSE": "OData v1"}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def guardar_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def ahora():
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")


def consultas(config):
    area = config["area"]
    if area["type"] != "Polygon" or len(area["coordinates"]) != 1:
        raise ValueError("Se requiere un polígono simple.")
    ring = area["coordinates"][0]
    if len(ring) < 4 or ring[0] != ring[-1]:
        raise ValueError("El anillo debe estar cerrado.")
    wkt = "POLYGON((" + ",".join(f"{x} {y}" for x, y in ring) + "))"
    for season, (start, end) in config["veranos_utc"].items():
        asf = dict(dataset="SENTINEL-1", processingLevel="GRD_HD,GRD_HS,GRD_MD,GRD_MS,GRD_FD",
                   intersectsWith=wkt, start=start + "T00:00:00Z", end=end + "T00:00:00Z",
                   output="geojson", maxResults=LIMITES["ASF"])
        yield season, "ASF", "https://api.daac.asf.alaska.edu/services/search/param?" + urlencode(asf)
        query = (
            f"Collection/Name eq 'SENTINEL-1' and ContentDate/Start ge {start}T00:00:00.000Z "
            f"and ContentDate/Start lt {end}T00:00:00.000Z and "
            f"OData.CSC.Intersects(area=geography'SRID=4326;{wkt}') "
            "and contains(Name,'_GRD') and endswith(Name,'.SAFE')"
        )
        params = {"$filter": query, "$select": "Name", "$top": LIMITES["CDSE"]}
        yield season, "CDSE", "https://catalogue.dataspace.copernicus.eu/odata/v1/Products?" + urlencode(
            params, quote_via=quote)


def descargar(url):
    with urlopen(url, timeout=60) as response:
        if response.status != 200:
            raise ValueError(f"HTTP {response.status}")
        return response.read()


def registros(source, raw):
    data = json.loads(raw)
    rows = data["features" if source == "ASF" else "value"]
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"{source} sin registros verificables. No interpretar como cero.")
    if len(rows) >= LIMITES[source] or data.get("@odata.nextLink"):
        raise ValueError(f"{source} paginado o truncado. Hace falta recuperar todas las páginas.")
    return rows


def obtener(root, offline=None):
    """Descarga sin sobrescribir. En modo local exige el mismo protocolo y verifica los bytes."""
    config_bytes = CONFIG.read_bytes()
    config = json.loads(config_bytes)
    if set(config["veranos_utc"]) != {"desarrollo", "reserva"}:
        raise ValueError("Se requieren los periodos de desarrollo y reserva.")
    queries = list(consultas(config))
    name = ahora() if offline is None else offline
    if not re.fullmatch(r"[0-9]{8}T[0-9]{12}Z", name):
        raise ValueError("Indique el nombre UTC de la ejecución.")
    folder = root / "olea_livingston" / name
    path = folder / "manifiesto.json"
    if offline is None:
        folder.mkdir(parents=True, exist_ok=False)
        (folder / CONFIG.name).write_bytes(config_bytes)
        manifest = {"ejecucion_utc": name, "config_sha256": sha256(config_bytes), "fuentes": {}}
    else:
        manifest = json.loads(path.read_bytes())
        if (manifest["ejecucion_utc"] != name or manifest["config_sha256"] != sha256(config_bytes)
                or (folder / CONFIG.name).read_bytes() != config_bytes):
            raise ValueError("La configuración o el identificador no corresponden a la ejecución.")
        if set(manifest["fuentes"]) != {f"{s}-{src}.json" for s, src, _ in queries}:
            raise ValueError("El manifiesto debe contener solo los cuatro catálogos esperados.")
    results = {}
    for season, source, url in queries:
        filename = f"{season}-{source}.json"
        file = folder / filename
        if offline is None:
            raw = descargar(url)
            file.write_bytes(raw)
            manifest["fuentes"][filename] = {
                "descarga_utc": ahora(), "api": API[source], "url": url, "sha256": sha256(raw)
            }
            guardar_json(path, manifest)
        else:
            record = manifest["fuentes"][filename]
            raw = file.read_bytes()
            if record["url"] != url or record["api"] != API[source] or record["sha256"] != sha256(raw):
                raise ValueError(f"Falló la verificación de {filename}.")
        results[season, source] = registros(source, raw)
    return folder, config, manifest, results
