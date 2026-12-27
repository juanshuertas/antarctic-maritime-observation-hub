"""Descarga metadatos de fotos con licencia abierta tomadas al sur de 60 S y arma la capa del mapa.

Fuentes sin clave: iNaturalist vía GBIF, y Wikimedia Commons alrededor de los puntos ya publicados en
``olea_visual_coverage.geojson``. Con FLICKR_API_KEY en el entorno suma Flickr. No descarga las imágenes,
no lee perfiles ni comentarios y no usa plataformas que prohíben la extracción automática.

    python scripts/fetch_people_photos.py catalogo.json          # solo el catálogo
    python scripts/build_people_photos_layer.py catalogo.json    # capa del mapa
    python scripts/validate_public_data.py --register            # huella
"""
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AGENT = "OLEA-Observatory/1.0 (https://github.com/juanshuertas/antarctic-maritime-observation-hub)"
FLICKR = {"4": "CC BY 2.0", "5": "CC BY-SA 2.0", "9": "CC0 1.0", "10": "Public domain", "11": "CC BY 4.0", "12": "CC BY-SA 4.0"}


def get(url, params, tries=3):
    request = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"User-Agent": AGENT})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503) or attempt == tries - 1:
                raise RuntimeError(f"{url}: HTTP {error.code}") from None  # sin la URL: puede llevar la clave
            time.sleep(min(60, int(error.headers.get("Retry-After") or 5 * (attempt + 1))))


def gbif():
    def ask(code, offset, limit=300):
        return get("https://api.gbif.org/v1/occurrence/search", {
            "mediaType": "StillImage", "license": code, "decimalLatitude": "-90,-60", "hasCoordinate": "true",
            "basisOfRecord": "HUMAN_OBSERVATION", "limit": limit, "offset": offset})

    items = []
    for code in ("CC0_1_0", "CC_BY_4_0"):
        total = min(ask(code, 0, 0)["count"], 100_000)  # tope de paginación de GBIF
        with ThreadPoolExecutor(3) as pool:
            pages = list(pool.map(lambda offset: ask(code, offset), range(0, total, 300)))
        for page in pages:
            for row in page["results"]:
                for index, media in enumerate(row.get("media", [])[:1]):
                    # La licencia de la foto puede ser más estricta que la del registro: manda la de la foto.
                    text = (media.get("license") or "").lower()
                    if "publicdomain" in text or "cc0" in text:
                        license_name = "CC0 1.0"
                    elif re.search(r"licenses/by/|cc[ _-]?by[ _-]4", text):
                        license_name = "CC BY 4.0"
                    else:
                        continue
                    items.append({"id": f"gbif:{row['key']}:{index}", "source": "GBIF", "lon": row["decimalLongitude"],
                                  "lat": row["decimalLatitude"], "species": row.get("species") or row.get("scientificName"),
                                  "date": row.get("eventDate"), "media_url": media.get("identifier", ""), "license": license_name,
                                  "rights_holder": media.get("rightsHolder") or media.get("creator") or row.get("recordedBy"),
                                  "reference": media.get("references") or f"https://www.gbif.org/occurrence/{row['key']}"})
    return items


def commons():
    points = json.loads((ROOT / "apps/web/public/data/science/olea_visual_coverage.geojson").read_bytes())["features"]
    cells = {}
    for f in points:
        lon, lat = f["geometry"]["coordinates"][:2]
        if lat <= -60:
            cells.setdefault((round(lon * 5), round(lat * 10)), (lon, lat))
    items = {}
    started = time.monotonic()
    for lon, lat in cells.values():
        if time.monotonic() - started > 240:
            raise RuntimeError("está limitando las consultas; se deja para otra corrida")
        page = get("https://commons.wikimedia.org/w/api.php", {
            "action": "query", "format": "json", "generator": "geosearch", "ggsnamespace": 6, "ggsradius": 10000,
            "ggslimit": 50, "ggscoord": f"{lat}|{lon}", "prop": "imageinfo|coordinates", "iiprop": "url|extmetadata",
            "iiextmetadatafilter": "LicenseShortName|Artist|DateTimeOriginal", "colimit": 50, "maxlag": 5})
        for p in page.get("query", {}).get("pages", {}).values():
            info, where = (p.get("imageinfo") or [None])[0], (p.get("coordinates") or [None])[0]
            if not info or not where:
                continue
            meta = {k: html.unescape(re.sub(r"<[^>]+>", "", str(v.get("value", "")))).strip()
                    for k, v in info.get("extmetadata", {}).items()}
            items[p["pageid"]] = {"id": f"commons:{p['pageid']}", "source": "Wikimedia Commons", "lon": where["lon"],
                                  "lat": where["lat"], "title": p["title"], "date": meta.get("DateTimeOriginal"),
                                  "media_url": info["url"], "license": meta.get("LicenseShortName"),
                                  "rights_holder": meta.get("Artist"), "reference": info["descriptionurl"]}
        time.sleep(1)
    return list(items.values())


def flickr(key):
    items = []
    for page in range(1, 9):
        data = get("https://api.flickr.com/services/rest/", {
            "method": "flickr.photos.search", "api_key": key, "format": "json", "nojsoncallback": 1, "bbox": "-180,-90,180,-60",
            "license": ",".join(FLICKR), "content_type": 1, "safe_search": 1, "min_taken_date": "2000-01-01", "per_page": 250, "page": page,
            "extras": "geo,license,date_taken,owner_name,url_z"})
        if data.get("stat") != "ok":
            raise RuntimeError(f"Flickr: {data.get('message')}")
        for p in data["photos"]["photo"]:
            if p.get("url_z"):
                items.append({"id": f"flickr:{p['id']}", "source": "Flickr", "lon": float(p["longitude"]), "lat": float(p["latitude"]),
                              "title": p.get("title") or "Foto", "date": p.get("datetaken"), "media_url": p["url_z"],
                              "license": FLICKR[str(p["license"])], "rights_holder": p.get("ownername"),
                              "reference": f"https://www.flickr.com/photos/{p['owner']}/{p['id']}"})
        if page >= data["photos"]["pages"]:
            break
        time.sleep(1)
    return items


if __name__ == "__main__":
    out = Path(sys.argv[1])
    sources = {"GBIF": gbif, "Wikimedia Commons": commons}
    if os.environ.get("FLICKR_API_KEY"):
        sources["Flickr"] = lambda: flickr(os.environ["FLICKR_API_KEY"])
    items, failed = [], {}
    for name, fetch in sources.items():
        try:
            rows = fetch()
            items += rows
            print(f"{name}: {len(rows)} fotos")
        except Exception as error:  # una fuente caída no tumba a las demás, pero queda escrita
            failed[name] = str(error)
            print(f"{name}: SIN DATO ({error})")
    if not items:
        raise SystemExit(f"Ninguna fuente respondió: {failed}")
    # La capa conserva lo ya publicado de las fuentes caídas (build_people_photos_layer.py).
    out.write_text(json.dumps({"items": items, "failed": failed}, ensure_ascii=False), encoding="utf8")
