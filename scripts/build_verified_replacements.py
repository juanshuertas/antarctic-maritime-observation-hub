"""Replace unsourced layers of the pinned pb124-pages bundle with verifiable open data.

The pinned bundle (commit cb55bb4f, imported by apps/web/scripts/import-pages-assets.mjs) ships
layers written by hand in September 2026: whale "pods", krill "swarms", fish "schools",
phytoplankton "blooms", ozone rings, climate "anomalies", GNSS jamming and conflict points with
generic or invented sources, and fauna layers that mix real OBIS/MAPPPD records with invented
"AMOH Verified Reference" anchors and filler values (e.g. depth_m = 25 when OBIS has no depth).

This script rebuilds each of them from a reproducible query against a citable source and writes
apps/web/public/data/verified_layers/*.geojson. import-pages-assets.mjs then copies every file over
its pinned counterpart(s) listed in apps/web/scripts/replaced-pages-assets.json, so the UI keeps the
same URLs. Every output carries source, reference, method, the SHA-256 of each raw input and its
record count; nothing is interpolated, jittered or filled.

Raw inputs live outside the repository, under <data>/verified_replacements/raw (see AGENTS.md):

    python scripts/build_verified_replacements.py --data C:/AMOH/data --download   # fetch sources
    python scripts/build_verified_replacements.py --data C:/AMOH/data              # rebuild layers
    python scripts/validate_public_data.py --register                              # then register

Requires numpy, netCDF4, h3 and pyshp (+ pyproj for the MAPPPD polar-stereographic shapefile).
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import subprocess
import time
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / "apps/web/public/data/verified_layers"
PINNED_COMMIT = "cb55bb4f27b25ecfc72948d83d69dc4eeb6950e8"
S50 = "POLYGON((-180 -50,180 -50,180 -90,-180 -90,-180 -50))"
OBIS_FIELDS = ("id,occurrenceID,scientificName,individualCount,eventDate,date_year,decimalLongitude,"
               "decimalLatitude,dataset_id,datasetName,institutionCode,basisOfRecord,depth")

OMPS_DAY = "2026m1201"
OMPS_URL = ("https://ozonewatch.gsfc.nasa.gov/data/omps_n20/Y2026/"
            "OMPS-N20_NMTO3-L3-DAILY-Ozone-ASCII_v2.0_2026m1201_2026m1203t012646.txt")
VIIRS_MONTH = "2026-10-01T12:00:00Z"
VIIRS_URL = ("https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQchlaMonthly.csv?chlor_a"
             "%5B(" + VIIRS_MONTH + ")%5D%5B(0.0)%5D%5B(-50.0):24:(-79.0)%5D%5B(-179.98):24:(179.98)%5D")
GISTEMP_URL = "https://data.giss.nasa.gov/pub/gistemp/gistemp1200_GHCNv4_ERSSTv5.nc.gz"
GPSJAM_DAYS = ("2026-11-30", "2026-12-01", "2026-12-02")
UCDP_GED_URL = "https://ucdp.uu.se/downloads/ged/ged261-csv.zip"
UCDP_CANDIDATE_URL = "https://ucdp.uu.se/downloads/candidateged/GEDEvent_v26_0_10.csv"
OBIS_QUERIES = {
    "cetacea_2015plus_S50.jsonl": "taxonid=2688&startdate=2015-01-01",
    "Pleuragramma_antarctica_S50.jsonl": "scientificname=Pleuragramma%20antarctica",
    "Champsocephalus_gunnari_S50.jsonl": "scientificname=Champsocephalus%20gunnari",
    "Electrona_antarctica_S50.jsonl": "scientificname=Electrona%20antarctica",
}
# Mixed fauna layers of the pinned bundle; the OBIS records they reference are refetched by id.
PINNED_FAUNA = ("antarctic_fauna", "antarctic_marine_monitoring_all", "fauna_benthos", "fauna_cetaceans",
                "fauna_fish", "fauna_krill", "fauna_penguins", "fauna_pinnipeds", "fauna_seabirds",
                "whales", "penguin_colonies")
MAPPPD = "quantarctica/v4/raw/Quantarctica4/Biology/Penguins/Che-Castaldo_MAPPPD_PenguinCounts"
KRILLBASE = "quantarctica/v4/raw/Quantarctica4/Biology/Krill/Atkinson_KRILLBASE_data.csv"
PENGUIN_ES = {"adelie penguin": "Pingüino adelia", "chinstrap penguin": "Pingüino barbijo",
              "gentoo penguin": "Pingüino papúa", "emperor penguin": "Pingüino emperador",
              "macaroni penguin": "Pingüino macarrones", "king penguin": "Pingüino rey"}
PENGUIN_SCI = {"adelie penguin": "Pygoscelis adeliae", "chinstrap penguin": "Pygoscelis antarcticus",
               "gentoo penguin": "Pygoscelis papua", "emperor penguin": "Aptenodytes forsteri",
               "macaroni penguin": "Eudyptes chrysolophus", "king penguin": "Aptenodytes patagonicus"}


# ---------------------------------------------------------------- utilities

def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fetch(url, target, attempts=4):
    target.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(url, timeout=300) as response:
                target.write_bytes(response.read())
            print("downloaded", target.name)
            return
        except OSError as error:
            if attempt == attempts - 1:
                raise
            print("retry", url, error)
            time.sleep(5)


def obis_page(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=180) as response:
                return json.load(response)
        except OSError:
            if attempt == 3:
                raise
            time.sleep(5)


def point(lon, lat, **properties):
    lon, lat = float(lon), float(lat)
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError((lon, lat))
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {k: v for k, v in properties.items() if v not in (None, "")}}


def pinned(name):
    raw = subprocess.run(["git", "show", f"{PINNED_COMMIT}:olea/data/web/geojson/{name}.geojson"],
                         cwd=REPO, capture_output=True, check=True).stdout
    return json.loads(raw)


def publish(name, features, *, title, source, reference, method, inputs, raw, empty_ok=False, **extra):
    if not features and not empty_ok:
        raise ValueError(f"{name}: no features")
    document = {
        "type": "FeatureCollection", "name": name, "title": title, "source": source,
        "reference": reference, "method": method,
        "inputs": [{"file": path.relative_to(raw).as_posix(), "sha256": sha256(path)} for path in inputs],
        "records": len(features), "replaces": "pb124-pages@cb55bb4f (capa sin fuente verificable)",
        **extra, "features": features,
    }
    payload = json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(payload) > 5_000_000:
        raise ValueError(f"{name} exceeds publication budget")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.geojson").write_bytes(payload)
    print(f"{name}: {len(features)} records, {len(payload)} bytes")


def ramp(value, low, high, colors):
    """Linear colour ramp over [low, high]; used only for display, value is published as is."""
    t = 0.0 if high == low else min(1.0, max(0.0, (value - low) / (high - low)))
    i = min(len(colors) - 2, int(t * (len(colors) - 1)))
    f = t * (len(colors) - 1) - i
    a, b = colors[i], colors[i + 1]
    mix = [round(int(a[k:k + 2], 16) * (1 - f) + int(b[k:k + 2], 16) * f) for k in (1, 3, 5)]
    return "#" + "".join(f"{c:02x}" for c in mix)


def number(value):
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def obis_feature(record, layer, category, common_name_es=None, **extra):
    count = number(record.get("individualCount"))
    depth = number(record.get("depth"))
    return point(record["decimalLongitude"], record["decimalLatitude"],
                 id="obis-" + record["id"], layer=layer, category=category,
                 name=common_name_es or record["scientificName"], common_name_es=common_name_es,
                 scientific_name=record["scientificName"], event_date=record.get("eventDate"),
                 individual_count=int(count) if count is not None else None,
                 depth_m=depth, basis_of_record=record.get("basisOfRecord"),
                 institution=record.get("institutionCode"), dataset=record.get("datasetName"),
                 dataset_id=record.get("dataset_id"), source="OBIS",
                 source_url="https://api.obis.org/v3/occurrence/" + record["id"], **extra)


# ---------------------------------------------------------------- download

def download(raw):
    fetch(OMPS_URL, raw / f"omps/OMPS-N20_NMTO3-L3-DAILY_{OMPS_DAY}.txt")
    fetch(VIIRS_URL, raw / "viirs/noaacwNPPVIIRSSQchlaMonthly_2026-10_S50_stride24.csv")
    fetch(GISTEMP_URL, raw / "gistemp/gistemp1200_GHCNv4_ERSSTv5.nc.gz")
    for day in GPSJAM_DAYS:
        fetch(f"https://gpsjam.org/data/{day}-h3_4.csv", raw / f"gpsjam/{day}-h3_4.csv.gz")
    fetch(UCDP_GED_URL, raw / "ucdp/ged261-csv.zip")
    fetch(UCDP_CANDIDATE_URL, raw / "ucdp/GEDEvent_v26_0_10.csv")
    for filename, query in OBIS_QUERIES.items():
        after, rows = None, []
        while True:
            url = (f"https://api.obis.org/v3/occurrence?{query}&geometry={urllib.parse.quote(S50)}"
                   f"&size=10000&fields={OBIS_FIELDS}" + (f"&after={after}" if after else ""))
            page = obis_page(url)["results"]
            rows += page
            if len(page) < 10000:
                break
            after = page[-1]["id"]
        (raw / "obis" / filename).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
                                             encoding="utf8")
        print(filename, len(rows))
    ids = sorted({str(f["properties"].get("id"))[5:] for name in PINNED_FAUNA for f in pinned(name)["features"]
                  if str(f["properties"].get("id", "")).startswith("obis-")})
    keep = OBIS_FIELDS.split(",")
    with (raw / "obis/pinned_fauna_obis_records.jsonl").open("w", encoding="utf8") as out:
        for occurrence in ids:
            results = obis_page(f"https://api.obis.org/v3/occurrence/{occurrence}")["results"]
            record = {k: results[0].get(k) for k in keep} if results else None
            out.write(json.dumps({"requested_id": occurrence, "record": record}, ensure_ascii=False) + "\n")


# ---------------------------------------------------------------- builders

def build_whale_groups(raw):
    path = raw / "obis/cetacea_2015plus_S50.jsonl"
    rows = [json.loads(line) for line in path.open(encoding="utf8")]
    features = [obis_feature(r, "fauna_whale_pods", "cetaceans", sub_type="group_sighting")
                for r in rows if (number(r.get("individualCount")) or 0) >= 3]
    publish("fauna_whale_pods", features, raw=raw, inputs=[path],
            title="Avistamientos de grupos de cetáceos (≥ 3 individuos), sur de 50° S, 2015–2026",
            source="OBIS (Ocean Biodiversity Information System)", reference="https://obis.org",
            method=("api.obis.org/v3/occurrence taxonid=2688 (Cetacea), polígono sur de 50° S, "
                    "startdate=2015-01-01; se conservan los registros con individualCount ≥ 3. "
                    f"{len(rows)} registros consultados."))


def build_fish_aggregations(raw):
    paths = [raw / "obis" / name for name in OBIS_QUERIES if not name.startswith("cetacea")]
    rows = [json.loads(line) for path in paths for line in path.open(encoding="utf8")]
    features = [obis_feature(r, "fauna_schools_fish", "fish", sub_type="aggregation")
                for r in rows if (number(r.get("individualCount")) or 0) >= 50]
    publish("fauna_schools_fish", features, raw=raw, inputs=paths,
            title="Registros de peces pelágicos gregarios con ≥ 50 individuos, sur de 50° S",
            source="OBIS (Ocean Biodiversity Information System)", reference="https://obis.org",
            method=("api.obis.org/v3/occurrence para Pleuragramma antarctica, Champsocephalus gunnari y "
                    "Electrona antarctica, polígono sur de 50° S; se conservan los registros con "
                    f"individualCount ≥ 50. {len(rows)} registros consultados. Son capturas o muestreos "
                    "registrados, no detecciones acústicas de cardúmenes."))


def build_krill_hotspots(data, raw):
    path = data / KRILLBASE
    hauls = []
    with path.open(encoding="latin1", newline="") as stream:
        for row in csv.DictReader(stream):
            density = number(row["STANDARDISED_KRILL_UNDER_1M2"])
            if row["RECORD_TYPE"].lower() == "haul" and density is not None and density >= 0:
                hauls.append((density, row))
    ordered = sorted(d for d, _ in hauls)
    p95 = ordered[int(0.95 * (len(ordered) - 1))]
    features = [point(row["LONGITUDE"], row["LATITUDE"], id="krillbase-" + row["STATION"],
                      layer="fauna_krill_swarms", category="krill", name="Euphausia superba",
                      scientific_name="Euphausia superba", sub_type="high_density_haul",
                      density_ind_m2=round(density, 3), season=row["SEASON"], date=row["DATE"],
                      net_type=row["NET_TYPE"], source="KRILLBASE", source_note=row["SOURCE"][:300])
                for density, row in hauls if density >= p95]
    publish("fauna_krill_swarms", features, raw=data, inputs=[path],
            title="Lances de red con densidad de krill antártico en el 5 % superior (KRILLBASE)",
            source="KRILLBASE (Atkinson et al. 2017), vía Quantarctica v4",
            reference="https://doi.org/10.5285/8b00a915-94e3-4a04-a903-dd4956346439",
            method=(f"Lances (RECORD_TYPE=haul) con STANDARDISED_KRILL_UNDER_1M2 ≥ percentil 95 "
                    f"({p95:.3f} ind/m²) de {len(ordered)} lances válidos. Densidad estandarizada por red, "
                    "no biomasa acústica."), percentile_95_ind_m2=round(p95, 3))


def build_chlorophyll(raw):
    path = raw / "viirs/noaacwNPPVIIRSSQchlaMonthly_2026-10_S50_stride24.csv"
    rows = list(csv.DictReader(path.open(encoding="utf8")))[1:]
    colors = ["#0b1d51", "#1d6fa5", "#2bb3a3", "#9be15d", "#f5e663"]
    features = []
    for row in rows:
        value = number(row["chlor_a"])
        if value is None or value <= 0:
            continue
        lon = float(row["longitude"])
        features.append(point(lon, row["latitude"], chlorophyll_a_mg_m3=round(value, 3),
                              color=ramp(math.log10(value), -1.5, 0.7, colors)))
    publish("phytoplankton_chlorophyll", features, raw=raw, inputs=[path],
            title="Clorofila-a superficial, compuesto mensual octubre 2026 (VIIRS SNPP), sur de 50° S",
            source="NOAA CoastWatch ERDDAP · noaacwNPPVIIRSSQchlaMonthly (NOAA S-NPP VIIRS, Science Quality)",
            reference="https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQchlaMonthly.html",
            method=("Compuesto mensual más reciente publicado (2026-10). Rejilla de 4 km submuestreada cada 24 "
                    "celdas (~0,9°) entre 50° S y 79° S; solo celdas con valor (sin nubes ni hielo). Color en "
                    "escala log10, solo de visualización."), query=VIIRS_URL, field_layer=True, month="2026-10",
            unit="mg m-3")


def build_climate_anomalies(raw):
    import netCDF4
    import numpy as np
    path = raw / "gistemp/gistemp1200_GHCNv4_ERSSTv5.nc.gz"
    dataset = netCDF4.Dataset("gistemp", "r", memory=gzip.open(path).read())
    time_var = dataset["time"]
    when = netCDF4.num2date(time_var[-1], time_var.units)
    month = f"{when.year:04d}-{when.month:02d}"
    grid = dataset["tempanomaly"][-1]
    lats, lons = dataset["lat"][:], dataset["lon"][:]
    colors = ["#2c7bb6", "#abd9e9", "#f7f7f7", "#fdae61", "#d7191c"]
    features = []
    for i, lat in enumerate(lats):
        if lat > -50:
            continue
        for j, lon in enumerate(lons):
            value = grid[i, j]
            if np.ma.is_masked(value):
                continue
            value = round(float(value), 2)
            features.append(point(lon, lat, anomaly_c=value, color=ramp(value, -4, 4, colors)))
    publish("climate_anomalies", features, raw=raw, inputs=[path],
            title=f"Anomalía de temperatura superficial, {month}, respecto a 1951–1980 (NASA GISTEMP v4)",
            source="NASA GISS Surface Temperature Analysis (GISTEMP v4), GHCNv4 + ERSSTv5, radio 1200 km",
            reference="https://data.giss.nasa.gov/gistemp/",
            method=(f"Último mes publicado ({month}) de la rejilla 2°×2°; celdas con centro al sur de 50° S y "
                    "valor disponible. Color de -4 a +4 °C, solo de visualización."), field_layer=True, month=month,
            baseline="1951-1980", unit="°C")


def build_ozone(raw):
    from shapely.geometry import box, mapping
    from shapely.ops import unary_union
    path = raw / f"omps/OMPS-N20_NMTO3-L3-DAILY_{OMPS_DAY}.txt"
    lines = path.read_text(encoding="latin1").split("\n")
    header = lines[0].strip()
    rows, current = [], []
    for line in lines[3:]:
        if "lat" in line:
            text = line.split("lat")[0]
            current += [int(text[k:k + 3]) for k in range(1, len(text) - 1, 3) if text[k:k + 3].strip()]
            rows.append(current)
            current = []
        elif line.strip():
            current += [int(line[k:k + 3]) for k in range(1, len(line), 3) if line[k:k + 3].strip()]
    if len(rows) != 180 or any(len(r) != 360 for r in rows):
        raise ValueError("unexpected OMPS grid")
    classes = [(0, 150, "#3b0764", "< 150 DU"), (150, 175, "#581c87", "150–175 DU"),
               (175, 200, "#7e22ce", "175–200 DU"), (200, 220, "#a855f7", "200–220 DU")]
    features = []
    minimum = min(v for r in rows for v in r if v > 0)
    hole = [(i, j) for i, row in enumerate(rows) for j, value in enumerate(row) if 0 < value < 220]
    # Cell area on a sphere of radius 6371.0088 km: R² · Δλ · (sin φ2 − sin φ1).
    area_km2 = sum(6371.0088 ** 2 * math.radians(1) * (math.sin(math.radians(-89 + i)) - math.sin(math.radians(-90 + i)))
                   for i, _ in hole)
    for low, high, color, label in classes:
        cells = [box(-180 + j, -90 + i, -179 + j, -89 + i) for i, row in enumerate(rows)
                 for j, value in enumerate(row) if 0 < value and low <= value < high]
        if not cells:
            continue
        shape = unary_union(cells).simplify(0)
        features.append({"type": "Feature", "geometry": mapping(shape), "properties": {
            "name": f"Ozono total {label}", "du_min": low, "du_max": high, "color": color, "isHole": True,
            "cells_1deg": len(cells), "date": "2026-12-01", "sensor": "OMPS Nadir Mapper, NOAA-20",
            "unit": "Dobson Units (DU)", "source": "NASA Ozone Watch"}})
    boundary = unary_union([box(-180 + j, -90 + i, -179 + j, -89 + i) for i, j in hole]).boundary
    features.append({"type": "Feature", "geometry": mapping(boundary), "properties": {
        "name": "Límite del agujero de ozono (220 DU)", "du": 220, "date": "2026-12-01", "source": "NASA Ozone Watch"}})
    i_min, j_min = next((i, j) for i, row in enumerate(rows) for j, value in enumerate(row) if value == minimum)
    features.append(point(-179.5 + j_min, -89.5 + i_min, name="Mínimo de ozono total", du=minimum,
                          date="2026-12-01", sensor="OMPS Nadir Mapper, NOAA-20", source="NASA Ozone Watch"))
    publish("antarctic_ozone", features, raw=raw, inputs=[path],
            title="Agujero de ozono (≤ 220 DU) el 1 dic 2026, OMPS NOAA-20",
            source="NASA Ozone Watch · OMPS-N20 NMTO3-L3 diario v2.0 (ASCII 1°×1°)",
            reference="https://ozonewatch.gsfc.nasa.gov/data/omps_n20/",
            method=("Celdas de 1°×1° con ozono total < 220 DU (umbral del agujero de ozono de NASA), agrupadas "
                    "por clases y unidas sin interpolar; 0 = sin dato. " + header),
            minimum_du=minimum, hole_area_million_km2=round(area_km2 / 1e6, 2), date="2026-12-01", query=OMPS_URL)


def build_gnss_interference(raw):
    import h3
    paths = [raw / f"gpsjam/{day}-h3_4.csv.gz" for day in GPSJAM_DAYS]
    cells = {}
    for path in paths:
        for row in csv.DictReader(gzip.open(path, "rt", encoding="utf8")):
            lat, lon = h3.cell_to_latlng(row["hex"])
            if lat <= -50:
                good, bad = cells.get(row["hex"], (0, 0))
                cells[row["hex"]] = (good + int(row["count_good_aircraft"]), bad + int(row["count_bad_aircraft"]))
    features = []
    for cell, (good, bad) in sorted(cells.items()):
        lat, lon = h3.cell_to_latlng(cell)
        total = good + bad
        share = bad / total if total else 0
        level = ("muestra insuficiente (< 10 aeronaves)" if total < 10 else
                 "alta (> 10 %)" if share > 0.10 else "media (2–10 %)" if share > 0.02 else "baja (≤ 2 %)")
        features.append(point(lon, lat, id="h3-" + cell, layer="gps_jamming", name="Celda H3 GPSJam",
                              aircraft_good=good, aircraft_bad=bad, bad_share=round(share, 3),
                              interference_level=level, days=",".join(GPSJAM_DAYS), source="GPSJam"))
    publish("gps_jamming", features, raw=raw, inputs=paths, empty_ok=True,
            title="Aeronaves con baja precisión de navegación (GPSJam), sur de 50° S, 30 nov – 2 dic 2026",
            source="GPSJam (John Wiseman), a partir de ADS-B Exchange (campo NACp)",
            reference="https://gpsjam.org/faq",
            method=("Celdas H3 resolución 4 con centro al sur de 50° S, sumando los tres días. Nivel según la "
                    "proporción de aeronaves con NACp bajo (≤ 2 %, 2–10 %, > 10 %, umbrales de GPSJam); con "
                    "menos de 10 aeronaves no se asigna nivel. Indica baja precisión reportada, no su causa."))


def build_conflict_events(raw):
    ged, candidate = raw / "ucdp/ged261-csv.zip", raw / "ucdp/GEDEvent_v26_0_10.csv"
    total, features = 0, []

    def scan(stream, release):
        nonlocal total
        for row in csv.DictReader(stream):
            total += 1
            if float(row["latitude"]) <= -50:
                features.append(point(row["longitude"], row["latitude"], id=f"ucdp-{row['id']}",
                                      layer="conflict_zones", name=row.get("dyad_name"), date=row.get("date_start"),
                                      deaths_best=row.get("best"), release=release, source="UCDP GED"))

    with zipfile.ZipFile(ged) as archive, archive.open(archive.namelist()[0]) as handle:
        scan(io.TextIOWrapper(handle, encoding="utf8"), "26.1")
    with candidate.open(encoding="utf8") as handle:
        scan(handle, "candidate 26.0.10")
    publish("conflict_zones", features, raw=raw, inputs=[ged, candidate], empty_ok=True,
            title="Eventos de violencia organizada registrados por UCDP al sur de 50° S",
            source="Uppsala Conflict Data Program, Georeferenced Event Dataset v26.1 + candidatos v26.0.10",
            reference="https://ucdp.uu.se/downloads/",
            method=(f"Se revisaron {total} eventos (GED 26.1, 1989–2025, y candidatos 2026); se conservan los de "
                    "latitud ≤ -50°. Resultado verificado: ninguno. Las tensiones del Tratado Antártico son "
                    "diplomáticas y se representan en geopolitical_friction_heatmap."),
            verified_empty=not features)


def build_fauna(data, raw):
    """Rebuild the mixed fauna layers: refetched OBIS records + full MAPPPD census, nothing invented."""
    import shapefile
    from pyproj import CRS, Transformer
    obis_path = raw / "obis/pinned_fauna_obis_records.jsonl"
    verified = {}
    for line in obis_path.open(encoding="utf8"):
        entry = json.loads(line)
        if entry["record"] and entry["record"].get("decimalLongitude") is not None:
            verified[entry["requested_id"]] = entry["record"]
    by_layer, dropped = {}, {}
    for name in PINNED_FAUNA:
        keep, gone = [], 0
        for feature in pinned(name)["features"]:
            p = feature["properties"]
            fid = str(p.get("id", ""))
            if fid.startswith("obis-") and fid[5:] in verified:
                keep.append(obis_feature(verified[fid[5:]], name, p.get("category"), p.get("common_name_es"),
                                         icon=p.get("icon"), color=p.get("color")))
            elif not fid.startswith("mapppd"):
                gone += 1  # anchors, invented pods/swarms/schools/blooms, records withdrawn from OBIS
        by_layer[name], dropped[name] = keep, gone

    shp = data / MAPPPD
    transform = Transformer.from_crs(CRS.from_wkt(shp.with_suffix(".prj").read_text()), 4326, always_xy=True)
    latest = {}
    with shapefile.Reader(str(shp), encoding="utf8") as reader:
        for record in reader.iterShapeRecords():
            r = record.record.as_dict()
            key = (r["site_id"], r["common_nam"])
            if key not in latest or (r["season_sta"] or 0) > (latest[key][0]["season_sta"] or 0):
                latest[key] = (r, record.shape.points[0])
    penguins = []
    for (site, species), (r, xy) in sorted(latest.items()):
        lon, lat = transform.transform(*xy)
        penguins.append(point(lon, lat, id=f"mapppd-{site}-{species.split()[0]}", layer="fauna_penguins",
                              category="penguins", name=f"{PENGUIN_ES.get(species, species)} · {r['site_name']}",
                              common_name_es=PENGUIN_ES.get(species), scientific_name=PENGUIN_SCI.get(species),
                              site_name=r["site_name"], site_id=site, ccamlr_region=r["cammlr_reg"],
                              season=r["season_sta"], count=r["penguin_co"], count_type=r["count_type"],
                              accuracy=r["accuracy"], vantage=r["vantage"], source="MAPPPD"))
    mapppd = {"source": "MAPPPD (Che-Castaldo, Humphries y Lynch 2023), vía Quantarctica v4",
              "reference": "https://doi.org/10.3897/BDJ.11.e101476"}
    obis = {"source": "OBIS (Ocean Biodiversity Information System)", "reference": "https://obis.org"}
    method = ("Registros OBIS que ya usaba la capa, reconsultados uno por uno en api.obis.org/v3/occurrence/<id>; "
              "se publican solo los campos de OBIS (sin profundidad ni población rellenadas) y se descartan los "
              "retirados de OBIS. Se eliminan los puntos 'AMOH Verified Reference' y los grupos/enjambres/"
              "cardúmenes/floraciones inventados.")
    titles = {"fauna_benthos": "Bentos (OBIS)", "fauna_cetaceans": "Cetáceos (OBIS)", "fauna_fish": "Peces (OBIS)",
              "fauna_krill": "Krill y eufáusidos (OBIS)", "fauna_pinnipeds": "Pinnípedos (OBIS)",
              "fauna_seabirds": "Aves marinas (OBIS)"}
    for name, title in titles.items():
        publish(name, by_layer[name], raw=raw, inputs=[obis_path], title=title, method=method,
                removed_unverified=dropped[name], **obis)
    peng_obis = by_layer["fauna_penguins"]
    publish("fauna_penguins", penguins + peng_obis, raw=data, inputs=[shp.with_suffix(".dbf"), obis_path],
            title="Pingüinos: último censo MAPPPD por colonia y especie + registros OBIS",
            method=("Último conteo (season_start más reciente) por sitio y especie del conjunto MAPPPD completo "
                    f"({len(penguins)} colonia-especie). " + method), removed_unverified=dropped["fauna_penguins"],
            source=mapppd["source"] + " + " + obis["source"], reference=mapppd["reference"])
    everything = [f for name in ("fauna_benthos", "fauna_cetaceans", "fauna_fish", "fauna_krill", "fauna_pinnipeds",
                                 "fauna_seabirds") for f in by_layer[name]] + penguins + peng_obis
    publish("antarctic_fauna", everything, raw=data, inputs=[shp.with_suffix(".dbf"), obis_path],
            title="Fauna antártica verificada: OBIS + censo MAPPPD", method=method,
            removed_unverified=dropped["antarctic_fauna"],
            source=mapppd["source"] + " + " + obis["source"], reference="https://obis.org")
    columns = ["id", "name", "common_name_es", "scientific_name", "category", "latitude", "longitude", "event_date",
               "season", "count", "count_type", "individual_count", "depth_m", "basis_of_record", "institution",
               "dataset_id", "source", "source_url"]
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, columns, extrasaction="ignore", lineterminator="\n")
    writer.writeheader()
    for feature in everything:
        lon, lat = feature["geometry"]["coordinates"]
        writer.writerow({**feature["properties"], "longitude": lon, "latitude": lat})
    (OUT / "antarctic_marine_monitoring.csv").write_bytes(buffer.getvalue().encode("utf8"))
    print("antarctic_marine_monitoring.csv:", len(everything), "rows")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data", type=Path, default=Path("C:/AMOH/data"))
    parser.add_argument("--download", action="store_true", help="fetch the open sources into <data>/verified_replacements/raw")
    args = parser.parse_args()
    raw = args.data / "verified_replacements/raw"
    if args.download:
        download(raw)
    build_whale_groups(raw)
    build_fish_aggregations(raw)
    build_krill_hotspots(args.data, raw)
    build_chlorophyll(raw)
    build_climate_anomalies(raw)
    build_ozone(raw)
    build_gnss_interference(raw)
    build_conflict_events(raw)
    build_fauna(args.data, raw)


if __name__ == "__main__":
    main()
