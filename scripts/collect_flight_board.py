"""Vuelos comerciales de Punta Arenas y Ushuaia, las puertas de la Antártida, según Aviationstack.

Necesita la clave en el entorno AVIATIONSTACK_KEY (Secret de GitHub, jamás en el repositorio). Sin ella avisa,
lo anota y termina bien: no inventa ni borra nada.

  python scripts/collect_flight_board.py --out data/live

El plan gratuito da 100 consultas al mes y es de uso no comercial. Se hacen 3 al día, 93 en el mes más largo:
aunque el flujo corra cada 3 horas, si ya consultó hoy no vuelve a hacerlo. La clave viaja en la dirección,
así que ningún mensaje muestra la dirección. Las horas son locales de cada aeropuerto, aunque la API les ponga +00:00.
"""
import argparse, json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

URL = "https://api.aviationstack.com/v1/flights"
ASKS = (("PUQ", "llegada"), ("PUQ", "salida"), ("USH", "llegada"))
PLACES = {"PUQ": "Punta Arenas", "USH": "Ushuaia"}
STATES = {"scheduled", "active", "landed", "cancelled", "incident", "diverted"}
REST = timedelta(hours=23)


def ask(key, airport, way):
    query = urllib.parse.urlencode({"access_key": key, "arr_iata" if way == "llegada" else "dep_iata": airport, "limit": 100})
    request = urllib.request.Request(f"{URL}?{query}", headers={"User-Agent": "OLEA-observatory/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def clock(value):
    """Hora local como la publica el aeropuerto: se le quita el +00:00, que es falso."""
    text = str(value or "")[:16]
    try:
        datetime.fromisoformat(text)
    except ValueError:
        return None
    return text if len(text) == 16 else None


def row(airport, way, f):
    here, there = (f.get("arrival"), f.get("departure")) if way == "llegada" else (f.get("departure"), f.get("arrival"))
    here, there, flight = here or {}, there or {}, f.get("flight") or {}
    if flight.get("codeshared") or not flight.get("iata") or here.get("iata") != airport or not clock(here.get("scheduled")):
        return None  # el mismo avión vendido por otra aerolínea se cuenta una sola vez
    p = {"aeropuerto": airport, "sentido": way, "vuelo": flight["iata"], "aerolinea": (f.get("airline") or {}).get("name"), "otro": there.get("airport"), "otro_iata": there.get("iata"),
         "hora_local": clock(here["scheduled"]), "hora_estimada": clock(here.get("actual")) or clock(here.get("estimated")), "estado": f.get("flight_status") if f.get("flight_status") in STATES else None}
    return {k: v for k, v in p.items() if v}


def why(error):
    code = getattr(error, "code", None)
    return f"HTTP {code}" if code else type(error).__name__


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=Path("data/live")); a = ap.parse_args(argv); a.out.mkdir(parents=True, exist_ok=True)
    path, now, key = a.out / "flight_board.json", datetime.now(timezone.utc), os.environ.get("AVIATIONSTACK_KEY", "").strip()
    try:
        old = json.loads(path.read_text(encoding="utf8"))
    except (OSError, ValueError):
        old = {}
    doc = {"provider": "Aviationstack", "provider_url": "https://aviationstack.com/", "use": "Plan gratuito, uso no comercial", "places": PLACES, "note": "Horas locales de cada aeropuerto. Se actualiza una vez al día.",
           "status": "sin_clave", "asked_utc": old.get("asked_utc"), "data_utc": old.get("data_utc"), "flights": old.get("flights", [])}
    if not key:
        print("::warning::Falta AVIATIONSTACK_KEY: se omiten los vuelos de Punta Arenas y Ushuaia")
    else:
        try:
            if now - datetime.fromisoformat(old["asked_utc"]) < REST:
                print("Aviationstack: ya se consultó en las últimas 23 horas"); return 0
        except (KeyError, TypeError, ValueError):
            pass
        found, failed = [], []
        for airport, way in ASKS:
            try:
                answer = ask(key, airport, way)
                if not isinstance(answer.get("data"), list):
                    raise ValueError
                found += [r for r in (row(airport, way, f) for f in answer["data"]) if r]
            except Exception as error:
                failed.append(why(error))
                if failed[-1] in ("HTTP 401", "HTTP 403", "HTTP 429"):
                    break
        doc["asked_utc"] = now.isoformat(timespec="seconds")
        if len(failed) < len(ASKS) and not (failed and failed[-1] in ("HTTP 401", "HTTP 403", "HTTP 429")):
            seen = {(r["aeropuerto"], r["sentido"], r["vuelo"], r["hora_local"]): r for r in found}
            doc.update(status="ok" if seen else "sin_detecciones", data_utc=doc["asked_utc"], flights=sorted(seen.values(), key=lambda r: r["hora_local"]))
        else:  # queda la copia anterior con su fecha
            doc["status"] = "error"
        if failed:
            doc["detail"] = ", ".join(sorted(set(failed))); print("::warning::Aviationstack:", doc["detail"])
        print("Aviationstack:", doc["status"], len(doc["flights"]))
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
