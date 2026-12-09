"""Bring IBCSO v2 and the NASA grids onto the Lindeque 5 km EPSG:3031 label grid.

Why this script exists
----------------------
The Khalifa sediment-thickness model (``services/backend/app/services/geophysics_ml.py``)
samples every predictor at the cells of the label grid (Lindeque et al. 2016,
EPSG:3031, 5 km). Three predictors were not usable as delivered:

* IBCSO v2 bed (PANGAEA 937574) is EPSG:9354 at 500 m. EPSG:9354 and
  EPSG:3031 are both polar stereographic but with DIFFERENT standard parallels
  (-65 vs -71), so overlaying them without reprojection misregisters the coast
  by kilometres. Until now the model ran with no bathymetry at all, which left
  gate 1 ("does gravity/magnetics add anything beyond water depth?") unanswerable.
* BedMachine Antarctica v4 (NASA MEaSUREs, NSIDC-0756) is EPSG:3031 at 500 m.
* MEaSUREs ice surface velocity (Mouginot/Rignot, NASA) is EPSG:3031 at 450 m.

Method (identical for every source, so no source gets special treatment):
each 5 km label cell is read through a GDAL WarpedVRT onto a 500 m grid whose
cell edges coincide with the label cell edges (10 x 10 sub-cells per label
cell), and aggregated exactly in float64:

    mean, standard deviation (sub-cell roughness / gradient), valid fraction.

Continuous fields use bilinear resampling for the 9354 -> 3031 step (IBCSO)
and nearest for grids already in EPSG:3031 on 500 m-aligned edges (BedMachine:
nearest is then an exact copy). The BedMachine mask is categorical and is
turned into per-cell class fractions, never averaged as a number.

Nothing is imputed. A label cell whose block is less than half covered by
valid source pixels is written as missing (NaN / _FillValue), and the model
then drops that cell instead of inventing a value.

Every input's SHA-256 is recorded in ``derived_predictors_manifest.json``
next to the outputs, together with the exact resampling choices.

    python scripts/build_ku_derived_predictors.py --data C:/AMOH/data \
        --label C:/AMOH/data/geophysics/lindeque2016_sedthick/sedthick_total_v2_5km_epsg3031.nc
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import warnings

import numpy as np

warnings.filterwarnings("ignore", category=RuntimeWarning)  # all-NaN blocks are expected

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.services.netcdf_grid import Grid, read_grid, write_netcdf3  # noqa: E402

SUB = 10           # 500 m sub-cells per 5 km label cell, per axis
MIN_VALID = 0.5    # a block needs >= 50 % valid sub-cells to be written

Q4 = "quantarctica/v4/raw/Quantarctica4"
SOURCES = {
    "ibcso_bed": {
        "path": "bathymetry/ibcso_v2/IBCSO_v2_bed.tif",
        "out_dir": "geophysics/ibcso_v2_bathymetry",
        "out_stem": "IBCSO_v2_bed_epsg3031_5km",
        "var": "x_bathymetry_depth",
        "resampling": "bilinear",
        "doi": "10.1594/PANGAEA.937574",
        "url": "https://download.pangaea.de/dataset/937574/files/IBCSO_v2_bed.tif",
        "agency": "AWI / GEBCO Seabed 2030 (IBCSO v2)",
        "licence": "CC-BY-4.0",
        "units": "m, elevation (negative below sea level)",
        "citation": "Dorschel, B et al. (2022). Sci Data 9, 275. doi:10.1038/s41597-022-01366-7",
    },
    "bedmachine_bed": {
        "path": f"{Q4}/TerrainModels/BedMachineV4/Morlighem_BedMachineV4_BedElevation_500m.tif",
        "out_dir": "geophysics/nasa_bedmachine_v4",
        "out_stem": "BedMachineV4_bed_epsg3031_5km",
        "var": "x_nasa_bedmachine_bed",
        "resampling": "nearest",
    },
    "bedmachine_thickness": {
        "path": f"{Q4}/TerrainModels/BedMachineV4/Morlighem_BedMachineV4_IceThickness_500m.tif",
        "out_dir": "geophysics/nasa_bedmachine_v4",
        "out_stem": "BedMachineV4_icethickness_epsg3031_5km",
        "var": "x_nasa_ice_thickness",
        "resampling": "nearest",
    },
    "bedmachine_bed_error": {
        "path": f"{Q4}/TerrainModels/BedMachineV4/Morlighem_BedMachineV4_BedElevationError_500m.tif",
        "out_dir": "geophysics/nasa_bedmachine_v4",
        "out_stem": "BedMachineV4_bederror_epsg3031_5km",
        "var": "x_nasa_bed_error",
        "resampling": "nearest",
    },
    "measures_speed": {
        "path": f"{Q4}/Glaciology/IceFlow/Mouginot_MEaSUREs_IceSurfaceFlowSpeed_450m_QA.tif",
        "out_dir": "geophysics/nasa_measures_ice_velocity",
        "out_stem": "MEaSUREs_icespeed_epsg3031_5km",
        "var": "x_nasa_ice_speed",
        "resampling": "bilinear",
        "doi": "10.5067/D7GK8F5J8M8R",
        "agency": "NASA MEaSUREs (NSIDC-0484 v2), via Quantarctica 4",
        "licence": "NASA open data (see NSIDC use and copyright)",
        "units": "m/yr",
        "citation": "Rignot, E., J. Mouginot & B. Scheuchl (2017). MEaSUREs InSAR-Based "
                    "Antarctica Ice Velocity Map, Version 2. NASA NSIDC DAAC. "
                    "doi:10.5067/D7GK8F5J8M8R; Mouginot, J. et al. (2019).",
    },
}
BEDMACHINE_META = {
    "doi": "10.5067/POJQI54A45HX",
    "agency": "NASA MEaSUREs (NSIDC-0756 BedMachine Antarctica v4), via Quantarctica 4",
    "licence": "NASA open data (see NSIDC use and copyright)",
    "citation": "Morlighem, M. et al. (2026). Philos Trans A 384(2319):20240538, "
                "doi:10.1098/rsta.2024.0538; Morlighem, M. et al. (2020). Nat Geosci 13, "
                "132-137. NSIDC-0756 doi:10.5067/POJQI54A45HX",
}
for k in ("bedmachine_bed", "bedmachine_thickness", "bedmachine_bed_error"):
    SOURCES[k].update(BEDMACHINE_META)
SOURCES["bedmachine_bed"]["units"] = "m, elevation (negative below sea level)"
SOURCES["bedmachine_thickness"]["units"] = "m"
SOURCES["bedmachine_bed_error"]["units"] = "m (1-sigma bed elevation error)"

MASK_SOURCE = {
    "path": f"{Q4}/TerrainModels/BedMachineV4/Morlighem_BedMachineV4_Mask_500m.tif",
    "out_dir": "geophysics/nasa_bedmachine_v4",
    "classes": {0: "ocean", 1: "ice_free_land", 2: "grounded_ice", 3: "floating_ice"},
    **BEDMACHINE_META,
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def label_geometry(label_path: Path):
    g = read_grid(label_path, name="label")
    dx = float(g.dx)
    if abs(dx - 5000.0) > 1e-6 or abs(float(g.dy) - 5000.0) > 1e-6:
        raise SystemExit(f"label grid is not 5 km ({g.dx} x {g.dy})")
    return g


def aggregate(src_path: Path, g: Grid, resampling: str, categorical=None):
    """Return per-label-cell arrays (ny, nx) in the label grid's own row order."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT
    from rasterio.windows import Window

    nx, ny = g.x.size, g.y.size
    cell = 5000.0
    fine = cell / SUB
    left = float(g.x.min()) - cell / 2
    top = float(g.y.max()) + cell / 2
    transform = from_origin(left, top, fine, fine)
    W, H = nx * SUB, ny * SUB
    rs = Resampling.bilinear if resampling == "bilinear" else Resampling.nearest

    if categorical is None:
        out = {k: np.full((ny, nx), np.nan) for k in ("mean", "std", "valid_fraction")}
    else:
        out = {name: np.full((ny, nx), np.nan) for name in categorical.values()}
        out["valid_fraction"] = np.full((ny, nx), np.nan)

    with rasterio.open(src_path) as src:
        nodata = src.nodata
        if nodata is None:
            # Without a declared nodata, GDAL fills pixels OUTSIDE the source
            # extent with 0 -- which for the BedMachine mask is the code for
            # "ocean". Declare a value no class uses so out-of-extent stays
            # missing instead of silently becoming ocean.
            nodata = -128 if categorical is not None else -3.4e38
        with WarpedVRT(src, crs="EPSG:3031", transform=transform, width=W, height=H,
                       resampling=rs, src_nodata=nodata,
                       nodata=nodata if nodata is not None else None,
                       dtype="float64") as vrt:
            for r in range(ny):           # r counts rows from the TOP (north)
                band = vrt.read(1, window=Window(0, r * SUB, W, SUB), masked=True)
                arr = np.ma.filled(band.astype("float64"), np.nan)
                if nodata is not None:
                    arr[arr == nodata] = np.nan
                blk = arr.reshape(SUB, nx, SUB).transpose(1, 0, 2).reshape(nx, SUB * SUB)
                valid = np.isfinite(blk)
                vf = valid.mean(1)
                row = ny - 1 - r          # label grid y is ascending (south first)
                out["valid_fraction"][row] = vf
                ok = vf >= MIN_VALID
                if categorical is None:
                    with np.errstate(invalid="ignore"):
                        m = np.nanmean(np.where(valid, blk, np.nan), axis=1)
                        s = np.nanstd(np.where(valid, blk, np.nan), axis=1)
                    out["mean"][row] = np.where(ok, m, np.nan)
                    out["std"][row] = np.where(ok, s, np.nan)
                else:
                    for code, name in categorical.items():
                        frac = (blk == code).sum(1) / np.maximum(valid.sum(1), 1)
                        out[name][row] = np.where(ok, frac, np.nan)
    return out


