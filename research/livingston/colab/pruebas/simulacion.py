"""Simulación de Global Fishing Watch 4Wings y del catálogo Copernicus para las pruebas.

Todo lo que devuelve es inventado y solo sirve para comprobar el código del cuaderno.
Nunca se escribe en apps/web/public/data ni se presenta como resultado.
"""
import io
import json
import zipfile

import numpy as np
import pandas as pd

TOKEN_PRUEBA = "TOKEN_DE_PRUEBA"


class Respuesta:
    def __init__(self, codigo, contenido=b"", tipo="application/json"):
        self.status_code, self.content = codigo, contenido
        self.headers = {"Content-Type": tipo, "Date": "simulado"}
        self.text = contenido.decode("utf-8", "ignore")

    def json(self):
        return json.loads(self.content)

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)


def _reporte_zip(dataset, rango, con_sar, control):
    a, b = rango.split(",")
    dias = pd.date_range(a, b, inclusive="left")
    rng = np.random.default_rng(len(dias))
    es_deteccion = "sar" in dataset or "sentinel2" in dataset
    filas = []
    if control:
        filas = [(-34.95, -56.95, d.strftime("%Y-%m-%d"), "URY", 2) for d in dias]
    elif "sentinel2" in dataset:
        filas = [(-62.65, -60.35, dias[3].strftime("%Y-%m-%d"), "CHL", 1)]
    elif "sar" in dataset and not con_sar:
        filas = []
    else:
        for d in dias:
            for lat in (-62.65, -62.75, -62.55):
                for lon in (-60.35, -60.45, -61.05):
                    if rng.random() < 0.4:
                        filas.append((lat, lon, d.strftime("%Y-%m-%d"), "CHL", 1 if es_deteccion else rng.gamma(2, 2)))
        filas.append((-62.67, -60.33, "2099-01-01", "CHL", 3))  # fuera de rango: el cuaderno debe filtrarla
    columna = "Detections" if es_deteccion else "Vessel Presence Hours"
    csv = "Lat,Lon,Time Range,flag," + columna + "\n" + "\n".join(f"{x},{y},{t},{f},{v}" for x, y, t, f, v in filas)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("CAVEATS.txt", "simulado")
        z.writestr("layer-activity-data-0/" + dataset.replace(":", "-") + ".csv", csv)
    return buf.getvalue()


def _productos_s1(polarizacion):
    productos = []
    for i, dia in enumerate(range(1, 28, 3)):
        for mes in ("2023-11", "2023-12", "2024-01", "2024-02", "2024-03",
                    "2024-11", "2024-12", "2025-01", "2025-02", "2025-03"):
            x0 = -61.8 + (i % 3) * 0.5
            productos.append({
                "Name": f"S1A_IW_GRDH_1S{polarizacion}_{mes.replace('-', '')}{dia:02d}T080000_{i}.SAFE",
                "ContentDate": {"Start": f"{mes}-{dia:02d}T08:00:00.000Z"},
                "GeoFootprint": {"type": "Polygon", "coordinates": [[[x0, -63.2], [x0 + 1.8, -63.2], [x0 + 1.8, -62.0],
                                                                     [x0, -62.0], [x0, -63.2]]]}})
    return productos


class Simulacion:
    """con_sar=True: GFW devuelve detecciones SAR en la zona. con_sar=False: como la corrida real de diciembre de 2026."""

    def __init__(self, con_sar):
        self.con_sar = con_sar
        self.peticiones = []

    def post(self, url, params=None, headers=None, json=None, timeout=None):
        assert headers["Authorization"] == f"Bearer {TOKEN_PRUEBA}"
        geom = json["geojson"]
        if not isinstance(geom, dict) or geom.get("type") != "Polygon":
            return Respuesta(422, b'{"error":"geojson"}')
        xs = [c[0] for c in geom["coordinates"][0]]
        self.peticiones.append(dict(params))
        cuerpo = _reporte_zip(params["datasets[0]"], params["date-range"], self.con_sar, control=max(xs) > -57.5)
        return Respuesta(200, cuerpo, "application/zip")

    def get(self, url, params=None, headers=None, timeout=None):
        if "catalogue.dataspace" in url:
            productos = _productos_s1("DV" if self.con_sar else "DH") if params["$skip"] == 0 else []
            return Respuesta(200, json.dumps({"value": productos}).encode())
        raise RuntimeError("URL no simulada: " + url)

    def instalar(self, monkeypatch):
        import requests
        import time
        monkeypatch.setattr(requests, "post", self.post)
        monkeypatch.setattr(requests, "get", self.get)
        monkeypatch.setattr(time, "sleep", lambda s: None)
        monkeypatch.setenv("GFW_TOKEN", TOKEN_PRUEBA)
