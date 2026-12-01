"""Build the public point layer from station records and reviewed FieldFly submissions."""
import csv
import json
import math
import re
from datetime import datetime
from pathlib import Path
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "research/olea_catalog/field_ground_truth"
OUTPUT = ROOT / "apps/web/public/data/field_observations_spilhaus.geojson"


def number(value, low, high):
    if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"Invalid numeric field: {value!r}")
    return value


def capture(path):
    record = json.loads(path.read_text(encoding="utf-8-sig"))
    identifier = str(UUID(record["id"]))
    if path.stem != "fieldfly-" + identifier or record["type"] != "Feature" or record["geometry"]["type"] != "Point":
        raise ValueError(f"Invalid identity or geometry in {path}")
    lon, lat = record["geometry"]["coordinates"]
    props = record["properties"]
    if props["source"] not in ("EXIF", "GNSS") or not re.fullmatch("[0-9a-f]{64}", props["sha256"]):
        raise ValueError(f"Invalid provenance in {path}")
    public = {key: props[key] for key in ("source", "sha256")}
    media = props.get("media")
    if media is not None:
        if not re.fullmatch(r"media/fieldfly-" + identifier + r"\.(jpg|jpeg|png|webp|heic)", media):
            raise ValueError(f"Invalid media path in {path}")
        if not (SOURCE / media).is_file():
            raise ValueError(f"Missing media file for {path}")
        public["media"] = "research/olea_catalog/field_ground_truth/" + media
    for key, bounds in (("altitude", (-12000, 100000)), ("heading", (0, 360))):
        if props.get(key) is not None:
            public[key] = number(props[key], *bounds)
    if props.get("timestamp") is not None:
        date = datetime.fromisoformat(props["timestamp"].replace("Z", "+00:00"))
        if date.tzinfo is None:
            raise ValueError("Timestamp requires a timezone")
        public["timestamp"] = date.isoformat()
    return point(identifier, lon, lat, public)


def point(identifier, lon, lat, props):
    return {"type": "Feature", "id": identifier, "geometry": {"type": "Point", "coordinates": [
        number(lon, -180, 180), number(lat, -90, 90)]}, "properties": props}


if __name__ == "__main__":
    with (SOURCE / "wap_2024_stations_verified_v3_1.csv").open(encoding="utf-8-sig", newline="") as stream:
        features = [point(row["station_id"], float(row["longitude"]), float(row["latitude"]),
                          {"source": row["source_article_doi"], "period": row["sampling_period"],
                           "role": row["science_role"]}) for row in csv.DictReader(stream)]
    records = sorted(SOURCE.glob("fieldfly-*.json")) + sorted((SOURCE / "records").glob("fieldfly-*.json"))
    features.extend(capture(path) for path in records)
    OUTPUT.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                 separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(f"{len(features)} field observations")
