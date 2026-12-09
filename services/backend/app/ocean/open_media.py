"""Openly licensed photos from public platforms and OLEA's own drone shots (FieldFly).

Sources and rules:
  * Wikimedia Commons (geosearch around stations and ports) and iNaturalist (observations south
    of 60 S) through their public APIs; Flickr only if ``FLICKR_API_KEY`` is configured.
  * Kept only with a licence that allows redistribution: CC0, Public Domain Mark, CC BY, CC BY-SA.
    NC and ND licences and "all rights reserved" are skipped. Each item carries its licence and
    the attribution the licence requires; no profile data beyond that.
  * Instagram, Facebook, X and TikTok are not used: their terms forbid automated collection and
    their media mix in private people.
  * People are never detected or counted (see ``vision.py``).
FieldFly drone shots are OLEA's own field records in this repository and are analysed the same way.
"""
from __future__ import annotations

import html
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from . import vision
from .common import http_get, iso, sha256_bytes

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
INAT_API = "https://api.inaturalist.org/v1/observations"
FLICKR_API = "https://api.flickr.com/services/rest/"
SITES = (  # (name, lat, lon) — stations, ports and gateways in the observatory
    ("Bahía Fildes / isla Rey Jorge", -62.20, -58.96), ("Base Esperanza", -63.40, -56.99),
    ("Estación Palmer", -64.77, -64.05), ("Puerto Lockroy", -64.825, -63.494),
    ("Estación Rothera", -67.57, -68.13), ("Ushuaia", -54.81, -68.30), ("Punta Arenas", -53.16, -70.91),
    ("Estación McMurdo", -77.846, 166.668), ("Estación Casey", -66.28, 110.53), ("Grytviken", -54.28, -36.51),
)
MAX_ITEMS = 120


def licence_ok(name: str | None) -> bool:
    """True only for CC0, public domain, CC BY and CC BY-SA (any version or port); NC/ND never."""
    if not name:
        return False
    text = name.strip().lower().replace("_", " ")
    tokens = [t for t in re.split(r"[\s\-/]+", text) if t]
    if any(t in ("nc", "nd") for t in tokens) or "all rights" in text or "rights reserved" in text and "no rights" not in text:
        return False
    if tokens[:1] in (["cc0"], ["pdm"]) or text.startswith(("public domain", "cc zero", "cc-zero")) or "no rights reserved" in text:
        return True
    return tokens[:2] == ["cc", "by"] and all(t in ("sa",) or re.fullmatch(r"\d(\.\d)?|[a-z]{2}", t) for t in tokens[2:])


def _clean(text: str | None) -> str | None:
    if not text:
        return None
    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()[:200] or None


def commons_items(now: datetime, getter: Callable[..., bytes], days: int = 730) -> list[dict[str, Any]]:
    cutoff = now - timedelta(days=days)
    seen, items = set(), []
    for site, lat, lon in SITES:
        params = {"action": "query", "format": "json", "generator": "geosearch", "ggscoord": f"{lat}|{lon}",
                  "ggsradius": 10000, "ggsnamespace": 6, "ggslimit": 50, "prop": "imageinfo|coordinates",
                  "iiprop": "url|extmetadata|timestamp|mime", "iiurlwidth": 960}
        time.sleep(1.5)  # Wikimedia API etiquette for unauthenticated clients
        pages = json.loads(getter(COMMONS_API, {**params, "maxlag": 5}, timeout=60)).get("query", {}).get("pages", {})
        for page in pages.values():
            info = (page.get("imageinfo") or [{}])[0]
            meta = info.get("extmetadata") or {}
            lic = (meta.get("LicenseShortName") or {}).get("value")
            uploaded = info.get("timestamp")
            if (page["pageid"] in seen or not licence_ok(lic) or not str(info.get("mime", "")).startswith("image/")
                    or not uploaded or datetime.fromisoformat(uploaded.replace("Z", "+00:00")) < cutoff):
                continue
            seen.add(page["pageid"])
            coord = (page.get("coordinates") or [{}])[0]
            items.append({
                "source": "Wikimedia Commons", "id": f"commons:{page['pageid']}", "site": site,
                "title": page.get("title"), "page": info.get("descriptionurl"), "media_url": info.get("thumburl") or info.get("url"),
                "licence": lic, "licence_url": (meta.get("LicenseUrl") or {}).get("value"),
                "attribution": _clean((meta.get("Artist") or {}).get("value")),
                "taken": _clean((meta.get("DateTimeOriginal") or {}).get("value")), "published": uploaded,
                "lat": coord.get("lat", lat), "lon": coord.get("lon", lon), "detect": True,
            })
    return items


