"""Re-run the real KU sediment pipeline with 2 deg x 2 deg geographic CV blocks.

Wraps C:/AMOH/scripts/run_khalifa_pipeline.py unchanged except for the fold assignment:
samples are grouped by 2 deg x 2 deg longitude/latitude cells (from their EPSG:3031 position)
instead of square projected blocks. The 50 km exclusion buffer, models and baselines are the
pipeline's own. 10.1594/PANGAEA.869912 must not appear among the label/feature sources.

    python scripts/run_ku_block_cv_2deg.py --amoh C:/AMOH --label-units m \
        --out C:/AMOH/data/derived/geophysics/khalifa-ml-cpu-2deg
"""
import argparse
import sys
from pathlib import Path

import numpy as np

EXCLUDED_DOI = "10.1594/PANGAEA.869912"
BLOCK_DEG = 2.0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--amoh", type=Path, default=Path("C:/AMOH"))
    args, rest = parser.parse_known_args()
    sys.path.insert(0, str(args.amoh / "scripts"))
    sys.path.insert(0, str(args.amoh / "backend"))
    import run_khalifa_pipeline as pipeline
    from app.services import geophysics_catalog as cat
    from app.services import geophysics_ml as ml
    from app.services.polar_stereographic import xy_to_lonlat

    catalogue_text = Path(cat.__file__).read_text(encoding="utf-8")
    if EXCLUDED_DOI in catalogue_text:
        raise SystemExit(f"{EXCLUDED_DOI} is referenced by the catalogue; remove it before validating")

    def geographic_blocks(xs, ys, block_km, n_folds, seed):
        lon, lat = xy_to_lonlat(np.asarray(xs), np.asarray(ys))
        bx = np.floor((np.asarray(lon) + 180.0) / BLOCK_DEG).astype(int)
        by = np.floor((np.asarray(lat) + 90.0) / BLOCK_DEG).astype(int)
        bid = bx * 1000 + by
        uniq = np.unique(bid)
        perm = np.random.default_rng(seed).permutation(uniq.size)
        fold_of_block = {int(b): int(perm[i] % n_folds) for i, b in enumerate(uniq)}
        return np.array([fold_of_block[int(b)] for b in bid]), int(uniq.size)

    ml.spatial_blocks = geographic_blocks
    sys.argv = ["run_khalifa_pipeline.py", *rest]
    code = pipeline.main()
    print(f"block scheme: {BLOCK_DEG} deg x {BLOCK_DEG} deg geographic cells; excluded {EXCLUDED_DOI}")
    raise SystemExit(code)


if __name__ == "__main__":
    main()
