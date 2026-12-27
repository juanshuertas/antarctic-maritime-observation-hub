"""Cables, plataformas, perforaciones, minerales y geología desde su fuente original.

Reemplaza en el mapa a offshore_wells, deepsea_mining y critical_minerals, que mezclaban registros
reales con textos de relleno. Ningún atributo se completa: lo que la fuente no trae queda ausente.

Entradas (carpeta --src):
  cables.json, landings.json  TeleGeography Submarine Cable Map (api/v3)
  osm.json                    Overpass: man_made=offshore_platform al sur de 50° S
  vents.csv                   InterRidge Vents Database v3.4 (PANGAEA.917894)
  q4.json                     extracto de los .dbf/.shp de Quantarctica 4 (ver `extraer` en docs)
"""
import re
import argparse, csv, datetime as dt, hashlib, json
from pathlib import Path
from pyproj import Transformer

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/data/verified_layers"
SOUTH = -50.0


def num(value):
    try:
        x = float(value)
    except (TypeError, ValueError):
        return None
    return round(x, 6)


def text(value):
    # PetroChron trae guiones de Windows-1252 leídos como caracteres de control (RG11\x9644 → RG11–44).
    return re.sub("[\x80-\x9f]", lambda m: m.group().encode("latin1").decode("cp1252", "replace"), value) if isinstance(value, str) else value


def clean(props):
    return {k: text(v) for k, v in props.items() if v not in (None, "", "NULL", "NA")}


def point(lon, lat, props):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": clean(props)}