def inaturalist_items(now: datetime, getter: Callable[..., bytes], days: int = 30) -> list[dict[str, Any]]:
    params = {"swlat": -90, "swlng": -180, "nelat": -60, "nelng": 180, "photos": "true",
              "photo_license": "cc0,cc-by,cc-by-sa", "d1": (now - timedelta(days=days)).date().isoformat(),
              "order_by": "observed_on", "order": "desc", "per_page": 50}
    results = json.loads(getter(INAT_API, params, timeout=60)).get("results", [])
    items = []
    for obs in results:
        photo = next((p for p in obs.get("photos", []) if licence_ok(p.get("license_code"))), None)
        if not photo or not obs.get("geojson"):
            continue
        lon, lat = obs["geojson"]["coordinates"]
        taxon = obs.get("taxon") or {}
        items.append({
            "source": "iNaturalist", "id": f"inat:{obs['id']}", "site": obs.get("place_guess"),
            "title": taxon.get("preferred_common_name") or taxon.get("name"), "scientific_name": taxon.get("name"),
            "page": obs.get("uri"), "media_url": (photo.get("url") or "").replace("square", "medium"),
            "licence": photo.get("license_code"), "attribution": photo.get("attribution"),
            "taken": obs.get("observed_on"), "published": obs.get("created_at"),
            "lat": lat, "lon": lon, "detect": False,     # wildlife records: descriptors only
        })
    return items


def flickr_items(now: datetime, getter: Callable[..., bytes], days: int = 30) -> list[dict[str, Any]]:
    key = os.environ.get("FLICKR_API_KEY")
    if not key:
        return []
    licences = {"4": "CC BY 2.0", "5": "CC BY-SA 2.0", "9": "CC0 1.0", "10": "Public Domain Mark"}
    params = {"method": "flickr.photos.search", "api_key": key, "format": "json", "nojsoncallback": 1,
              "bbox": "-180,-90,180,-60", "license": ",".join(licences), "has_geo": 1, "media": "photos",
              "min_upload_date": int((now - timedelta(days=days)).timestamp()), "per_page": 100,
              "extras": "geo,license,owner_name,date_taken,date_upload,url_m"}
    photos = json.loads(getter(FLICKR_API, params, timeout=60)).get("photos", {}).get("photo", [])
    return [{
        "source": "Flickr", "id": f"flickr:{p['id']}", "site": None, "title": p.get("title"),
        "page": f"https://www.flickr.com/photos/{p['owner']}/{p['id']}", "media_url": p.get("url_m"),
        "licence": licences.get(str(p.get("license"))), "attribution": p.get("ownername"),
        "taken": p.get("datetaken"), "published": iso(datetime.fromtimestamp(int(p["dateupload"]), timezone.utc)),
        "lat": float(p["latitude"]), "lon": float(p["longitude"]), "detect": True,
    } for p in photos if p.get("url_m") and str(p.get("license")) in licences]


