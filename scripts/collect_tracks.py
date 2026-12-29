"""Barcos (AIS) al sur de 50° S y aviones (ADS-B) al sur de 25° S en un solo formato, sin servidor propio.

Los aviones se buscan más al norte porque casi no hay antenas al sur de 50° S: las rutas que cruzan el
océano Austral y las que van a la Antártida solo se ven cerca de sus ciudades de salida.

Solo publica posiciones que un proveedor observó. Si un proveedor falla, no tiene clave o no ve nada,
lo escribe en status.json y sigue con los demás. Con 0 detecciones conserva el tracks.geojson anterior y
lo marca «stale» con su fecha original.

  python scripts/collect_tracks.py --out data/live [--history-hours 48] [--offline]

Entorno (todo opcional; las claves nunca se imprimen):
  OLEA_ADSB_FEEDS         adsb.lol (por defecto) · adsb.fi · airplanes.live · opensky, separados por coma
                          adsb.lol publica con ODbL 1.0. adsb.fi y airplanes.live son de uso no comercial.
  OLEA_ADSB_POINTS        "lat,lon,millas;…"  centros de consulta (radio máximo 250 millas náuticas)
  OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET   OpenSky exige OAuth2; sin ellas usa el cupo anónimo
  TOKEN_GFW               Global Fishing Watch: presencia por celda con días de retraso (CC BY-NC 4.0)
  ADSB_LOL_URL, ADSB_FI_URL, AIRPLANES_LIVE_URL, OPENSKY_URL, OPENSKY_TOKEN_URL, OPEN_WATERS_URL, GFW_URL

AISstream no se incluye: su propio sitio anuncia el cierre del servicio el 31 de diciembre de 2026.
"""
import argparse, csv, hashlib, io, json, math, os, struct, time, urllib.error, urllib.parse, urllib.request, zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

UA = "OLEA-observatory/1.0 (+https://github.com/juanshuertas/antarctic-maritime-observation-hub)"
NORTH = -50.0
AIR_NORTH = -25.0
POINTS = "-53,-71,250;-56,-67,250;-58,-60,250;-63,-60,250;-67.6,-68,250;-54,-37,250;-54,159,250;-52.5,169,250;-66.3,110.5,250;-70.8,11.8,250;-77.8,167,250;-90,0,250"
# Puertas de entrada y cabeceras de las rutas que cruzan el océano Austral.
GATES = "-43.5,172.5,250;-42.8,147.5,250;-37,174.8,250;-34,151.2,250;-37.7,144.8,250;-32,116,250;-34.9,138.5,250;-34,18.6,250;-26.1,28.2,250;-33.4,-70.8,250;-41.4,-73.1,250;-34.8,-58.5,250;-46.5,-67.5,250;-46.4,168.3,250"
FEEDS = {
    "adsb.lol": ("ADSB_LOL_URL", "https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{nm}", "ODbL 1.0"),
    "adsb.fi": ("ADSB_FI_URL", "https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm}", "uso no comercial, citar adsb.fi"),
    "airplanes.live": ("AIRPLANES_LIVE_URL", "https://api.airplanes.live/v2/point/{lat}/{lon}/{nm}", "uso no comercial"),
}
AIS_SOURCES = {
    "barentswatch": ("BarentsWatch · Kystverket, satélite AIS", "NLOD 2.0"),
    "station": ("Open Waters, receptor voluntario", "ODbL 1.0"), "udp": ("Open Waters, receptor voluntario", "ODbL 1.0"),
}
# Costas con gente al sur de 50° S: fuera de su alcance no puede haber un receptor AIS terrestre.
SHORES = ((-53.2, -70.9), (-54.8, -68.3), (-51.7, -57.9), (-54.3, -36.5), (-54.5, 158.9), (-62.2, -58.9), (-64.8, -64.1), (-67.6, -68.1), (-77.8, 166.7), (-66.3, 110.5), (-68.6, 78.0), (-67.6, 62.9), (-70.7, -8.3), (-69.0, 39.6), (-66.7, 140.0), (-74.7, 164.1))
NOW = datetime.now(timezone.utc)


