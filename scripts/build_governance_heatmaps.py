"""Publish governance heatmaps (10/11, 11/11) and the Art. IV claims layer from real inputs.

Inputs (all local, none synthetic):
  * C:/AMOH/data/stations/comnap.geojson  - COMNAP Antarctic Facilities (108 records)
  * apps/web/public/data/web/geojson/aspa.geojson - ATS ASPA (Quantarctica derivative, imported by
    ``pnpm assets:web``)
  * scripts/antarctic_claims.py - claim sectors encoded from their legal meridians

Deliberately NOT used, because the local copies are placeholders without verifiable provenance:
  grey_zones_*.geojson, polar_friction_sectors.geojson, sar_regions.geojson, gfw_*.json.

Metrics are descriptive and reproducible; they measure overlapping sovereignty claims and
national presence, not hostility, intent or signals intelligence.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

from antarctic_claims import claim_features, claims_at
from build_verified_heatmaps import PUBLIC, feature, publish

RADIUS_KM = 250.0
EARTH_KM = 6371.0088


def haversine_km(lon1, lat1, lon2, lat2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(a))


def load_facilities(path: Path) -> list[dict]:
    rows = []
    for f in json.loads(path.read_bytes())["features"]:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"][:2]
        if lat > -60:
            continue
        nations = [code.strip() for code in (p.get("iso_1"), p.get("iso_2")) if code and code.strip()]
        rows.append({"lon": lon, "lat": lat, "name": p["name_eng"], "nations": nations,
                     "type": p.get("fac_type"), "seasonality": p.get("fac_seas"),
                     "peak_pop": p.get("peak_pop") or 0, "status": p.get("fac_stat")})
    if len(rows) < 50:
        raise ValueError("COMNAP facility table looks incomplete")
    return rows


def grid_cells(facilities):
    """1 x 1 degree cells south of 60 S whose centre lies within RADIUS_KM of a facility."""
    for y in range(-90, -60):
        for x in range(-180, 180):
            lon, lat = x + .5, y + .5
            near = [f for f in facilities if haversine_km(lon, lat, f["lon"], f["lat"]) <= RADIUS_KM]
            if near:
                yield lon, lat, near


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("C:/AMOH/data"))
    data = parser.parse_args().data
    facilities = load_facilities(data / "stations/comnap.geojson")
    aspa = [(f["properties"]["Centr_Long"], f["properties"]["Centr_Lat"])
            for f in json.loads((PUBLIC / "web/geojson/aspa.geojson").read_bytes())["features"]]

    friction, presence = [], []
    for lon, lat, near in grid_cells(facilities):
        claims = claims_at(lon, lat)
        nations = sorted({n for f in near for n in f["nations"]})
        aspa_near = sum(1 for a in aspa if haversine_km(lon, lat, *a) <= RADIUS_KM)
        friction.append(feature(lon, lat,
            weight=len(claims) + len(nations), overlapping_claims=len(claims), claimants=claims,
            nations_250km=len(nations), nations=nations, facilities_250km=len(near), aspa_250km=aspa_near,
            formula="reclamaciones superpuestas (Art. IV) + naciones COMNAP distintas a ≤250 km",
            source="COMNAP + límites legales Art. IV"))
        year_round = [f for f in near if (f["seasonality"] or "").lower().startswith("year")]
        peak = sum(f["peak_pop"] for f in near)
        presence.append(feature(lon, lat,
            weight=round(math.log1p(peak), 4), peak_population_250km=peak, facilities_250km=len(near),
            year_round_250km=len(year_round), nearest=min(near, key=lambda f: haversine_km(lon, lat, f["lon"], f["lat"]))["name"],
            formula="log(1 + población pico declarada a COMNAP en instalaciones a ≤250 km)",
            source="COMNAP Antarctic Facilities"))

    index_path = PUBLIC / "heatmaps/index.json"
    index = json.loads(index_path.read_bytes())
    index["geopolitical_friction_heatmap"] = publish("geopolitical_friction_heatmap", friction,
        "Superposición jurisdiccional Art. IV × presencia multinacional COMNAP (≤250 km, celdas 1°)",
        "https://www.comnap.aq/antarctic-facilities-information")
    index["polar_presence_pressure_heatmap"] = publish("polar_presence_pressure_heatmap", presence,
        "Presión de presencia humana · población pico COMNAP a ≤250 km (celdas 1°)",
        "https://www.comnap.aq/antarctic-facilities-information")
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False), encoding="utf8")

    claims = {"type": "FeatureCollection", "name": "treaty_claims",
              "description": "Sectores reclamados bajo el Art. IV del Tratado Antártico, codificados desde los meridianos de cada instrumento legal.",
              "features": claim_features()}
    payload = json.dumps(claims, ensure_ascii=False, separators=(",", ":")).encode()
    target = PUBLIC / "quantarctica/treaty_claims_art_iv.geojson"
    target.write_bytes(payload)
    print(target, len(payload), hashlib.sha256(payload).hexdigest())
    for name in ("geopolitical_friction_heatmap", "polar_presence_pressure_heatmap"):
        print(name, index[name]["cells"], index[name]["sha256"])


if __name__ == "__main__":
    main()
