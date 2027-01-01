"""Publish observed ADS-B positions, never extrapolated tracks. ODbL 1.0.

Every run makes ten requests: one for a curated list of Antarctic programme aircraft (by transponder
hex, anywhere), one for a list of trans-Pacific callsigns, and eight of the twenty-four sectors, in
turn. At one run every five minutes each sector is seen every fifteen. What earlier runs saw in the
last hour is kept. The map moves each aircraft along its reported heading between reports, and says so.

If the provider answers 429 the run waits once; if it insists, or answers 401 or 403, it stops asking. OLEA_ADSB_BACKUP=adsb.fi lets the rest of
that run use adsb.fi, whose terms are personal and non-commercial: it is off unless someone turns it on.

  python scripts/collect_open_aircraft.py OUT.geojson [PREVIOUS.geojson]
"""
import json, math, os, sys, time, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
# 250 nautical miles is the largest radius the providers accept.
SECTORS = ((-53, -71), (-43.5, 172.5), (-42.8, 147.5), (-34, 18.6), (-63, -60), (-37, 174.8), (-34, 151.2), (-67.6, -68.1),
           (-77, 167), (-46.4, 168.3), (-37.7, 144.8), (-32, 116), (-58, -67), (-33.4, -70.8), (-34.8, -58.5), (-71.3, 7),
           (-41.4, -73.1), (-46.5, -67.5), (-51.7, -59), (-44, -176.5), (-66.4, 110.8), (-79.8, -83.3), (-89.9, 0), (-26.1, 28.2))
PER_RUN, KEEP_MINUTES, NORTH = 8, 60, -25
WATCH = Path(__file__).resolve().parents[1] / "apps/web/public/data/science/antarctic_aircraft.json"
PROVIDERS = {
    "adsb.lol": {"base": "https://api.adsb.lol/v2", "area": "/lat/{}/lon/{}/dist/250", "source": "adsb.lol · ODbL 1.0", "url": "https://www.adsb.lol/docs/open-data/api"},
    "adsb.fi": {"base": "https://opendata.adsb.fi/api", "area": "/v3/lat/{}/lon/{}/dist/250", "prefix": "/v2", "source": "adsb.fi · uso no comercial", "url": "https://adsb.fi/"},
}
OPERATORS = {"LAN": "LATAM", "LPE": "LATAM", "TAM": "LATAM", "LXP": "LATAM", "QFA": "Qantas", "ANZ": "Air New Zealand", "CES": "China Eastern", "ARG": "Aerolíneas Argentinas"}


class Blocked(Exception):
    """The provider refuses for now. `wait`: seconds before one more try, or None."""

    def __init__(self, text, wait=None):
        super().__init__(text); self.wait = wait


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None


def read_watch(path=WATCH):
    doc = json.loads(Path(path).read_text(encoding="utf8"))
    return {a["hex"]: a for a in doc["aeronaves"]}, {v["callsign"]: v for v in doc["vuelos"]}


def features(payload, provider="adsb.lol", planes=None, flights=None):
    epoch = number(payload.get("now"))
    if epoch is None:
        raise ValueError("Missing provider time")
    report = datetime.fromtimestamp(epoch / 1000 if epoch > 1e11 else epoch, timezone.utc)
    for row in payload["ac"]:
        # After 60 seconds without news readsb moves the position to lastPosition. Down south that is the usual case.
        spot = row if number(row.get("lat")) is not None else row.get("lastPosition") or {}
        lat, lon, age, icao = number(spot.get("lat")), number(spot.get("lon")), number(spot.get("seen_pos")), str(row.get("hex") or "").lower()
        if lat is None or lon is None or age is None or not icao:
            continue
        known = (planes or {}).get(icao)
        ground = row.get("alt_baro") == "ground"
        # On the ground only where it matters: a programme aircraft parked at an Antarctic station.
        if not (-90 <= lat <= NORTH and -180 <= lon <= 180 and 0 <= age <= KEEP_MINUTES * 60) or ground and not (known and lat < -60):
            continue
        seen, callsign = (report - timedelta(seconds=age)).isoformat(), (row.get("flight") or "").strip()
        altitude = number(row.get("alt_baro")) if number(row.get("alt_baro")) is not None else number(row.get("alt_geom"))
        extra = {"program": known and known["programa"], "program_only": known and known["solo_antartida"], "operator": OPERATORS.get(callsign[:3]) if callsign[3:4].isdigit() else None,
                 "route": (flights or {}).get(callsign, {}).get("ruta"), "on_ground": ground or None, "position_type": row.get("type")}
        yield {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {
            "icao24": icao, "callsign": callsign or row.get("r") or (known or {}).get("matricula") or icao, "registration": row.get("r") or (known or {}).get("matricula"), "aircraft_type": row.get("t"),
            "observed_at": seen, "timestamp": seen, "altitude_ft": 0 if ground else altitude, "speed_kts": number(row.get("gs")), "heading": number(row.get("track")),
            "source": PROVIDERS[provider]["source"], "source_url": PROVIDERS[provider]["url"], "freshness": "DELAYED", **{k: v for k, v in extra.items() if v is not None}}}


