#!/usr/bin/env python3
"""Actividad reciente: dónde se está publicando sobre la Antártida, como mapa de calor.

Fuentes públicas y sin clave: iNaturalist (observaciones con posición), Mastodon y Bluesky (publicaciones
que nombran un lugar). Snapchat no ofrece su mapa por API, e Instagram, Facebook, X y TikTok prohíben la
recolección automática: no se usan.

Reglas de privacidad: solo sale el conteo por celda y por lugar, con al menos 24 horas de retraso; nunca
nombres, perfiles, textos ni enlaces a personas. Las celdas miden un grado de longitud por medio de latitud.
La única foto que acompaña a una celda es de naturaleza, de iNaturalist, con licencia abierta y su crédito.

    python scripts/collect_social_pulse.py --bases bases_antarticas_olea.geojson --out data/live
"""
import argparse
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

DAYS, DELAY_H = 30, 24
OPEN = {"cc0": "CC0", "cc-by": "CC BY", "cc-by-sa": "CC BY-SA"}
TAGS = ("antarctica", "antartida", "antarctic", "antarktis", "antarctique", "southernocean")
PLACES = {  # nombres que casi no se usan para otra cosa
    "deception island": (-60.65, -62.97), "isla decepcion": (-60.65, -62.97), "port lockroy": (-63.49, -64.83), "lemaire channel": (-63.95, -65.08), "paradise harbour": (-62.88, -64.85), "paradise harbor": (-62.88, -64.85),
    "cuverville": (-62.63, -64.68), "neko harbour": (-62.53, -64.84), "neko harbor": (-62.53, -64.84), "elephant island": (-55.18, -61.13), "half moon island": (-59.91, -62.59), "drake passage": (-65.0, -58.5), "paso drake": (-65.0, -58.5),
    "south georgia": (-36.5, -54.4), "grytviken": (-36.51, -54.28), "mcmurdo": (166.67, -77.85), "ross ice shelf": (180.0, -81.0), "ross sea": (-175.0, -75.0), "weddell sea": (-45.0, -72.0), "gerlache strait": (-62.3, -64.5), "estrecho de gerlache": (-62.3, -64.5),
    "king george island": (-58.4, -62.03), "livingston island": (-60.5, -62.6), "isla livingston": (-60.5, -62.6), "south pole station": (0.0, -90.0), "thwaites": (-106.8, -75.5), "pine island glacier": (-100.0, -75.2), "torgersen island": (-64.07, -64.77), "ushuaia": (-68.3, -54.8), "cape adare": (170.2, -71.3), "macquarie island": (158.94, -54.62), "heard island": (73.5, -53.1),
}


def plain(text):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFD", re.sub(r"<[^>]+>", " ", text or "")).encode("ascii", "ignore").decode().lower())


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "OLEA-observatory/1.0 (+https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/)"}), timeout=40) as r:
        return json.load(r)


def gazetteer(bases):
    """Una base se reconoce solo con «base» o «station» al lado: Scott, Davis o Brown son también apellidos."""
    out = [(re.compile(rf"\b{re.escape(k)}\b"), k.title(), v) for k, v in PLACES.items()]
    for f in bases:
        name = plain(f["properties"]["base"]).strip()
        if len(name) > 3:
            out.append((re.compile(rf"\b(?:{re.escape(name)} (?:research )?(?:station|base)|(?:base|estacion|station) {re.escape(name)})\b"), f["properties"]["base"], tuple(f["geometry"]["coordinates"][:2])))
    return out


def locate(text, places):
    """Un solo lugar por publicación: el primero que nombra."""
    found = [(m.start(), name, at) for rule, name, at in places if (m := rule.search(text))]
    return min(found)[1:] if found else None


def inaturalist(start, stop):
    rows, last = [], 0
    for _ in range(12):  # hasta 2400 observaciones, de más vieja a más nueva por identificador
        q = urllib.parse.urlencode({"nelat": -50, "nelng": 180, "swlat": -90, "swlng": -180, "d1": start.date(), "d2": stop.date(), "geo": "true", "per_page": 200, "order_by": "id", "order": "asc", "id_above": last})
        page = get(f"https://api.inaturalist.org/v1/observations?{q}")["results"]
        for o in page:
            if o.get("captive") or not o.get("geojson"):
                continue
            lon, lat = o["geojson"]["coordinates"]; photo = None
            for p in o.get("photos") or []:
                if p.get("license_code") in OPEN and (o.get("taxon") or {}).get("iconic_taxon_name") != "Homo sapiens" and (o.get("taxon") or {}).get("name") != "Homo sapiens":
                    photo = {"media_url": p["url"].replace("square", "small"), "licence": OPEN[p["license_code"]], "attribution": re.sub(r"\s+", " ", p.get("attribution") or "")[:140], "page": o["uri"], "faves": o.get("faves_count") or 0}
                    break
            rows.append({"lon": lon, "lat": lat, "who": f"i{o['user']['id']}", "source": "iNaturalist", "place": None, "photo": photo})
        if len(page) < 200:
            break
        last = page[-1]["id"]; time.sleep(1.1)
    return rows