def km(a, b, c, d):
    h = math.sin(math.radians(c - a) / 2) ** 2 + math.cos(math.radians(a)) * math.cos(math.radians(c)) * math.sin(math.radians(d - b) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def iso(t):
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def number(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def fetch(url, data=None, headers=None, timeout=25):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as r:
        return r.read()


def reason(error):
    """Motivo corto y sin URL: una URL podría llevar una clave."""
    return f"HTTP {error.code}" if isinstance(error, urllib.error.HTTPError) else type(error).__name__


def record(kind, id_, name, lat, lon, when, source, license_, alt_m=None, speed_kt=None, heading=None, delayed=False, **extra):
    lat, lon = number(lat), number(lon)
    if lat is None or lon is None or not (-90 <= lat <= (AIR_NORTH if kind == "aircraft" else NORTH) and -180 <= lon <= 180) or not id_ or when > NOW + timedelta(minutes=5):
        return None
    age = (NOW - when).total_seconds()
    p = {"kind": kind, "id": str(id_), "callsign" if kind == "aircraft" else "name": (name or "").strip() or None, "lat": round(lat, 5), "lon": round(lon, 5),
         "alt_m": None if number(alt_m) is None else round(alt_m), "speed_kt": None if number(speed_kt) is None else round(speed_kt, 1),
         "heading_deg": None if number(heading) is None or not 0 <= heading <= 360 else round(heading, 1), "timestamp_utc": iso(when),
         "source": source, "license": license_, "zone": "antarctic_lt_60S" if lat < -60 else "gateway_50_60S" if lat <= NORTH else "approach_25_50S",
         "data_freshness": "delayed" if delayed else "live" if age <= 900 else "delayed" if age <= 86400 else "stale", **extra}
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]}, "properties": {k: v for k, v in p.items() if v is not None}}


def aircraft_feed(name):
    env, default, license_ = FEEDS[name]
    template, found, answered, last = os.environ.get(env) or default, [], 0, None
    for k, point in enumerate((os.environ.get("OLEA_ADSB_POINTS") or f"{POINTS};{GATES}").split(";")):
        lat, lon, nm = (float(v) for v in point.split(","))
        if k:
            time.sleep(4)  # adsb.lol corta las ráfagas; los demás piden 1 consulta por segundo
        try:
            doc = json.loads(fetch(template.format(lat=lat, lon=lon, nm=int(min(nm, 250)))))
        except Exception as error:
            last = error
            if isinstance(error, urllib.error.HTTPError) and error.code in (401, 403, 429):
                break
            continue
        answered += 1
        epoch = number(doc.get("now")) or NOW.timestamp()
        base = datetime.fromtimestamp(epoch / 1000 if epoch > 1e11 else epoch, timezone.utc)
        for a in doc.get("ac") or doc.get("aircraft") or []:
            seen, alt = number(a.get("seen_pos")), a.get("alt_geom") if number(a.get("alt_geom")) is not None else a.get("alt_baro")
            if seen is None or a.get("alt_baro") == "ground":
                continue
            found.append(record("aircraft", a.get("hex"), a.get("flight"), a.get("lat"), a.get("lon"), base - timedelta(seconds=seen), name, license_,
                                alt_m=alt * 0.3048 if number(alt) is not None else None, speed_kt=a.get("gs"), heading=a.get("track"), registration=a.get("r"), aircraft_type=a.get("t")))
    if not answered:
        raise last or RuntimeError("sin respuesta")
    return found, f"{answered} zonas respondieron"


