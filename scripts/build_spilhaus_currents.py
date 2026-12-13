"""Build the static Spilhaus surface-current field used by the One Ocean map.

The field logic lives in ``services/backend/app/ocean/spilhaus_currents.py`` (shared with the
daily ``currents`` job of ``scripts/run_ocean_forecasts.py``, which publishes to data/live/ocean/).
This script writes the static fallback copy to apps/web/public/data/science/ and registers both
files with SHA-256 in scientific_products.json.

Usage:
  python scripts/build_spilhaus_currents.py --data C:/AMOH/data            # reuse latest cache
  python scripts/build_spilhaus_currents.py --data C:/AMOH/data --refresh  # new snapshot
"""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "backend"))

from app.ocean import spilhaus_currents  # noqa: E402

SCIENCE = ROOT / "apps/web/public/data/science"


def update_manifest(names):
    path = SCIENCE / "scientific_products.json"
    index = json.loads(path.read_bytes())
    for name in names:
        content = (SCIENCE / name).read_bytes()
        index[name] = {"bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}
    path.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=Path(os.environ.get("OLEA_DATA", "C:/AMOH/data")))
    parser.add_argument("--refresh", action="store_true", help="download a new snapshot")
    args = parser.parse_args()

    cache, hour = spilhaus_currents.snapshot_dir(args.data / "ocean_cache/spilhaus_currents", args.refresh)
    try:
        meta, binary = spilhaus_currents.build(SCIENCE / "one_ocean_land.png", cache, hour,
                                               log=lambda m: print(m, flush=True))
    except RuntimeError as exc:
        raise SystemExit(str(exc)) from None
    (SCIENCE / "spilhaus_currents.bin").write_bytes(binary)
    (SCIENCE / "spilhaus_currents.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    update_manifest(("spilhaus_currents.json", "spilhaus_currents.bin"))
    print(f"{meta['sample_count']} samples -> {meta['grid_nodes_with_data']} Spilhaus nodes; "
          f"median {meta['speed_m_s']['median']} m/s")


if __name__ == "__main__":
    main()
