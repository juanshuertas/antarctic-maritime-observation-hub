"""Validate the scientific data shipped by GitHub Pages.

Two checks:

1. Heatmaps: ``heatmaps/index.json`` and the ``*_heatmap.json`` files agree in
   size, SHA-256, record count and provenance fields.
2. Registry: every repository-tracked file under ``apps/web/public/data`` (except
   the registry itself) is listed in ``science/scientific_products.json`` with
   its exact size and SHA-256, and the registry has no stale entries.

``--register`` rewrites the registry from the files on disk (use it only after
regenerating a product with its own script, never to paper over a mismatch).
"""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
PUBLIC = REPO / "apps/web/public/data"
ROOT = PUBLIC / "heatmaps"
SCIENCE = PUBLIC / "science"
REGISTRY = SCIENCE / "scientific_products.json"
# Directories imported at build time from the pinned pb124-pages commit
# (apps/web/scripts/import-pages-assets.mjs) or refreshed by workflows; not part
# of this registry.
IMPORTED = ("web/", "catalog/", "live/")


def validate_heatmaps():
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


def tracked_files():
    """Repository-tracked public data files, as paths relative to PUBLIC."""
    try:
        out = subprocess.run(
            ["git", "ls-files", "--", str(PUBLIC.relative_to(REPO))],
            cwd=REPO, capture_output=True, text=True, check=True,
        ).stdout.split("\n")
        names = [Path(line).relative_to("apps/web/public/data").as_posix() for line in out if line]
    except (OSError, subprocess.CalledProcessError):
        names = [p.relative_to(PUBLIC).as_posix() for p in PUBLIC.rglob("*") if p.is_file()]
    return sorted(n for n in names if not n.startswith(IMPORTED) and n != "science/scientific_products.json")


def registry_key(name):
    """Registry keys are relative to science/, as written by the build scripts."""
    return Path(name).relative_to("science").as_posix() if name.startswith("science/") else "../" + name


def entry_for(name):
    payload = (PUBLIC / name).read_bytes()
    return {"bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}


def validate_registry():
    registry = json.loads(REGISTRY.read_bytes())
    expected = {registry_key(name): name for name in tracked_files()}
    missing = sorted(set(expected) - set(registry))
    stale = sorted(set(registry) - set(expected))
    if missing or stale:
        raise ValueError(f"Registry out of sync. Missing: {missing}. Stale: {stale}")
    for key, name in expected.items():
        if registry[key] != entry_for(name):
            raise ValueError(f"{key}: size or SHA-256 differs from scientific_products.json")
    print("scientific_products.json", len(registry), "files verified")


def register():
    registry = {registry_key(name): entry_for(name) for name in tracked_files()}
    REGISTRY.write_bytes(json.dumps(registry, separators=(",", ":"), ensure_ascii=False).encode())
    print("registered", len(registry), "files")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--register", action="store_true", help="rewrite scientific_products.json from disk")
    args = parser.parse_args()
    if args.register:
        register()
    validate_heatmaps()
    validate_registry()