def sectors_at(now):
    turn = int(now.timestamp() // 300) % (len(SECTORS) // PER_RUN)
    return SECTORS[turn * PER_RUN:(turn + 1) * PER_RUN]


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "OLEA-observatory/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code in (401, 403, 429):
            asked = str((error.headers or {}).get("Retry-After") or "")
            wait = int(asked) if asked.isdigit() else 20
            raise Blocked(f"HTTP {error.code}", wait if error.code == 429 and wait <= 60 else None) from None
        raise


def collect(previous=None, now=None, pause=4, watch=None, backup=None):
    now = now or datetime.now(timezone.utc)
    unique, available, direct = {}, 0, 0
    try:
        planes, flights = watch or read_watch()
    except (OSError, ValueError, KeyError) as error:
        print(f"Watch list unavailable: {type(error).__name__}", file=sys.stderr); planes, flights = {}, {}
    for feature in (previous or {}).get("features", []):
        try:
            if now - datetime.fromisoformat(feature["properties"]["observed_at"]) <= timedelta(minutes=KEEP_MINUTES):
                unique[feature["properties"]["icao24"]] = feature
        except (KeyError, ValueError, TypeError):
            continue
    asked = sectors_at(now)
    queue = [("direct", "/hex/" + ",".join(planes))] if planes else []
    queue += [("direct", "/callsign/" + ",".join(flights))] if flights else []
    queue += [("sector", sector) for sector in asked]
    names, used, notes, first = ["adsb.lol"] + ([backup] if backup in PROVIDERS and backup != "adsb.lol" else []), [], [], True
    waited = set()
    while queue and names:
        name, (kind, what) = names[0], queue[0]
        provider = PROVIDERS[name]
        url = provider["base"] + (provider["area"].format(*what) if kind == "sector" else provider.get("prefix", "") + what)
        if not first:
            time.sleep(pause)
        first = False
        try:
            rows = list(features(fetch(url), name, planes, flights))
        except Blocked as error:
            if error.wait is not None and name not in waited:
                waited.add(name); time.sleep(error.wait if pause else 0)
                continue
            notes.append(f"{name}: {error}"); print(f"{name} refuses ({error}); no more requests to it in this run", file=sys.stderr)
            names.pop(0)
            continue
        except Exception as error:
            print(f"{name} {kind} {what if kind == 'sector' else ''} unavailable: {type(error).__name__}", file=sys.stderr)
            queue.pop(0)
            continue
        queue.pop(0)
        if name not in used:
            used.append(name)
        if kind == "sector":
            available += 1
        else:
            direct += 1
        for feature in rows:
            key = feature["properties"]["icao24"]
            if key not in unique or feature["properties"]["observed_at"] > unique[key]["properties"]["observed_at"]:
                unique[key] = feature
    if not available:
        raise RuntimeError("No sectors available; preserve last snapshot and let the viewer expire it")
    south = [f for f in unique.values() if f["geometry"]["coordinates"][1] < -60]
    return {"type": "FeatureCollection", "features": list(unique.values()), "metadata": {
        "generated_at": now.isoformat(), "sectors_available": available, "sectors_total": len(asked), "sectors_asked": asked, "sectors": SECTORS, "keep_minutes": KEEP_MINUTES,
        "direct_queries_answered": direct, "watched_aircraft": len(planes), "watched_seen": sum("program" in f["properties"] for f in unique.values()), "south_of_60": len(south), "provider_notes": notes,
        "license": "ODbL-1.0" if used == ["adsb.lol"] else "ODbL-1.0; adsb.fi: personal, non-commercial", "provider": ", ".join(used), "mode": "scheduled_snapshot", "interval_minutes": 5}}


if __name__ == "__main__":
    destination = Path(sys.argv[1]); destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        before = json.loads(Path(sys.argv[2]).read_text(encoding="utf8")) if len(sys.argv) > 2 else None
    except (OSError, ValueError):
        before = None
    result = collect(before, backup=os.environ.get("OLEA_ADSB_BACKUP")); destination.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False), encoding="utf8")
    meta = result["metadata"]
    print(f"{len(result['features'])} observed positions; {meta['sectors_available']}/{PER_RUN} sectors; {meta['watched_seen']}/{meta['watched_aircraft']} programme aircraft; {meta['south_of_60']} south of 60 S")
