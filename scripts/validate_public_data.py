"""Validate the published heatmaps and reviewed scientific products."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "apps/web/public/data/heatmaps"


def validate():
    catalog = json.loads((ROOT / "index.json").read_bytes())
    files = {path.stem for path in ROOT.glob("*_heatmap.json")}
    if not files or files != set(catalog):
        raise ValueError("Heatmap manifest and files differ")
    for name, entry in catalog.items():
        payload = (ROOT / (name + ".json")).read_bytes()
        digest = hashlib.sha256(payload).hexdigest()
        if digest != entry["sha256"] or not 0 < len(payload) == entry["bytes"] < 5_000_000:
            raise ValueError(f"{name}: size or SHA-256 mismatch")
        data = json.loads(payload)
        if data["type"] != "FeatureCollection" or not data["reference"] or not data["source"]:
            raise ValueError(f"{name}: missing collection or provenance")
        if not data["features"] or len(data["features"]) != entry["cells"]:
            raise ValueError(f"{name}: inconsistent record count")
        for feature in data["features"]:
            geometry = feature["geometry"]
            lon, lat = geometry["coordinates"][:2]
            if geometry["type"] != "Point" or not (-180 <= lon <= 180 and -90 <= lat <= 90):
                raise ValueError(f"{name}: invalid geographic point")
        print(name, entry["cells"], digest)


def validate_scientific_products():
    science = ROOT.parent / "science"
    catalog = json.loads((science / "scientific_products.json").read_bytes())
    if not catalog:
        raise ValueError("Scientific product manifest is empty")
    for name, entry in catalog.items():
        path = (science / name).resolve()
        if not path.is_relative_to(ROOT.parent):
            raise ValueError(f"{name}: outside public data")
        payload = path.read_bytes()
        if len(payload) != entry["bytes"] or hashlib.sha256(payload).hexdigest() != entry["sha256"]:
            raise ValueError(f"{name}: size or SHA-256 mismatch")
    print(f"Verified {len(catalog)} scientific product manifest entries")


if __name__ == "__main__":
    validate()
    validate_scientific_products()
