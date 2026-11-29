"""Attach ASPA reference centres and explain RAATD feeding-sector assignments."""
import hashlib
import json
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public/data"
SCIENCE = PUBLIC / "science"
SECTORS = {
    "humpback-whale-east-pacific": "G", "humpback-whale-south-atlantic": "A",
    "humpback-whale-west-indian": "C", "humpback-whale-west-australia": "D",
    "humpback-whale-southwest-pacific": "E/F",
}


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
    save(path, routes)
    save(SCIENCE / "raatd_unassigned.json", {
        "reason": "No fixes at or south of 50 S",
        "tracks": sorted(set(tracks) - set(assignments)),
    })

    index_path = SCIENCE / "scientific_products.json"
    index = read(index_path)
    for name in ("spilhaus_fields.json", "raatd_unassigned.json", "mapped_earth_migrations.json"):
        content = (SCIENCE / name).read_bytes()
        index[name] = {"bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}
    save(index_path, index)


if __name__ == "__main__":
    main()
