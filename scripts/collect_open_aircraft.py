"""Publish observed ADS-B positions, never extrapolated tracks. ODbL 1.0.

Every run asks eight of the sixteen sectors, in turn, and keeps what earlier runs saw in the last
hour. At one run every five minutes, each sector is seen every ten minutes (96 requests per hour).
The map moves each aircraft along its reported heading between reports, and says so.
"""
import json, math, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
SECTORS = ((-53, -71), (-43.5, 172.5), (-42.8, 147.5), (-34, 18.6), (-63, -60), (-37, 174.8), (-34, 151.2), (-26.1, 28.2),
           (-77, 167), (-46.4, 168.3), (-37.7, 144.8), (-32, 116), (-58, -67), (-33.4, -70.8), (-34.8, -58.5), (-41.4, -73.1))
PER_RUN, KEEP_MINUTES, NORTH = 8, 60, -25


def features(payload):
    epoch = payload.get("now")
    if not isinstance(epoch, (int, float)) or not math.isfinite(epoch):
        raise ValueError("Missing provider time")
    report = datetime.fromtimestamp(epoch / 1000 if epoch > 1e11 else epoch, timezone.utc)
    for row in payload["ac"]:
        lat, lon, age = row.get("lat"), row.get("lon"), row.get("seen_pos")
        if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in (lat, lon, age)):
            continue
        if not (-90 <= lat <= NORTH and -180 <= lon <= 180 and 0 <= age <= 300) or row.get("alt_baro") == "ground" or not row.get("hex"):
            continue
        seen = (report - timedelta(seconds=age)).isoformat()
        yield {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {
            "icao24": row["hex"], "callsign": (row.get("flight") or row["hex"]).strip(), "registration": row.get("r"), "aircraft_type": row.get("t"),
            "observed_at": seen, "timestamp": seen, "altitude_ft": row.get("alt_baro"), "speed_kts": row.get("gs"), "heading": row.get("track"),
            "source": "adsb.lol · ODbL 1.0", "source_url": "https://www.adsb.lol/docs/open-data/api", "freshness": "DELAYED"}}


def sectors_at(now):
    turn = int(now.timestamp() // 300) % (len(SECTORS) // PER_RUN)
    return SECTORS[turn * PER_RUN:(turn + 1) * PER_RUN]


def collect(previous=None, now=None, pause=4):
    now = now or datetime.now(timezone.utc)
    unique, available = {}, 0
    for feature in (previous or {}).get("features", []):
        try:
            if now - datetime.fromisoformat(feature["properties"]["observed_at"]) <= timedelta(minutes=KEEP_MINUTES):
                unique[feature["properties"]["icao24"]] = feature
        except (KeyError, ValueError, TypeError):
            continue
    asked = sectors_at(now)
    for k, (lat, lon) in enumerate(asked):
        if k:
            time.sleep(pause)
        try:
            request = urllib.request.Request(f"https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/250", headers={"User-Agent": "OLEA-observatory/1.0"})
            with urllib.request.urlopen(request, timeout=15) as response:
                rows = list(features(json.load(response)))
            available += 1
            for feature in rows:
                key = feature["properties"]["icao24"]
                if key not in unique or feature["properties"]["observed_at"] > unique[key]["properties"]["observed_at"]:
                    unique[key] = feature
        except Exception as error:
            print(f"Sector {lat},{lon} unavailable: {type(error).__name__}", file=sys.stderr)
    if not available:
        raise RuntimeError("No sectors available; preserve last snapshot and let the viewer expire it")
    return {"type": "FeatureCollection", "features": list(unique.values()), "metadata": {
        "generated_at": now.isoformat(), "sectors_available": available, "sectors_asked": asked, "sectors": SECTORS, "keep_minutes": KEEP_MINUTES,
        "license": "ODbL-1.0", "provider": "adsb.lol", "mode": "scheduled_snapshot", "interval_minutes": 5}}


if __name__ == "__main__":
    destination = Path(sys.argv[1]); destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        before = json.loads(Path(sys.argv[2]).read_text(encoding="utf8")) if len(sys.argv) > 2 else None
    except (OSError, ValueError):
        before = None
    result = collect(before); destination.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False), encoding="utf8")
    print(f"{len(result['features'])} observed positions; {result['metadata']['sectors_available']}/{PER_RUN} sectors")