def write(path: Path, name: str, values: np.ndarray, g: Grid) -> dict:
    write_netcdf3(path, Grid(values=values, x=g.x, y=g.y, name=name))
    fin = np.isfinite(values)
    return {"file": path.name, "variable": name, "sha256": sha256(path),
            "finite_cells": int(fin.sum()),
            "min": float(np.nanmin(values)) if fin.any() else None,
            "max": float(np.nanmax(values)) if fin.any() else None}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=Path("C:/AMOH/data"))
    ap.add_argument("--label", type=Path, default=None)
    ap.add_argument("--out-data", type=Path, default=None,
                    help="where to write geophysics/... outputs (default: --data)")
    ap.add_argument("--only", nargs="*", default=None)
    args = ap.parse_args()
    data = args.data
    out_data = args.out_data or data
    label = args.label or data / "geophysics/lindeque2016_sedthick/sedthick_total_v2_5km_epsg3031.nc"
    g = label_geometry(label)
    print(f"label grid {g.shape} at 5 km, sha256 {sha256(label)[:16]}...")

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generator": "scripts/build_ku_derived_predictors.py",
        "target_grid": {"crs": "EPSG:3031", "cell_m": 5000, "shape": list(g.shape),
                        "x_first": float(g.x[0]), "y_first": float(g.y[0]),
                        "label_file": label.name, "label_sha256": sha256(label)},
        "method": {"sub_cells_per_axis": SUB, "sub_cell_m": 5000 / SUB,
                   "min_valid_fraction": MIN_VALID,
                   "aggregation": "exact float64 mean and population std of the "
                                  "500 m sub-cells inside each 5 km label cell",
                   "imputation": "none; blocks under the valid threshold are missing"},
        "outputs": [],
    }

    for key, s in SOURCES.items():
        if args.only and key not in args.only:
            continue
        src = data / s["path"]
        if not src.exists():
            print(f"  MISSING {src} -- skipped"); continue
        print(f"  {key}: {src.name} ({s['resampling']})", flush=True)
        agg = aggregate(src, g, s["resampling"])
        od = out_data / s["out_dir"]
        od.mkdir(parents=True, exist_ok=True)
        files = [write(od / f"{s['out_stem']}.nc", s["var"], agg["mean"], g),
                 write(od / f"{s['out_stem']}_blockstd.nc", s["var"] + "_blockstd",
                       agg["std"], g)]
        manifest["outputs"].append({
            "key": key, "input": s["path"], "input_sha256": sha256(src),
            "resampling_to_500m": s["resampling"],
            **{k: s.get(k) for k in ("doi", "url", "agency", "licence", "units", "citation")},
            "files": files})

    if not args.only or "bedmachine_mask" in args.only:
        src = data / MASK_SOURCE["path"]
        if src.exists():
            print(f"  bedmachine_mask: {src.name} (nearest, class fractions)", flush=True)
            agg = aggregate(src, g, "nearest", categorical=MASK_SOURCE["classes"])
            od = out_data / MASK_SOURCE["out_dir"]
            files = [write(od / f"BedMachineV4_frac_{name}_epsg3031_5km.nc",
                           f"x_nasa_frac_{name}", agg[name], g)
                     for name in MASK_SOURCE["classes"].values()]
            manifest["outputs"].append({
                "key": "bedmachine_mask", "input": MASK_SOURCE["path"],
                "input_sha256": sha256(src), "resampling_to_500m": "nearest (categorical)",
                **{k: MASK_SOURCE.get(k) for k in ("doi", "agency", "licence", "citation")},
                "units": "fraction of the 5 km cell in each BedMachine mask class",
                "files": files})

    mpath = out_data / "geophysics/derived_predictors_manifest.json"
    old = {}
    if mpath.exists() and args.only:
        old = {o["key"]: o for o in json.loads(mpath.read_text(encoding="utf-8")).get("outputs", [])}
    for o in manifest["outputs"]:
        old[o["key"]] = o
    manifest["outputs"] = list(old.values())
    mpath.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"manifest -> {mpath}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
