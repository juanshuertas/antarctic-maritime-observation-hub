"""Conectores opcionales con clave: Windy Webcams, YouTube y Mapillary. Sin clave: «sin_clave», nunca resultados simulados.

Las claves se leen del entorno (WINDY_API_KEY, YOUTUBE_API_KEY, MAPILLARY_TOKEN), van solo al proveedor y no
se escriben en ninguna salida. YouTube hace una búsqueda por corrida (rota de zona) para no gastar el cupo diario.

  python scripts/collect_optional_media.py --bases bases_antarticas_olea.geojson --out data/live
"""
import argparse, json, os, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ZONES = [("Península Antártica", -62.2, -58.9), ("Mar de Ross", -77.8, 166.7), ("Mawson y Davis", -67.6, 62.9), ("Casey", -66.3, 110.5), ("Tierra de la Reina Maud", -70.7, -8.3)]


def get(url, headers=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "OLEA-observatory/1.0", **(headers or {})}), timeout=30) as r:
        return json.load(r)


def windy(key):
    out = {}
    for _, lat, lon in ZONES:
        q = urllib.parse.urlencode({"nearby": f"{lat},{lon},250", "limit": 25, "include": "location,urls"})
        for w in get(f"https://api.windy.com/webcams/api/v3/webcams?{q}", {"x-windy-api-key": key}).get("webcams", []):
            if w["location"]["latitude"] < -50:
                out[w["webcamId"]] = {"source": "Windy Webcams", "title": w["title"], "lat": w["location"]["latitude"], "lon": w["location"]["longitude"], "url": (w.get("urls") or {}).get("detail") or f"https://www.windy.com/webcams/{w['webcamId']}", "updated": w.get("lastUpdatedOn")}
        time.sleep(1)
    return list(out.values())


def youtube(key):
    name, lat, lon = ZONES[int(time.time() // 10800) % len(ZONES)]
    q = urllib.parse.urlencode({"part": "snippet", "type": "video", "order": "date", "maxResults": 25, "location": f"{lat},{lon}", "locationRadius": "1000km", "key": key})
    return [{"source": "YouTube", "title": v["snippet"]["title"], "zone": name, "url": f"https://www.youtube.com/watch?v={v['id']['videoId']}", "updated": v["snippet"]["publishedAt"]} for v in get(f"https://www.googleapis.com/youtube/v3/search?{q}").get("items", [])]


def mapillary(token, bases):
    out = []
    for f in bases:
        lon, lat = f["geometry"]["coordinates"]; d = .02
        q = urllib.parse.urlencode({"fields": "id,captured_at,computed_geometry", "bbox": f"{lon - d},{lat - d},{lon + d},{lat + d}", "limit": 3})
        for i in get(f"https://graph.mapillary.com/images?{q}", {"Authorization": f"OAuth {token}"}).get("data", []):
            c = (i.get("computed_geometry") or {}).get("coordinates")
            if c:
                out.append({"source": "Mapillary", "title": f["properties"]["base"], "lat": c[1], "lon": c[0], "url": f"https://www.mapillary.com/app/?pKey={i['id']}", "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(i["captured_at"] / 1000))})
        time.sleep(.2)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bases", type=Path, required=True); ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args(); a.out.mkdir(parents=True, exist_ok=True)
    bases = json.loads(a.bases.read_text(encoding="utf8"))["features"] if a.bases.exists() else []
    items, connectors = [], []
    for name, env, job in (("Windy Webcams", "WINDY_API_KEY", windy), ("YouTube", "YOUTUBE_API_KEY", youtube), ("Mapillary", "MAPILLARY_TOKEN", lambda k: mapillary(k, bases))):
        key, entry = os.environ.get(env), {"name": name, "status": "sin_clave", "needs": env, "count": 0}
        if key:
            try:
                rows = job(key); items += rows; entry.update(status="ok" if rows else "sin_detecciones", count=len(rows))
            except Exception as error:  # sin el texto del error: podría contener la URL con la clave
                entry.update(status="error", detail=f"HTTP {error.code}" if isinstance(error, urllib.error.HTTPError) else type(error).__name__)
        connectors.append(entry); print(name, entry["status"], entry["count"])
    (a.out / "media_status.json").write_text(json.dumps({"run_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "connectors": connectors, "items": items}, ensure_ascii=False, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
