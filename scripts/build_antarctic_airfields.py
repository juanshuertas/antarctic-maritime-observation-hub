"""Pistas antárticas: posición de OurAirports (dominio público) y código de tres letras con su grado de certeza.

  python scripts/build_antarctic_airfields.py airports.csv runways.csv

Los dos CSV se bajan de https://ourairports.com/data/. Los códigos QA* casi nunca están en listas oficiales:
IATA solo confirma TNM y UGL. Lo que no se pudo confirmar sale marcado, y sin posición si no se sabe cuál es.
"""
import csv, json, sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/data/science/antarctic_airfields.json"
WIKI, COPY = "https://en.wikipedia.org/wiki/List_of_airports_in_Antarctica", "https://wiki.riteme.site/wiki/Airports_in_Antarctica"
SURE, OPEN_, WEAK = "confirmado", "publicado en fuente abierta", "por confirmar"
OLD = "Figuraba en una versión anterior de la lista de Wikipedia; la versión actual ya no lo trae."
CODES = {  # identificador de OurAirports: (código, certeza, fuente, nota)
    "SCRM": ("TNM", SURE, "https://www.iata.org/en/publications/directories/code-search/?airport.search=tnm", None),
    "SCGC": ("UGL", SURE, "https://www.iata.org/en/publications/directories/code-search/?airport.search=ugl", None),
    "AQ-0002": ("QAT", OPEN_, "https://en.wikipedia.org/wiki/Troll_Airfield", None),
    "AQ-0011": ("WFR", OPEN_, "https://en.wikipedia.org/wiki/Wolf%27s_Fang_Runway", None),
    "SAWB": ("QAB", WEAK, COPY, OLD), "AQ-0013": ("QAI", WEAK, COPY, OLD), "AQ-0001": ("QAO", WEAK, COPY, OLD),
    "NZWD": ("QAW", WEAK, COPY, OLD), "NZFX": ("QAX", WEAK, COPY, OLD), "EGAR": ("QAR", WEAK, COPY, OLD),
}
# No están en OurAirports: posición de la lista de Wikipedia.
EXTRA = [("Davis Plateau Skiway", -68.469639, 78.790889, "QAD"), ("Princess Elisabeth Skiway", -71.957375, 23.220126, "QAP"),
         ("SANAE IV Skiway", -71.672384, -2.824855, "QAS"), ("Neumayer III Skiway", -70.635205, -8.263539, "QAN")]
UNKNOWN = ("QAU", "QAZ", "QAK", "QAF")
SKIP = {"AAXX", "AQ-0012"}  # copia de Rothera y una radioayuda


def fr24(code):
    return f"https://www.flightradar24.com/data/airports/{code.lower()}"


def main(airports, runways):
    strips = {}
    for r in csv.DictReader(open(runways, encoding="utf8")):
        if r["length_ft"].isdigit() and int(r["length_ft"]) > strips.get(r["airport_ident"], (0, ""))[0]:
            strips[r["airport_ident"]] = (int(r["length_ft"]), r["surface"])
    rows = []
    for a in csv.DictReader(open(airports, encoding="utf8")):
        ident = a["ident"]
        if a["continent"] != "AN" or float(a["latitude_deg"]) > -60 or a["type"] == "heliport" or ident in SKIP:
            continue
        code, sure, source, note = CODES.get(ident, (None,) * 4)
        lon, lat = float(a["longitude_deg"]), float(a["latitude_deg"])
        feet, ground = strips.get(ident, (None, None))
        rows.append((lon, lat, {
            "nombre": a["name"], "codigo": code, "codigo_certeza": sure, "codigo_nota": note, "codigo_fuente": source,
            "identificador": a["icao_code"] or a["gps_code"] or a["local_code"] or ident, "estado": "cerrada" if a["type"] == "closed" else None,
            "largo_m": round(feet * .3048) if feet else None, "superficie": ground or None,
            "posicion_fuente": "OurAirports, dominio público", "source_url": f"https://ourairports.com/airports/{ident}/"}))
    for name, lat, lon, code in EXTRA:
        rows.append((lon, lat, {"nombre": name, "codigo": code, "codigo_certeza": WEAK, "codigo_nota": OLD, "codigo_fuente": COPY,
                                "posicion_fuente": "Wikipedia, CC BY-SA 4.0", "source_url": WIKI}))
    assert {c[0] for c in CODES.values()} <= {p["codigo"] for *_, p in rows}, "falta una pista con código"
    doc = {"type": "FeatureCollection", "name": "Pistas antárticas", "consultado": "2026-12-28", "source": "OurAirports (dominio público) y Wikipedia (CC BY-SA 4.0)",
           "license": "Dominio público y CC BY-SA 4.0", "reference": "https://ourairports.com/data/",
           "sin_ubicar": [{"codigo": c, "motivo": "Ninguna fuente abierta consultada dice a qué pista antártica corresponde.", "fr24_url": fr24(c)} for c in UNKNOWN],
           "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]}, "properties": {k: v for k, v in p.items() if v is not None}}
                        for lon, lat, p in sorted(rows, key=lambda r: r[2]["nombre"])]}
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf8")
    print(len(rows), "pistas,", sum(bool(p.get("codigo")) for *_, p in rows), "con código")


if __name__ == "__main__":
    main(*sys.argv[1:3])
