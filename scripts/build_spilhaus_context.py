"""Attach ASPA reference centres and explain RAATD feeding-sector assignments."""
import hashlib
import json
from pathlib import Path

from pyproj import Geod, Transformer

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public/data"
SCIENCE = PUBLIC / "science"
SECTORS = {
    "humpback-whale-east-pacific": "G", "humpback-whale-south-atlantic": "A",
    "humpback-whale-west-indian": "C", "humpback-whale-west-australia": "D",
    "humpback-whale-southwest-pacific": "E/F",
}


def sector_of(lon):
    """Same longitude sectors as scripts/build_spilhaus_science.py."""
    if -110 <= lon < -60: return "G"
    if -60 <= lon < -20: return "A"
    if -20 <= lon < 50: return "C"
    if 50 <= lon < 130: return "D"
    return "E/F"


def read(path):
    return json.loads(path.read_bytes())


def save(path, data):
    path.write_bytes(json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode())


def main():
    fields_path = SCIENCE / "spilhaus_fields.json"
    fields = read(fields_path)
    centres = []
    for item in read(PUBLIC / "web/geojson/aspa.geojson")["features"]:
        props = item["properties"]
        lon, lat = props["Centr_Long"], props["Centr_Lat"]
        if -180 <= lon <= 180 and -90 <= lat < 0:
            centres.append([lon, lat, props["NAME"]])
    if not centres:
        raise ValueError("No valid ASPA centres")
    fields["sites"]["ASPA"] = centres
    save(fields_path, fields)
    path = SCIENCE / "mapped_earth_migrations.json"
    routes = read(path)
    tracks = read(SCIENCE / "one_ocean_canvas.json")["tracks"]
    assignments = fields["hypotheses"]
    for route in routes:
        sector = SECTORS[route["source"].rstrip("/").split("/")[-1]]
        route["raatd"] = {
            "feeding_sector_hypothesis": sector,
            "method": "Most frequent longitude sector among fixes at or south of 50 S. Breeding stock is unverified.",
            "tracks": [{"id": animal, "sector_fixes": count, "southern_fixes": total,
                        "endpoint_bearing_deg": bearing} for animal, (key, count, total, bearing)
                       in assignments.items() if key == sector],
        }
    # Tracks with no fix at or south of 50 S cannot be counted by sector frequency. They are
    # attached with a low-confidence hypothesis: the sector of their southernmost fix, plus the
    # start-to-end bearing. The method is stated in every record so it is never read as observed.
    inverse = Transformer.from_crs("ESRI:54099", 4326, always_xy=True)
    unassigned = sorted(set(tracks) - set(assignments))
    inferred = []
    for animal in unassigned:
        points = [inverse.transform(x, y) for _, x, y in sorted(tracks[animal])]
        lon, lat = min(points, key=lambda p: p[1])
        azimuth, _, distance = Geod(ellps="WGS84").inv(*points[0], *points[-1])
        inferred.append({"id": animal, "sector": sector_of(lon), "southernmost_fix": [round(lon, 3), round(lat, 3)],
                         "endpoint_bearing_deg": round(azimuth % 360) if distance > 0 else None,
                         "fixes": len(points), "confidence": "baja",
                         "method": "Sector de la longitud del fijo más austral (sin fijos ≤50° S); rumbo inicio-fin informativo."})
    sector_by_track = {animal: key for animal, (key, *_rest) in assignments.items()}
    sector_by_track.update({t["id"]: t["sector"] for t in inferred})
    fixes = []
    for animal in sorted(tracks):
        for day, x, y in sorted(tracks[animal]):
            lon, lat = inverse.transform(x, y)
            fixes.append([round(lon, 4), round(lat, 4), animal, sector_by_track.get(animal), day])
    save(SCIENCE / "raatd_corridor_fixes.json", {
        "source": "RAATD · Ropert-Coudert et al. 2020 · posiciones diarias de ballena jorobada",
        "reference": "https://zenodo.org/records/3722948",
        "columns": ["lon", "lat", "track", "sector", "date"], "tracks": len(tracks), "fixes": fixes,
    })
    for route in routes:
        route["raatd"]["inferred_tracks"] = [t for t in inferred if t["sector"] == route["raatd"]["feeding_sector_hypothesis"]]
    save(path, routes)
    save(SCIENCE / "raatd_unassigned.json", {
        "reason": "No fixes at or south of 50 S",
        "tracks": unassigned,
        "resolved_low_confidence": inferred,
    })

    index_path = SCIENCE / "scientific_products.json"
    index = read(index_path)
    for name in ("spilhaus_fields.json", "raatd_unassigned.json", "mapped_earth_migrations.json", "raatd_corridor_fixes.json", "ku_validation.json"):
        content = (SCIENCE / name).read_bytes()
        index[name] = {"bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}
    save(index_path, index)


if __name__ == "__main__":
    main()