def opensky():
    headers, who = {}, "cupo anónimo"
    cid, secret = os.environ.get("OPENSKY_CLIENT_ID"), os.environ.get("OPENSKY_CLIENT_SECRET")
    if cid and secret:
        body = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": cid, "client_secret": secret}).encode()
        token = json.loads(fetch(os.environ.get("OPENSKY_TOKEN_URL") or "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", body))["access_token"]
        headers, who = {"Authorization": f"Bearer {token}"}, "con credenciales"
    doc = json.loads(fetch((os.environ.get("OPENSKY_URL") or "https://opensky-network.org/api/states/all") + "?lamin=-90&lomin=-180&lamax=-50&lomax=180", headers=headers))
    out = [record("aircraft", s[0], s[1], s[6], s[5], datetime.fromtimestamp(s[3], timezone.utc), "OpenSky Network", "uso de investigación no comercial",
                  alt_m=s[13] if number(s[13]) is not None else s[7], speed_kt=s[9] * 1.943844 if number(s[9]) is not None else None, heading=s[10])
           for s in doc.get("states") or [] if s[3] and not s[8]]
    return out, who


def tile_points(data):
    """Lector mínimo de Mapbox Vector Tile (protobuf): capas de puntos y sus atributos."""
    def fields(b):
        i = 0
        while i < len(b):
            key, i = varint(b, i)
            if key & 7 == 0:
                v, i = varint(b, i)
            elif key & 7 == 2:
                n, i = varint(b, i); v = b[i:i + n]; i += n
            else:
                n = 8 if key & 7 == 1 else 4; v = b[i:i + n]; i += n
            yield key >> 3, v
    def varint(b, i):
        v = s = 0
        while True:
            c = b[i]; i += 1; v |= (c & 127) << s; s += 7
            if c < 128:
                return v, i
    def packed(b):
        i, out = 0, []
        while i < len(b):
            v, i = varint(b, i); out.append(v)
        return out
    def value(b):
        for f, v in fields(b):
            return v.decode() if f == 1 else struct.unpack("<f", v)[0] if f == 2 else struct.unpack("<d", v)[0] if f == 3 else (v >> 1) ^ -(v & 1) if f == 6 else bool(v) if f == 7 else v
    for f, layer in fields(data):
        if f != 3:
            continue
        keys, values, features, extent, name = [], [], [], 4096, ""
        for g, v in fields(layer):
            if g == 1: name = v.decode()
            elif g == 2: features.append(v)
            elif g == 3: keys.append(v.decode())
            elif g == 4: values.append(value(v))
            elif g == 5: extent = v
        for raw in features:
            part = dict(fields(raw)); tags, geometry = packed(part.get(2, b"")), packed(part.get(4, b""))
            if part.get(3) == 1 and len(geometry) >= 3:
                x, y = ((v >> 1) ^ -(v & 1) for v in geometry[1:3])
                yield name, x / extent, y / extent, {keys[tags[k]]: values[tags[k + 1]] for k in range(0, len(tags), 2)}


def open_waters():
    base, found, answered, last, z = os.environ.get("OPEN_WATERS_URL") or "https://ais.openwaters.io/v1/vessels/tiles", [], 0, None, 2
    doubtful = set()
    for x in range(4):
        for y in (2, 3):
            try:
                data = fetch(f"{base}/{z}/{x}/{y}?kind=vessel&max_age=24h&max_age_moving=24h")
            except Exception as error:
                last = error; continue
            answered += 1
            for layer, px, py, p in tile_points(data):
                # El agregado mezcla licencias. AISHub no permite redistribuir posiciones: no se usa.
                source, age = str(p.get("source", "")).split(":")[0], number(p.get("age_s"))
                if layer != "vessels" or source not in AIS_SOURCES or age is None or age < 0:
                    continue
                lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py) / 2 ** z)))); lon = (x + px) / 2 ** z * 360 - 180
                if source in ("station", "udp") and lat <= NORTH and min(km(lat, lon, *c) for c in SHORES) > 150:
                    doubtful.add(p.get("mmsi")); continue  # un receptor en tierra no oye a esa distancia: posición errónea
                heading = p.get("heading") if number(p.get("heading")) not in (None, 511) else p.get("cog")
                found.append(record("vessel", p.get("mmsi"), p.get("name"), lat, lon, NOW - timedelta(seconds=age), *AIS_SOURCES[source], speed_kt=p.get("sog"), heading=heading))
    if not answered:
        raise last or RuntimeError("sin respuesta")
    return found, f"{answered} de 8 teselas respondieron" + (f"; {len(doubtful)} posiciones descartadas por imposibles" if doubtful else "")


