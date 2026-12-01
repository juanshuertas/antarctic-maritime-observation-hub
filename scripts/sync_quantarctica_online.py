"""Audit existing Quantarctica web derivatives and publish a truthful catalog.

The original QGIS projects and rasters stay in the local archive. Only GeoJSON
that matches the conversion manifest is marked available on GitHub Pages.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "apps/web/public/data"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_catalog(manifest_path: Path, public_dir: Path) -> dict:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    layers = []
    for entry in manifest["layers"]:
        name = entry["layer_key"]
        candidate = public_dir / "web/geojson" / f"{name}.geojson"
        if name == "bathymetry_contours":
            metadata = public_dir / "science/one_ocean_isobaths_metadata.json"
            if metadata.is_file():
                layer = json.loads(metadata.read_text(encoding="utf-8"))
                derivative = public_dir / "science/ibcso_isobaths_wgs84.geojson"
                if derivative.is_file() and sha256(derivative) == layer["sha256"]:
                    layers.append(layer)
                    continue
        if name == "treaty_claims":
            authored = public_dir / "quantarctica/treaty_claims_art_iv.geojson"
            if authored.is_file():
                collection = json.loads(authored.read_bytes())
                layers.append({
                    "name": name, "title": entry.get("title", name), "theme": entry.get("theme", "Governance"),
                    "available": True, "url": "data/quantarctica/treaty_claims_art_iv.geojson",
                    "source_path": None,
                    "source": "Meridianos de los instrumentos legales de cada reclamante (scripts/antarctic_claims.py)",
                    "source_crs": "EPSG:4326", "target_crs": "EPSG:4326",
                    "feature_count": len(collection["features"]), "bytes": authored.stat().st_size,
                    "sha256": sha256(authored), "license": "Hechos jurídicos públicos; derivado OLEA CC-BY-4.0",
                    "kind": "authored_vector", "reason": None,
                })
                continue
        if name == "sar_regions":
            layers.append({
                "name": name, "title": entry.get("title", name), "theme": entry.get("theme", "Operations"),
                "available": False, "url": None, "source_path": None,
                "source": "Pendiente: límites SRR del Plan Mundial SAR de la OMI (GISIS)",
                "source_crs": None, "target_crs": "EPSG:4326", "feature_count": 0, "bytes": 0, "sha256": None,
                "license": None, "kind": "unavailable",
                "reason": "La copia local sar_regions.geojson usa contactos de relleno; no se publica hasta obtener los límites SRR oficiales.",
            })
            continue
        expected_hash = entry.get("sha256_hash")
        verified = (
            entry.get("status") == "CONVERTED_READY"
            and candidate.is_file()
            and bool(expected_hash)
            and sha256(candidate) == expected_hash
        )
        layers.append({
            "name": name,
            "title": entry.get("title", name),
            "theme": entry.get("theme", "Unclassified"),
            "available": verified,
            "url": f"data/web/geojson/{name}.geojson" if verified else None,
            "source_path": None,
            "source": "Quantarctica local converted manifest; original provider must be checked per layer",
            "source_crs": entry.get("source_crs"),
            "target_crs": entry.get("target_crs"),
            "feature_count": entry.get("feature_count") if verified else 0,
            "bytes": candidate.stat().st_size if verified else 0,
            "sha256": expected_hash if verified else None,
            "license": "Unverified for this derivative; consult original dataset metadata before reuse",
            "kind": "derived_vector" if verified else "unavailable",
            "reason": None if verified else "No hash-verified web derivative in the conversion manifest",
        })
    return {
        "schema_version": 1,
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "catalog_source": "data/quantarctica/converted/manifest.json",
        "layers": layers,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=Path(r"C:\AMOH\data\quantarctica\converted\manifest.json"))
    parser.add_argument("--public", type=Path, default=PUBLIC)
    parser.add_argument("--check", action="store_true", help="Verify the committed catalog against imported Pages assets")
    args = parser.parse_args()
    target = args.public / "quantarctica/quantarctica_catalog.json"
    if args.check:
        catalog = json.loads(target.read_text(encoding="utf-8"))
        published = [layer for layer in catalog["layers"] if layer["available"]]
        for layer in published:
            source = args.public / Path(layer["url"]).relative_to("data")
            if not source.is_file() or sha256(source) != layer["sha256"]:
                raise SystemExit(f"Missing or changed Pages asset: {layer['name']}")
        print(f"Verified {len(published)} published Quantarctica assets")
        return
    catalog = build_catalog(args.manifest, args.public)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    ready = sum(layer["available"] for layer in catalog["layers"])
    print(f"{ready}/{len(catalog['layers'])} hash-verified layers; {target}")


if __name__ == "__main__":
    main()
