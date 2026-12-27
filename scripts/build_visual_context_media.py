"""Build a real, licensed visual-context catalog (photos near Antarctic landing sites and
stations) from the local cache populated by download_all_local_sources.py.

Fuentes (ver claude/OLEA_FUENTES_ABIERTAS_CONTEXTO_VISUAL_ANTARTIDA_2026-12-02.md):
- GBIF (occurrence/search, mediaType=StillImage, license CC0/CC-BY) -- fotos reales de
  observaciones de ciencia ciudadana (iNaturalist research-grade) al sur de 50 S, con la
  licencia declarada por el propio autor en cada registro.
- Wikimedia Commons (geosearch como generador, radio 10 km = maximo permitido por la API)
  en 10 sitios reales de desembarco/estacion: cada archivo lleva su propia licencia CC
  explicita leida de extmetadata.LicenseShortName.

Cero datos sinteticos: cada item lleva su URL de origen, licencia y, cuando existe,
titular de derechos. Ningun campo se rellena ni se infiere.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

COMMONS_SITES = {
    "whalers_bay_deception": (-62.983, -60.567, "Whalers Bay, isla Decepcion"),
    "neko_harbour": (-64.837, -62.55, "Neko Harbour"),
    "paradise_harbour": (-64.859, -62.871, "Paradise Harbour"),
    "port_lockroy": (-64.824, -63.496, "Port Lockroy"),
    "cuverville_island": (-64.688, -62.638, "Isla Cuverville"),
    "half_moon_island": (-62.597, -59.917, "Isla Media Luna"),
    "ushuaia_port": (-54.8019, -68.3029, "Puerto de Ushuaia (salida de cruceros)"),
    "palmer_station": (-64.7736, -64.0528, "Estacion Palmer (EE. UU.)"),
    "mcmurdo_station": (-77.8419, 166.6863, "Estacion McMurdo (EE. UU.)"),
    "king_george_island": (-62.0, -58.4, "Isla Rey Jorge / Estacion Comandante Ferraz"),
}
STRIP_HTML = re.compile(r"<[^>]+>")


def strip_html(value):
    return STRIP_HTML.sub("", value or "").strip() or None


def load(cache, name):
    path = cache / name
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf8"))


def gbif_items(cache, filename, license_label):
    doc = load(cache, filename)
    if not doc:
        return []
    items = []
    for row in doc.get("results", []):
        lon, lat = row.get("decimalLongitude"), row.get("decimalLatitude")
        if lon is None or lat is None:
            continue
        media = row.get("extensions", {}).get("http://rs.gbif.org/terms/1.0/Multimedia", [])
        for m in media:
            if m.get("http://purl.org/dc/terms/type") != "StillImage":
                continue
            items.append({
                "id": f"gbif:{row['key']}:{len(items)}",
                "source": "GBIF",
                "dataset_key": row.get("datasetKey"),
                "occurrence_key": row["key"],
                "lon": lon, "lat": lat,
                "species": row.get("species") or row.get("scientificName"),
                "class": row.get("class"),
                "date": row.get("eventDate"),
                "media_url": m.get("http://purl.org/dc/terms/identifier"),
                "media_type": "StillImage",
                "license": license_label,
                "rights_holder": m.get("http://purl.org/dc/terms/rightsHolder") or m.get("http://purl.org/dc/terms/creator"),
                "reference": m.get("http://purl.org/dc/terms/references"),
            })
    return items


def commons_items(cache):
    items = []
    for site, (lon, lat, label) in COMMONS_SITES.items():
        doc = load(cache, f"media/commons_{site}.json")
        if not doc:
            continue
        pages = doc.get("query", {}).get("pages", {})
        for page in pages.values():
            infos = page.get("imageinfo") or []
            if not infos:
                continue
            info = infos[0]
            meta = info.get("extmetadata", {})
            license_name = meta.get("LicenseShortName", {}).get("value")
            if not license_name or license_name.lower() in ("all rights reserved",):
                continue
            gps_lat = meta.get("GPSLatitude", {}).get("value")
            gps_lon = meta.get("GPSLongitude", {}).get("value")
            items.append({
                "id": f"commons:{page['pageid']}",
                "source": "Wikimedia Commons",
                "site": site, "site_label": label,
                # Coordenadas del archivo si Commons las expone (EXIF/SDC); si no, se usa el
                # centro de busqueda del sitio (radio 10 km) como aproximacion documentada.
                "lon": float(gps_lon) if gps_lon else lon,
                "lat": float(gps_lat) if gps_lat else lat,
                "coordinate_precision": "exif_or_structured" if gps_lat else "search_site_center_10km",
                "title": page.get("title"),
                "date": meta.get("DateTimeOriginal", {}).get("value") or meta.get("DateTime", {}).get("value"),
                "media_url": info.get("url"),
                "media_type": "StillImage",
                "license": license_name,
                "rights_holder": strip_html(meta.get("Artist", {}).get("value") or meta.get("Credit", {}).get("value")),
                "reference": info.get("descriptionurl"),
            })
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path(r"C:/AMOH/data/external_sources"))
    args = parser.parse_args()
    cache = args.cache

    items = []
    seen = set()
    for item in (gbif_items(cache, "media/gbif_photos_cc0.json", "CC0 1.0")
                 + gbif_items(cache, "media/gbif_photos_ccby.json", "CC BY 4.0")
                 + commons_items(cache)):
        if item["id"] in seen:
            continue
        seen.add(item["id"])
        items.append(item)
    if not items:
        raise ValueError("No se encontraron items reales -- no se publica un archivo vacio como si fuera dato")

    by_source = {}
    for item in items:
        by_source[item["source"]] = by_source.get(item["source"], 0) + 1

    zenodo = load(cache, "media/iaato_tourism_zenodo_record.json") or {}
    blocked = []
    if zenodo.get("metadata", {}).get("access_right") == "embargoed":
        blocked.append({
            "name": "IAATO tourism spatio-temporal dataset (Zenodo)",
            "doi": zenodo.get("doi"),
            "reason": "embargoed",
            "embargo_date": zenodo.get("metadata", {}).get("embargo_date"),
        })

    doc = {
        "method": "GBIF occurrence/search (mediaType=StillImage, license CC0_1_0/CC_BY_4_0, "
                  "decimalLatitude -90,-50) + Wikimedia Commons geosearch (generator, radio 10 km, "
                  "10 sitios reales de desembarco/estacion). Ver "
                  "claude/OLEA_FUENTES_ABIERTAS_CONTEXTO_VISUAL_ANTARTIDA_2026-12-02.md.",
        "counts_by_source": by_source,
        "blocked_sources": blocked,
        "items": items,
    }
    payload = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    out = ROOT / "apps/web/public/data/science/visual_context_media.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(payload)
    result = {"path": str(out.relative_to(ROOT)).replace("\\", "/"), "bytes": len(payload),
              "sha256": hashlib.sha256(payload).hexdigest(), "counts": by_source,
              "total_items": len(items), "blocked_sources": blocked}
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