def write(name, title, features, **meta):
    doc = {"type": "FeatureCollection", "name": name, "title": title, **meta, "records": len(features), "features": features}
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (OUT / f"{name}.geojson").write_text(payload, encoding="utf8")
    print(f"{name:32} {len(features):6} {len(payload) // 1024} KB")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src", type=Path, required=True)
    ap.add_argument("--retrieved", default=dt.date.today().isoformat())
    a = ap.parse_args()
    raw = lambda n: (a.src / n).read_bytes()
    sha = lambda n: hashlib.sha256(raw(n)).hexdigest()

    cables = [f for f in json.loads(raw("cables.json"))["features"]
              if min(p[1] for s in f["geometry"]["coordinates"] for p in s) < SOUTH]
    lands = [f for f in json.loads(raw("landings.json"))["features"] if f["geometry"]["coordinates"][1] < SOUTH]
    write("submarine_cables_polar", "Cables submarinos que llegan al sur de 50° S",
          [{"type": "Feature", "geometry": f["geometry"], "properties": {"id": f["properties"]["id"], "name": f["properties"]["name"],
            "url": f"https://www.submarinecablemap.com/submarine-cable/{f['properties']['id']}"}} for f in cables]
          + [point(*f["geometry"]["coordinates"], {"id": f["properties"]["id"], "name": f["properties"]["name"], "tipo": "punto de amarre"}) for f in lands],
          source="TeleGeography · Submarine Cable Map", reference="https://www.submarinecablemap.com", retrieved=a.retrieved,
          note="Trazado esquemático publicado por TeleGeography, no la posición exacta en el fondo. No hay cables en servicio al sur de 60° S en esta fuente.",
          input_sha256={n: sha(n) for n in ("cables.json", "landings.json")})

    osm = json.loads(raw("osm.json"))
    keep = ("name", "operator", "field_name", "substance", "ref", "start_date", "end_date", "source")
    write("offshore_platforms_osm", "Plataformas costa afuera al sur de 50° S",
          [point(e.get("lon", e.get("center", {}).get("lon")), e.get("lat", e.get("center", {}).get("lat")),
                 {"id": f"{e['type']}/{e['id']}", **{k: e["tags"].get(k) for k in keep},
                  "profundidad_pozo_m": num(e["tags"].get("depth")), "url": f"https://www.openstreetmap.org/{e['type']}/{e['id']}"})
           for e in osm["elements"]],
          source="© Colaboradores de OpenStreetMap", license="ODbL 1.0", reference="https://www.openstreetmap.org/copyright",
          date=osm["osm3s"]["timestamp_osm_base"], input_sha256={"osm.json": sha("osm.json")},
          note="Etiqueta man_made=offshore_platform. Todas están al norte de 60° S.")

    vents = []
    for r in csv.DictReader(raw("vents.csv").decode("utf8").splitlines()):
        lat, lon = num(r["Latitude"]), num(r["Longitude"])
        if lat is None or lon is None or lat > SOUTH:
            continue
        vents.append(point(lon, lat, {"name": r["Name.ID"], "actividad": r["Activity"], "profundidad_max_m": num(r["Maximum.or.Single.Reported.Depth"]),
                                      "temperatura_max_c": num(r["Maximum.Temperature"]), "region": r["Region"], "contexto_tectonico": r["Tectonic.setting"],
                                      "descubrimiento": r["Year.and.How.Discovered..if.active..visual.confirmation.is.listed.first."]}))
    write("hydrothermal_vents_interridge", "Fuentes hidrotermales submarinas al sur de 50° S", vents,
          source="InterRidge Vents Database v3.4 (Beaulieu y Szafrański, 2020)", license="CC BY-NC-SA 4.0",
          reference="https://doi.org/10.1594/PANGAEA.917894", date="2020-03-25", input_sha256={"vents.csv": sha("vents.csv")})

    q = json.loads(raw("q4.json"))
    q_sha = lambda k: {f"Quantarctica4/{k}.{e}": v for e, v in q["sha"][k].items()}
    write("scientific_drilling_iodp", "Perforación científica oceánica (DSDP, ODP, IODP)",
          [point(num(r["longitude"]), num(r["latitude"]), {"name": f"Sitio {r['site']}{r['hole']}", "expedicion": r["expedition"] or r["leg"],
                 "lamina_agua_m": num(r["water_dept"]) or None, "penetracion_m": num(r["core_penet"]) or None,
                 "testigo_recuperado_m": num(r["core_recov"]) or None, "url": r["url_core"].replace("http://", "https://")})
           for r in q["iodp"] if num(r["latitude"]) < SOUTH],
          source="IODP, vía Quantarctica 4", reference="https://www.iodp.org/resources/maps-and-kml-tools", date="2024-03-14", input_sha256=q_sha("iodp"))

    write("mineral_samples_prr", "Muestras de minerales, nódulos y carbón (Polar Rock Repository)",
          [point(num(r["Lon"]), num(r["Lat"]), {"id": r["IGSN"], "name": r["RockName"] or r["RockType"], "tipo": r["RockType"], "lugar": r["MountainNa"],
                 "campaña": r["FieldYearC"], "colector": r["Collector"], "descripcion": r["SampleDesc"][:160], "url": r["URL"]})
           for r in q["prr"] if num(r["Lat"]) is not None and num(r["Lat"]) < SOUTH],
          source="Polar Rock Repository, Byrd Polar and Climate Research Center, vía Quantarctica 4", reference="https://doi.org/10.7289/V5RF5S18",
          date="2025-03-31", input_sha256=q_sha("prr"),
          note="Muestras de colección, no reservas. El artículo 7 del Protocolo de Madrid prohíbe toda actividad minera salvo la investigación científica.")

    groups = {}
    for r in q["petro"]:
        lat, lon = num(r["latitude"]), num(r["longitude"])
        if lat is None or lon is None or lat > SOUTH or "whole rock" not in r["mineral_ge"].lower():
            continue
        groups.setdefault((round(lon, 3), round(lat, 3)), []).append(r)
    chem = []
    for (lon, lat), rs in groups.items():
        # Una ficha por afloramiento: se conserva la muestra con más cobre (o la primera si no lo midieron).
        r = max(rs, key=lambda x: x["v"].get("cu", -1))
        chem.append(point(lon, lat, {"name": r["rock_name"] or r["rock_type"], "muestra": r["sample_nam"], "lugar": r["geolocatio"], "muestras_aqui": len(rs),
                                     **{f"{k}_ppm": v for k, v in r["v"].items()}, "referencia": r["reference"][:140]}))
    write("rock_geochemistry_petrochron", "Geoquímica de roca total: cobre, níquel, cobalto, tierras raras y otros", chem,
          source="PetroChron Antarctica (Sanchez et al., 2021), vía Quantarctica 4", reference="https://doi.org/10.5281/zenodo.5032025",
          date="2021", input_sha256=q_sha("petro"), unit="ppm",
          note="Una ficha por afloramiento: la muestra de roca total con mayor cobre medido. Concentración en una muestra, no una reserva.")

    geo = Transformer.from_crs(3031, 4326, always_xy=True)
    def lines(rows, props):
        for r in rows:
            parts = [[[round(v, 4) for v in geo.transform(*p)] for p in part] for part in r["g"] or []]
            parts = [p for p in parts if len(p) > 1 and min(c[1] for c in p) < SOUTH]
            if parts:
                yield {"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": parts}, "properties": clean(props(r))}
    write("geological_faults_geomap", "Fallas geológicas cartografiadas",
          list(lines(q["faults"], lambda r: {"name": r["TYPENAME"], "exactitud": r["ACCURACY"], "exposicion": r["EXPOSURE"], "actividad": r["ACTIVITY"],
                                             "error_posicion_m": num(r["POSACC_M"]), "fuente_original": r["SOURCE"][:120]})),
          source="SCAR GeoMAP v202208 (Cox et al., 2023), vía Quantarctica 4", license="CC BY 4.0", reference="https://doi.org/10.1594/PANGAEA.951482",
          date="2022-08", input_sha256=q_sha("faults"))
    write("tectonic_plate_boundaries", "Límites de placas tectónicas",
          list(lines(q["plates"], lambda r: {"name": f"{r['PlateA']}–{r['PlateB']}", "tipo": r["Type"], "fuente_original": r["Source"]})),
          source="PB2002 (Bird, 2003), vía Quantarctica 4", reference="https://doi.org/10.1029/2001GC000252", date="2003", input_sha256=q_sha("plates"))


if __name__ == "__main__":
    main()