def fishing_watch():
    token = os.environ.get("TOKEN_GFW") or os.environ.get("GFW_TOKEN")
    if not token:
        return None, "Falta TOKEN_GFW en el entorno"
    end = (NOW - timedelta(days=4)).date(); start = end - timedelta(days=1)
    ring = [[lon, -50] for lon in range(-180, 181, 10)] + [[lon, -78] for lon in range(180, -181, -10)]
    query = urllib.parse.urlencode({"spatial-resolution": "LOW", "temporal-resolution": "DAILY", "group-by": "VESSEL_ID", "datasets[0]": "public-global-presence:latest", "date-range": f"{start},{end}", "format": "CSV"})
    body = json.dumps({"geojson": {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [ring + [ring[0]]]}}]}}).encode()
    raw = fetch((os.environ.get("GFW_URL") or "https://gateway.api.globalfishingwatch.org/v3/4wings/report") + "?" + query, body, {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}, 240)
    texts = [raw.decode("utf8")]
    if raw[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            texts = [z.read(n).decode("utf8") for n in z.namelist() if n.lower().endswith(".csv")]
    out = []
    for text in texts:
        for row in csv.DictReader(io.StringIO(text)):
            r = {k.strip().lower().replace(" ", "_"): v for k, v in row.items() if k}
            try:
                lat, lon, day = float(r["lat"]), float(r["lon"]), datetime.fromisoformat((r.get("time_range") or r.get("date") or str(start))[:10]).replace(tzinfo=timezone.utc)
            except (KeyError, ValueError):
                continue
            out.append(record("vessel", r.get("mmsi") or r.get("vessel_id"), r.get("vessel_name") or r.get("shipname"), lat, lon, day, "Global Fishing Watch", "CC BY-NC 4.0", delayed=True, flag=r.get("flag"), position="centro de celda de 0,1°, un día"))
    return out, f"Presencia del {start}; retraso real de unos 4 días"


def count_days(past, daily, keep=60, south=-50):
    """Barcos y aviones distintos por día al sur de 50° S. El historial dura 48 h; esta cuenta, 60 días. Un día sin corrida no aparece: no es un cero."""
    seen = {}
    for key, line in past.items():
        for t, _, lat in line:
            if lat <= south:
                seen.setdefault(t[:10], {}).setdefault(key.split(":")[0], set()).add(key)
    out = {d: dict(v) for d, v in daily.items()}
    for day, kinds in seen.items():
        for kind, ids in kinds.items():
            row = out.setdefault(day, {}); row[kind] = max(row.get(kind, 0), len(ids))
    return dict(sorted(out.items())[-keep:])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=Path("data/live")); ap.add_argument("--history-hours", type=int, default=48); ap.add_argument("--offline", action="store_true")
    a = ap.parse_args(); a.out.mkdir(parents=True, exist_ok=True)
    tracks, history, status = (a.out / n for n in ("tracks.geojson", "history.json", "status.json"))
    wanted = [f.strip() for f in (os.environ.get("OLEA_ADSB_FEEDS") or "adsb.lol").split(",") if f.strip()]
    jobs = [(n, "aircraft", (lambda n=n: aircraft_feed(n)) if n in FEEDS else opensky) for n in wanted if n in FEEDS or n == "opensky"]
    jobs += [("open-waters", "vessel", open_waters), ("global-fishing-watch", "vessel", fishing_watch)]
    best, providers = {}, []
    for name, kind, job in jobs:
        entry = {"provider": name, "kind": kind, "status": "error", "count": 0}
        if a.offline:
            entry["detail"] = "Ejecución sin red"
        else:
            try:
                rows, entry["detail"] = job()
                if rows is None:
                    entry["status"] = "sin_clave"
                else:
                    rows = [r for r in rows if r]; entry["count"] = len({r["properties"]["id"] for r in rows}); entry["status"] = "ok" if rows else "sin_detecciones"
                    for r in rows:
                        key = (kind, r["properties"]["id"])
                        if key not in best or r["properties"]["timestamp_utc"] > best[key]["properties"]["timestamp_utc"]:
                            best[key] = r
            except Exception as error:
                entry["detail"] = reason(error)
        providers.append(entry); print(f"{name}: {entry['status']} · {entry['count']} · {entry.get('detail', '')}")
    doc = {"run_utc": iso(NOW), "north_limit": NORTH, "north_limit_aircraft": AIR_NORTH, "providers": providers,
           "coverage_note": "Hay muy pocos receptores ADS-B y AIS terrestres al sur de 60° S. Que no aparezca un avión o un barco no significa que no esté.",
           "attribution": ["Data delivered by BarentsWatch (https://www.barentswatch.no)",
                           "Contains data under the Norwegian Licence for Open Government Data (NLOD) 2.0 distributed by the Norwegian Coastal Administration",
                           "Open Waters AIS (https://openwaters.io) · receptores voluntarios ODbL 1.0", "adsb.lol · ODbL 1.0"],
           "terms_note": "Open Waters es gratuito para uso no comercial. Un cliente público o privado debe pedirle permiso o contratar su plan.",
           "not_included": [{"provider": "aishub", "why": "Sus términos no permiten redistribuir posiciones."}, {"provider": "aisstream", "why": "El servicio cierra el 31 de diciembre de 2026 y ya no entrega claves."}]}
    if best:
        rows = sorted(best.values(), key=lambda r: (r["properties"]["kind"], r["properties"]["id"]))
        tracks.write_text(json.dumps({"type": "FeatureCollection", "metadata": {"generated_utc": iso(NOW), "north_limit": NORTH}, "features": rows}, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf8")
        doc.update(data_status="fresh", data_generated_utc=iso(NOW))
        try:
            kept = json.loads(history.read_text(encoding="utf8")); past, daily = kept["tracks"], kept.get("daily", {})
        except (OSError, ValueError, KeyError):
            past, daily = {}, {}
        for r in rows:
            p = r["properties"]; line = past.setdefault(f"{p['kind']}:{p['id']}", [])
            if not line or line[-1][0] < p["timestamp_utc"]:
                line.append([p["timestamp_utc"], p["lon"], p["lat"]])
        limit = iso(NOW - timedelta(hours=a.history_hours)); past = {k: v for k, v in ((k, [q for q in v if q[0] >= limit][-200:]) for k, v in past.items()) if v}
        history.write_text(json.dumps({"hours": a.history_hours, "generated_utc": iso(NOW), "tracks": past, "daily": count_days(past, daily)}, separators=(",", ":")), encoding="utf8")
    else:
        old = json.loads(tracks.read_text(encoding="utf8")) if tracks.exists() else None
        doc.update(data_status="stale" if old and old["features"] else "empty", data_generated_utc=(old or {}).get("metadata", {}).get("generated_utc"))
        if old is None:
            tracks.write_text(json.dumps({"type": "FeatureCollection", "metadata": {"generated_utc": None, "north_limit": NORTH}, "features": []}), encoding="utf8")
    current = json.loads(tracks.read_text(encoding="utf8"))["features"]
    doc["counts"] = {f"{k}_{z}": sum(r["properties"]["kind"] == k and r["properties"]["zone"] == z for r in current) for k in ("aircraft", "vessel") for z in ("approach_25_50S", "gateway_50_60S", "antarctic_lt_60S")}
    doc["sha256"] = {n.name: hashlib.sha256(n.read_bytes()).hexdigest() for n in (tracks, history) if n.exists()}
    status.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf8"); print("estado:", doc["data_status"], doc["counts"])


if __name__ == "__main__":
    main()