def mastodon(start, stop, places):
    rows = {}
    for tag in TAGS:
        before = ""
        for _ in range(6):
            page = get(f"https://mastodon.social/api/v1/timelines/tag/{tag}?limit=40{before}")
            for p in page:
                when = datetime.fromisoformat(p["created_at"].replace("Z", "+00:00")); at = locate(plain(p["content"]), places)
                if at and start <= when <= stop and not p.get("sensitive"):
                    rows[p["uri"]] = {"lon": at[1][0], "lat": at[1][1], "who": f"m{p['account']['url']}", "source": "Mastodon", "place": at[0], "photo": None}
            if len(page) < 40 or datetime.fromisoformat(page[-1]["created_at"].replace("Z", "+00:00")) < start:
                break
            before = f"&max_id={page[-1]['id']}"; time.sleep(1.1)
    return list(rows.values())


def bluesky(start, stop, places):
    rows = {}
    for word in ("antarctica", "antártida", "\"port lockroy\"", "\"south georgia\" penguin", "mcmurdo station", "\"deception island\""):
        until = stop  # sin cuenta solo se permite la primera página: se avanza moviendo la fecha final
        for _ in range(6):
            q = urllib.parse.urlencode({"q": word, "limit": 100, "sort": "latest", "since": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "until": until.strftime("%Y-%m-%dT%H:%M:%SZ")})
            posts = get(f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{q}").get("posts", [])
            for p in posts:
                at = locate(plain(p["record"].get("text")), places)
                if at and not p.get("labels"):
                    rows[p["uri"]] = {"lon": at[1][0], "lat": at[1][1], "who": f"b{p['author']['did']}", "source": "Bluesky", "place": at[0], "photo": None}
            time.sleep(1.1)
            if len(posts) < 60:
                break
            earlier = datetime.fromisoformat(posts[-1]["indexedAt"].replace("Z", "+00:00"))
            until = min(earlier, until - timedelta(minutes=1))
    return list(rows.values())


def aggregate(rows):
    cells = {}
    for r in rows:
        key = (round(r["lon"]), round(r["lat"] * 2) / 2); c = cells.setdefault(key, {"n": 0, "who": set(), "by": {}, "places": {}, "photo": None})
        c["n"] += 1; c["who"].add(r["who"]); c["by"][r["source"]] = c["by"].get(r["source"], 0) + 1
        if r["place"]:
            c["places"][r["place"]] = c["places"].get(r["place"], 0) + 1
        if r["photo"] and (not c["photo"] or r["photo"]["faves"] > c["photo"]["faves"]):
            c["photo"] = r["photo"]
    out = []
    for (lon, lat), c in cells.items():
        photo = {k: v for k, v in (c["photo"] or {}).items() if k != "faves"}
        # «personas» solo se publica por tramos: con una o dos no se dice cuántas son.
        people = len(c["who"]); band = "1 a 4" if people < 5 else "5 a 19" if people < 20 else "20 o más"
        out.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {"lugar": max(c["places"], key=c["places"].get) if c["places"] else f"Cerca de {abs(lat):g}° S, {abs(lon)}° {'O' if lon < 0 else 'E'}", "publicaciones": c["n"], "personas": band, **{k.lower(): v for k, v in c["by"].items()}, **photo}})
    return sorted(out, key=lambda f: -f["properties"]["publicaciones"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bases", type=Path, required=True); ap.add_argument("--out", type=Path, required=True); a = ap.parse_args()
    now = datetime.now(timezone.utc); stop, start = now - timedelta(hours=DELAY_H), now - timedelta(days=DAYS); places = gazetteer(json.loads(a.bases.read_text("utf-8"))["features"])
    rows, status = [], []
    for name, job in (("iNaturalist", lambda: inaturalist(start, stop)), ("Mastodon", lambda: mastodon(start, stop, places)), ("Bluesky", lambda: bluesky(start, stop, places))):
        try:
            got = job(); rows += got; status.append({"name": name, "status": "ok", "count": len(got)})
        except Exception as error:
            status.append({"name": name, "status": "sin respuesta", "reason": type(error).__name__, "count": 0})
        print(status[-1], flush=True)
    target = a.out / "social_pulse.geojson"
    if not rows:  # si nada responde, queda la copia anterior con su fecha
        print("sin datos nuevos"); return
    doc = {"type": "FeatureCollection", "metadata": {"generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "window": [start.strftime("%Y-%m-%d"), stop.strftime("%Y-%m-%d")], "delay_hours": DELAY_H, "sources": status}, "features": aggregate(rows)}
    a.out.mkdir(parents=True, exist_ok=True); target.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), "utf-8"); print(target, len(doc["features"]))


if __name__ == "__main__":
    main()
