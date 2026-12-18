"""Compara inventarios de escenas, sin estimar presencia ni ausencia de buques."""

from collections import Counter
from datetime import date, datetime, timedelta
import re

# SentiWiki, S1 Products. Se conserva hasta el identificador de toma.
PATRON = re.compile(
    r"(S1[A-Z]_(?:IW|EW|S[1-6])_GRD[FHM]_1[SA](?:SH|SV|DH|DV|HH|HV|VV|VH)_"
    r"\d{8}T\d{6}_\d{8}T\d{6}_\d{6}_[A-F0-9]{6})_[A-F0-9]{4}(?:_COG)?(?:\.SAFE)?"
)


def clave(name):
    match = PATRON.fullmatch(name)
    if not match:
        raise ValueError("Identificador Sentinel-1 GRD desconocido. Revisar el formato.")
    return match[1]


def fecha(scene):
    return datetime.strptime(scene.split("_")[4], "%Y%m%dT%H%M%S").date()


def seleccion_historica(scene):
    fields = scene.split("_")
    return fields[1] == "IW" and fields[3].endswith("DV")


def inventario(rows, source, start, end):
    names = (row["properties"]["sceneName"] if source == "ASF" else row["Name"] for row in rows)
    keys = (clave(name) for name in names)
    scenes = {key for key in keys if start <= fecha(key) < end}
    if not scenes:
        raise ValueError(f"{source} sin escenas dentro del intervalo. Revisar la consulta.")
    return scenes


def comparar(asf, cdse, start, end, days):
    union = asf | cdse
    eligible = {key for key in union if seleccion_historica(key)}
    weeks = []
    if days < 1:
        raise ValueError("Se requiere una duración positiva.")
    while start < end:
        stop = min(end, start + timedelta(days=days))
        block = {key for key in union if start <= fecha(key) < stop}
        weeks.append({"inicio": start.isoformat(), "fin_exclusivo": stop.isoformat(),
                      "escenas": len(block), "iw_dv": len(eligible & block)})
        start = stop
    modes = Counter(f"{key.split('_')[1]} {key.split('_')[3][-2:]}" for key in union)
    return {
        "ASF": len(asf), "CDSE": len(cdse), "ambos_catalogos": len(asf & cdse),
        "solo_ASF": sorted(asf - cdse), "solo_CDSE": sorted(cdse - asf),
        "escenas": len(union), "modo_polarizacion": dict(sorted(modes.items())),
        "iw_dv": len(eligible), "semanas": weeks,
        "cobertura_util_sar": None, "recepcion_ais": None, "solapamiento_ais_sar": None,
    }


def diagnostico(config, results):
    periods = config["veranos_utc"]
    if set(periods) != {"desarrollo", "reserva"} or periods["desarrollo"][1] > periods["reserva"][0]:
        raise ValueError("Se necesitan dos periodos separados y ordenados.")
    seasons = {}
    for season, bounds in periods.items():
        start, end = map(date.fromisoformat, bounds)
        asf, cdse = (inventario(results[season, src], src, start, end) for src in ("ASF", "CDSE"))
        seasons[season] = comparar(asf, cdse, start, end, config["dias_por_bloque"])
    # Ni siquiera una escena elegible acredita una huella útil o recepción AIS.
    return {"paso_9": "sin coincidencia verificable", "comparacion_habilitada": False,
            "alcance": "Presencia observada de buques. No mide daño ambiental.",
            "veranos": seasons}
