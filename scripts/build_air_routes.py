"""Rutas aéreas hacia la Antártida y vuelos comerciales que cruzan el océano Austral.

Solo rutas que una fuente citada describe. La línea es el arco más corto entre los dos aeropuertos:
el avión real se aparta de ella por viento, hielo y reglas de distancia a un aeropuerto alterno.
"""
import json
import math
from pathlib import Path

import pyproj

GEOD = pyproj.Geod(ellps="WGS84")
# Coordenadas: aeródromos antárticos, Wikipedia «List of airports in Antarctica» (consulta 30 nov 2026);
# aeropuertos de salida, punto de referencia publicado de cada uno.
P = {"CPT": ("Ciudad del Cabo", 18.602, -33.965), "PUQ": ("Punta Arenas", -70.855, -53.003), "HBA": ("Hobart", 147.510, -42.836),
     "CHC": ("Christchurch", 172.532, -43.489), "SYD": ("Sídney", 151.177, -33.946), "MEL": ("Melbourne", 144.843, -37.673),
     "AKL": ("Auckland", 174.792, -37.008), "SCL": ("Santiago", -70.786, -33.393), "EZE": ("Buenos Aires", -58.536, -34.822),
     "JNB": ("Johannesburgo", 28.246, -26.139), "PER": ("Perth", 115.967, -31.940),
     "ENOE": ("Troll", 2.4675, -71.9553), "NOVO": ("Novo", 11.6433, -70.8214), "WOLF": ("Wolf's Fang", 8.80, -71.5167),
     "SCGC": ("Union Glacier", -83.3208, -79.7778), "SCRM": ("Teniente Marsh, isla Rey Jorge", -58.9867, -62.1908),
     "YWKS": ("Wilkins, Casey", 111.4858, -66.6894), "NZFX": ("Phoenix, McMurdo", 166.7667, -77.9564)}
AIR = "https://en.wikipedia.org/wiki/List_of_airports_in_Antarctica"
MFR = "https://myflightroutes.com/blog/flights-to-antarctica"
KOBE = "https://www.research.kobe-u.ac.jp/gsics-pcrc/sympo/2019-PLS12/abstract-Antarctic/Inagaki_20190829DROMLAN.pdf"
FR24 = "https://www.flightradar24.com/blog/aviation-news/airline-news/airline-routes/oceanias-intercontinental-connections/"
ROUTES = [
    ("CPT", "ENOE", "acceso", "DROMLAN (red de 11 programas nacionales)", "Il-76 y otros", "", KOBE),
    ("CPT", "NOVO", "acceso", "DROMLAN, vuelos de ALCI", "Il-76TD", "octubre a febrero", MFR),
    ("CPT", "WOLF", "acceso", "Vuelos chárter", "", "verano austral", "https://www.swoop-antarctica.com/cruises/flights"),
    ("PUQ", "SCGC", "acceso", "Antarctic Logistics & Expeditions", "Il-76TD", "verano austral", MFR),
    ("PUQ", "SCRM", "acceso", "Aerovías DAP y otros", "", "más frecuente de noviembre a marzo", MFR),
    ("HBA", "YWKS", "acceso", "División Antártica Australiana", "Airbus A319", "octubre a marzo", MFR),
    ("CHC", "NZFX", "acceso", "Programa Antártico de Estados Unidos", "C-17A y LC-130", "verano austral", MFR),
    ("SYD", "SCL", "comercial", "Qantas y LATAM", "Boeing 787", "todo el año", FR24), ("MEL", "SCL", "comercial", "LATAM", "Boeing 787", "todo el año", FR24),
    ("AKL", "SCL", "comercial", "LATAM", "Boeing 787", "todo el año", FR24), ("AKL", "EZE", "comercial", "China Eastern", "Boeing 777", "todo el año", FR24),
    ("SYD", "JNB", "comercial", "Qantas", "Airbus A380", "todo el año", FR24), ("PER", "JNB", "comercial", "Qantas y South African Airways", "A330 y A340", "todo el año", FR24),
]


def main():
    features = []
    for a, b, kind, operator, aircraft, season, source in ROUTES:
        (na, xa, ya), (nb, xb, yb) = P[a], P[b]
        metres = GEOD.inv(xa, ya, xb, yb)[2]
        points = [(xa, ya), *GEOD.npts(xa, ya, xb, yb, max(8, int(metres // 60_000))), (xb, yb)]
        parts = [[points[0]]]
        for p, q in zip(points, points[1:]):
            if abs(q[0] - p[0]) > 180:
                parts.append([])
            parts[-1].append(q)
        props = {"name": f"{na} – {nb}", "tipo": "acceso a la Antártida" if kind == "acceso" else "vuelo comercial que cruza el océano Austral", "opera": operator,
                 "aeronave": aircraft or None, "temporada": season or None, "distancia_km": round(metres / 1000), "punto_mas_austral": f"{abs(min(p[1] for p in points)):.1f}° S".replace(".", ","),
                 "linea": "arco más corto; no es la trayectoria volada", "source_url": source}
        features.append({"type": "Feature", "properties": {k: v for k, v in props.items() if v is not None},
                         "geometry": {"type": "MultiLineString", "coordinates": [[[round(x, 4), round(y, 4)] for x, y in part] for part in parts if len(part) > 1]}})
        assert all(math.isfinite(v) for part in parts for p in part for v in p)
        print(props["name"], props["distancia_km"], props["punto_mas_austral"])
    out = Path("apps/web/public/data/verified_layers/air_routes.geojson")
    out.write_text(json.dumps({"type": "FeatureCollection", "metadata": {"source": "Fuentes por ruta en source_url; aeródromos: " + AIR, "reviewed": "2026-12-28"}, "features": features}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    main()
