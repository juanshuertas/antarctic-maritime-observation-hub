"""Capa «Fotos de personas»: fotos georreferenciadas con licencia abierta al sur de 60 S.

Entrada: el catálogo de scripts/fetch_people_photos.py. Si una fuente falló en esa corrida, se conservan
sus fotos ya publicadas.
Solo guarda enlaces, licencia y crédito; las imágenes se piden a su sitio de origen cuando alguien
abre la ficha. Descarta lo que no tenga autor o licencia (la atribución es obligatoria).

    python scripts/build_people_photos_layer.py catalogo.json
"""
import collections
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/web/public/data/science/people_photos.geojson"
OPEN = re.compile(r"^(CC0|CC BY( |-SA )|Public domain)", re.I)

source = Path(sys.argv[1])
features, skipped = [], collections.Counter()
catalog = json.loads(source.read_bytes())
ORIGIN = {"GBIF": "iNaturalist/GBIF"}
kept = {ORIGIN.get(name, name) for name in catalog.get("failed", {})}
if kept and OUT.exists():
    features = [f for f in json.loads(OUT.read_bytes())["features"] if f["properties"]["origin"] in kept]
for item in catalog["items"]:
    if item["lat"] > -60:
        skipped["al norte de 60 S"] += 1
        continue
    if not item.get("rights_holder") or not OPEN.match(item.get("license") or ""):
        skipped["sin autor o licencia abierta"] += 1
        continue
    if item["source"] == "GBIF":
        thumb = item["media_url"].replace("/original.", "/medium.")
        title = item.get("species") or "Observación de biodiversidad"
        if not thumb.startswith("https://inaturalist-open-data.s3.amazonaws.com/"):
            thumb = None
    elif item["source"] == "Flickr":
        thumb, title = item["media_url"], item["title"]
    else:
        name = item["title"].removeprefix("File:")
        thumb = f"https://commons.wikimedia.org/wiki/Special:FilePath/{quote(name)}?width=500"
        title = name.rsplit(".", 1)[0].replace("_", " ")
        if not name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
            thumb = None
    if not str(item.get("reference", "")).startswith("https://"):
        skipped["sin enlace https a la fuente"] += 1
        continue
    features.append({"type": "Feature",
                     "geometry": {"type": "Point", "coordinates": [round(item["lon"], 5), round(item["lat"], 5)]},
                     "properties": {"id": item["id"], "title": title[:140], "origin": ORIGIN.get(item["source"], item["source"]),
                                    "date": (re.search(r"\d{4}(-\d{2}(-\d{2})?)?", item.get("date") or "") or [""])[0],
                                    "approx": item.get("coordinate_precision") == "search_site_center_10km", "author": re.sub(r"<[^>]+>", "", item["rights_holder"])[:120],
                                    "license": item["license"], "source_url": item["reference"], "thumb_url": thumb}})
features.sort(key=lambda f: f["properties"]["id"])
doc = {"type": "FeatureCollection",
       "metadata": {"source": "GBIF.org (iNaturalist y otros), Wikimedia Commons y, si hay clave, Flickr", "input_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                    "note": "Presencia de una foto, no abundancia de especies ni número de visitantes.", "skipped": dict(skipped), "kept_from_previous": sorted(kept)},
       "features": features}
payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
OUT.write_bytes(payload)
print(len(features), dict(skipped), collections.Counter(f["properties"]["origin"] for f in features), len(payload), hashlib.sha256(payload).hexdigest())
