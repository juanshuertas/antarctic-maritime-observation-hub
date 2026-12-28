"""Eventos de barcos al sur de 50° S según Global Fishing Watch (API v3, CC BY-NC 4.0, solo uso no comercial).

Necesita la clave en el entorno TOKEN_GFW (Secret de GitHub, jamás en el repositorio). Sin ella avisa, lo
anota en gfw_status.json y termina bien: no inventa ni borra nada.

  python scripts/collect_gfw_events.py --out data/live [--days 30]

Son estimaciones de un modelo sobre señales AIS y describen comportamiento, no conducta. No se publica ningún
indicador de riesgo, y las pausas de señal salen sin nombre ni número de barco: una pausa puede ser solo mala
recepción, sobre todo aquí.
"""
import argparse, json, math, os, sys, time, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

URL = "https://gateway.api.globalfishingwatch.org/v3/events"
KINDS = {  # tipo: (conjunto de datos, nombre para la gente)
    "fishing": ("public-global-fishing-events:latest", "Pesca aparente"),
    "encounter": ("public-global-encounters-events:latest", "Encuentro entre dos barcos"),
    "loitering": ("public-global-loitering-events:latest", "Barco a baja velocidad"),
    "port_visit": ("public-global-port-visits-events:latest", "Visita a puerto"),
    "gap": ("public-global-gaps-events:latest", "Pausa en la señal AIS"),
}
PAGE, MOST = 500, 5000
RING = [[lon, -50] for lon in range(-180, 181, 10)] + [[lon, -78] for lon in range(180, -181, -10)] + [[-180, -50]]


def number(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def ask(token, dataset, start, end, offset):
    body = {"datasets": [dataset], "startDate": str(start), "endDate": str(end), "geometry": {"type": "Polygon", "coordinates": [RING]}}
    request = urllib.request.Request(f"{os.environ.get('GFW_EVENTS_URL') or URL}?offset={offset}&limit={PAGE}", data=json.dumps(body).encode(),
                                     headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "OLEA-observatory/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def feature(kind, event):
    spot, vessel = event.get("position") or {}, event.get("vessel") or {}
    lat, lon = number(spot.get("lat")), number(spot.get("lon"))
    if lat is None or lon is None or not (-90 <= lat <= -50 and -180 <= lon <= 180) or not event.get("start"):
        return None
    p = {"evento": KINDS[kind][1], "tipo": kind, "inicio_utc": event["start"], "fin_utc": event.get("end")}
    if kind != "gap":
        p.update(barco=vessel.get("name"), mmsi=vessel.get("ssvid"), bandera=vessel.get("flag"))
    if kind == "encounter":
        p["otro_barco"] = ((event.get("encounter") or {}).get("vessel") or {}).get("name")
    p.update(source="Global Fishing Watch", source_url="https://globalfishingwatch.org/")
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]}, "properties": {k: v for k, v in p.items() if v not in (None, "")}}


def collect(token, now, days, pause=1):
    end = (now - timedelta(days=4)).date(); start = end - timedelta(days=days)
    rows, status = [], {}
    for kind, (dataset, _) in KINDS.items():
        offset, found, total = 0, [], None
        try:
            while offset is not None and offset < MOST:
                page = ask(token, dataset, start, end, offset)
                found += [f for f in (feature(kind, e) for e in page.get("entries") or []) if f]
                total, ahead = page.get("total"), page.get("nextOffset")
                offset = ahead if isinstance(ahead, int) and ahead > offset else None
                time.sleep(pause)
            status[kind] = {"status": "ok", "count": len(found), "total": total}
        except Exception as error:  # el motivo va sin URL ni clave
            code = getattr(error, "code", None)
            status[kind] = {"status": "error", "count": len(found), "detail": f"HTTP {code}" if code else type(error).__name__}
        rows += found
        if status[kind].get("detail") in ("HTTP 401", "HTTP 403", "HTTP 429"):
            break
    return rows, status, start, end


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=Path("data/live")); ap.add_argument("--days", type=int, default=30)
    a = ap.parse_args(argv); a.out.mkdir(parents=True, exist_ok=True)
    now, token = datetime.now(timezone.utc), os.environ.get("TOKEN_GFW")
    doc = {"run_utc": now.isoformat(), "provider": "Global Fishing Watch", "license": "CC BY-NC 4.0", "attribution": "Powered by Global Fishing Watch. https://globalfishingwatch.org"}
    if not token:
        print("::warning::Falta TOKEN_GFW: se omiten los eventos de Global Fishing Watch. Ver docs/global-fishing-watch-olea.md")
        doc["status"] = "sin_clave"
    else:
        rows, status, start, end = collect(token, now, a.days)
        fine = any(s["status"] == "ok" for s in status.values())
        doc.update(status="ok" if fine else "error", kinds=status, start=str(start), end=str(end), count=len(rows))
        if fine:  # si todo falla, queda la copia anterior con su fecha
            (a.out / "gfw_events.geojson").write_text(json.dumps({"type": "FeatureCollection", "metadata": {"generated_utc": now.isoformat(), **{k: doc[k] for k in ("start", "end", "license", "attribution", "kinds")}}, "features": rows}, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf8")
        else:
            print("::warning::Global Fishing Watch no respondió; se conserva la copia anterior")
        print(doc["status"], {k: s["count"] for k, s in status.items()})
    (a.out / "gfw_status.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