def fieldfly_items(repo: Path) -> list[dict[str, Any]]:
    records = repo / "research/olea_catalog/field_ground_truth/records"
    items = []
    for path in sorted(records.glob("fieldfly-*.json")):
        feature = json.loads(path.read_text(encoding="utf-8"))
        media = feature.get("properties", {}).get("media")
        if not media:
            continue
        lon, lat = feature["geometry"]["coordinates"]
        items.append({
            "source": "FieldFly (dron OLEA)", "id": f"fieldfly:{feature.get('id')}", "site": None, "title": path.stem,
            "page": None, "media_path": str(Path("research/olea_catalog/field_ground_truth") / media),
            "licence": "OLEA (registro propio)", "attribution": "OLEA FieldFly",
            "taken": feature["properties"].get("timestamp"), "published": None, "lat": lat, "lon": lon,
            "altitude_m": feature["properties"].get("altitude"), "declared_sha256": feature["properties"].get("sha256"),
            "detect": True,
        })
    return items


def analyse_items(items: list[dict[str, Any]], previous: dict[str, Any], thumbs_dir: Path, repo: Path,
                  getter: Callable[..., bytes], detect: bool = True) -> list[dict[str, Any]]:
    out = []
    for item in items[:MAX_ITEMS]:
        prev = previous.get(item["id"])
        if prev and prev.get("analysis"):
            out.append({**item, **{k: prev[k] for k in ("sha256", "analysis", "thumbnail") if k in prev}})
            continue
        try:
            data = (repo / item["media_path"]).read_bytes() if item.get("media_path") else getter(item["media_url"], timeout=60)
            digest = sha256_bytes(data)
            if item.get("declared_sha256") and item["declared_sha256"] != digest:
                raise ValueError("SHA-256 does not match the FieldFly record")
            analysis = vision.analyse(data, detect=detect and item["detect"])
            thumb = vision.thumbnail_jpeg(data)
            thumbs_dir.mkdir(parents=True, exist_ok=True)
            name = f"{digest[:24]}.jpg"
            (thumbs_dir / name).write_bytes(thumb)
            out.append({**item, "sha256": digest, "analysis": analysis,
                        "thumbnail": {"file": name, "sha256": sha256_bytes(thumb)}})
        except Exception as exc:
            out.append({**item, "status": "unavailable", "reason": f"{type(exc).__name__}: {str(exc)[:160]}"})
    return out


def run(now: datetime, repo: Path, out_dir: Path, previous_product: dict[str, Any] | None,
        getter: Callable[..., bytes] = http_get, detect: bool = True) -> dict[str, Any]:
    previous = {i["id"]: i for i in (previous_product or {}).get("items", [])}
    collected, errors = [], {}
    for name, fn in (("commons", lambda: commons_items(now, getter)), ("inaturalist", lambda: inaturalist_items(now, getter)),
                     ("flickr", lambda: flickr_items(now, getter))):
        try:
            collected.extend(fn())
        except Exception as exc:
            errors[name] = f"{type(exc).__name__}: {str(exc)[:160]}"
    drone = fieldfly_items(repo)
    collected.sort(key=lambda i: i.get("published") or "", reverse=True)
    thumbs = out_dir / "media/thumbs"
    items = analyse_items(drone + collected, previous, thumbs, repo, getter, detect)
    keep = {i["thumbnail"]["file"] for i in items if i.get("thumbnail")}
    for old in thumbs.glob("*.jpg") if thumbs.exists() else []:
        if old.name not in keep:
            old.unlink()
    return {
        "product": "olea_open_media_monitor", "generated_utc": iso(now), "kind": "observation_metrics",
        "rules": {
            "licences_kept": ["CC0", "Public Domain Mark", "CC BY", "CC BY-SA"],
            "excluded": "NC, ND, todos los derechos reservados; Instagram, Facebook, X y TikTok (sus términos prohíben la recolección automática)",
            "people": "no se detectan, cuentan ni guardan personas",
            "thumbnails": "miniatura JPEG de 480 px con su licencia y atribución; el original queda en la plataforma",
            "flickr": "activo" if os.environ.get("FLICKR_API_KEY") else "inactivo: falta FLICKR_API_KEY (secreto del repositorio)",
        },
        "source_errors": errors,
        "counts": {"fieldfly": len(drone), "open_platforms": len(collected)},
        "items": items,
    }
