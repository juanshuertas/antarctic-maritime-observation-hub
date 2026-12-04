"""Build the polar digital-twin grids used by the Cesium globe.

Inputs are products already on disk under ``--data`` (``C:\\AMOH\\data`` on the field laptop):

* IBCSO v2 ice-surface elevation, WGS84 GeoTIFF (``bathymetry/ibcso_v2``) -> relief of the
  sea floor and of the ice surface south of 50 deg S.
* BedMachine Antarctica v4.1 (NSIDC-0756, ``bathymetry/bedmachine_v4_nsidc``) -> surface, ice
  thickness, bed and mask, from which the browser draws rock / water / ice / air sections.

Nothing is modelled or inferred: elevations are block means of IBCSO cells and BedMachine values
are point samples of the 500 m grid. Each grid is written as gzip-compressed little-endian arrays
(row-delta int16 for elevations, raw int8 for the mask) plus a JSON description with provenance,
input SHA-256 and output statistics. Gzip is written with mtime=0 so reruns are byte-identical.

Usage::

    python scripts/build_polar_twin.py --data C:\\AMOH\\data --out apps/web/public/data/science
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path

import numpy as np

IBCSO_REL = Path("bathymetry/ibcso_v2/IBCSO_v2_ice-surface_WGS84.tif")
BEDMACHINE_REL = Path(
    "bathymetry/bedmachine_v4_nsidc/NSIDC-0756_BedMachineAntarctica_19700101-20191001_V04.1.nc"
)
NODATA = -32768


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 22), b""):
            digest.update(block)
    return digest.hexdigest()


def row_delta(values: np.ndarray) -> np.ndarray:
    """Modular int16 differences along each row; the browser restores them exactly."""
    wide = values.astype(np.int32)
    out = np.empty_like(wide)
    out[:, 0] = wide[:, 0]
    out[:, 1:] = np.diff(wide, axis=1)
    return ((out + 32768) % 65536 - 32768).astype("<i2")


def to_int16(values: np.ndarray, invalid: np.ndarray) -> np.ndarray:
    rounded = np.rint(np.where(invalid, 0, values)).clip(-32767, 32767).astype(np.int16)
    rounded[invalid] = NODATA
    return rounded


def write_grid(out: Path, stem: str, blob: bytes, meta: dict) -> None:
    buffer = io.BytesIO()
    with gzip.GzipFile(fileobj=buffer, mode="wb", compresslevel=9, mtime=0) as stream:
        stream.write(blob)
    payload = buffer.getvalue()
    (out / f"{stem}.bin").write_bytes(payload)
    meta["payload"] = {
        "file": f"{stem}.bin",
        "compression": "gzip",
        "bytes": len(payload),
        "uncompressed_bytes": len(blob),
        "sha256": hashlib.sha256(payload).hexdigest(),
    }
    text = json.dumps(meta, ensure_ascii=False, indent=1) + "\n"
    (out / f"{stem}.json").write_bytes(text.encode("utf-8"))
    print(stem, len(payload), meta["payload"]["sha256"])


def build_ibcso(data: Path, out: Path, fy: int, fx: int) -> None:
    import tifffile

    source = data / IBCSO_REL
    with tifffile.TiffFile(source) as tif:
        page = tif.pages[0]
        scale = page.tags["ModelPixelScaleTag"].value
        tie = page.tags["ModelTiepointTag"].value
        nodata = int(float(page.tags["GDAL_NODATA"].value))
        cells = page.asarray()
    if abs(scale[0] - scale[1]) > 1e-12 or tie[3] != -180 or tie[4] != -50:
        raise ValueError("Unexpected IBCSO WGS84 georeference")
    rows, cols = cells.shape[0] // fy, cells.shape[1] // fx
    grid = np.full((rows, cols), NODATA, dtype=np.int16)
    for r in range(rows):
        strip = cells[r * fy:(r + 1) * fy, :cols * fx].reshape(fy, cols, fx)
        valid = strip != nodata
        count = valid.sum(axis=(0, 2))
        total = np.where(valid, strip, 0).astype(np.float64).sum(axis=(0, 2))
        mean = np.divide(total, count, out=np.zeros(cols), where=count > 0)
        grid[r] = to_int16(mean, count == 0)
    valid = grid != NODATA
    meta = {
        "product": "OLEA polar twin · IBCSO v2 surface relief",
        "description": "Block mean of IBCSO v2 ice-surface elevation (sea floor in the ocean, ice "
                       "or rock surface on land), metres relative to mean sea level.",
        "source": {
            "dataset": "International Bathymetric Chart of the Southern Ocean (IBCSO) v2",
            "doi": "10.1594/PANGAEA.937574",
            "file": IBCSO_REL.as_posix(),
            "bytes": source.stat().st_size,
            "sha256": sha256(source),
        },
        "method": f"mean of valid {fy}x{fx} source cells; cells without data keep the sentinel",
        "grid": {
            "crs": "EPSG:4326",
            "origin_lon": -180.0,
            "origin_lat": -50.0,
            "step_lon": scale[0] * fx,
            "step_lat": -scale[1] * fy,
            "cols": cols,
            "rows": rows,
            "order": "row-major from origin_lat southwards, columns eastwards",
        },
        "arrays": [{"name": "elevation_m", "dtype": "int16", "encoding": "row-delta"}],
        "nodata": NODATA,
        "stats": {
            "valid_cells": int(valid.sum()),
            "min_m": int(grid[valid].min()),
            "max_m": int(grid[valid].max()),
        },
    }
    write_grid(out, "polar_twin_ibcso_surface", row_delta(grid).tobytes(), meta)


def build_bedmachine(data: Path, out: Path, stride: int) -> None:
    import h5py

    source = data / BEDMACHINE_REL
    offset = stride // 2
    pick = np.s_[offset::stride, offset::stride]
    with h5py.File(source, "r") as nc:
        x = nc["x"][offset::stride].astype(np.float64)
        y = nc["y"][offset::stride].astype(np.float64)
        mask = nc["mask"][pick].astype(np.int8)
        surface = nc["surface"][pick]
        thickness = nc["thickness"][pick]
        bed = nc["bed"][pick]
        version = nc.attrs["product_version"].decode()
        reference = nc.attrs["references"].decode()
        license_text = nc.attrs["license"].decode()
        bed_fill = float(nc["bed"].attrs["_FillValue"][0])
    if np.any(np.abs(np.diff(x) - (x[1] - x[0])) > 1e-6) or np.any(np.abs(np.diff(y) - (y[1] - y[0])) > 1e-6):
        raise ValueError("BedMachine axes are not regular")
    invalid_bed = ~np.isfinite(bed) | (bed == bed_fill)
    arrays = {
        "surface_m": to_int16(surface, ~np.isfinite(surface)),
        "thickness_m": to_int16(thickness, ~np.isfinite(thickness)),
        "bed_m": to_int16(bed, invalid_bed),
    }
    blob = b"".join(row_delta(values).tobytes() for values in arrays.values()) + mask.tobytes()
    classes = ["ocean", "ice_free_land", "grounded_ice", "floating_ice", "lake_vostok"]
    floating = mask == 3
    meta = {
        "product": "OLEA polar twin · BedMachine Antarctica occupancy columns",
        "description": "Point samples of BedMachine Antarctica surface, ice thickness, bed and mask. "
                       "The globe derives rock / water / ice / air along a section from these four "
                       "values; no value is interpolated between samples by this script.",
        "source": {
            "dataset": f"BedMachine Antarctica {version} (NSIDC-0756)",
            "reference": reference,
            "license": license_text,
            "file": BEDMACHINE_REL.as_posix(),
            "bytes": source.stat().st_size,
            "sha256": sha256(source),
        },
        "method": f"every {stride}th 500 m cell, starting at index {offset}",
        "vertical_reference": "metres above the EIGEN-6C4 geoid (mean sea level), as distributed",
        "grid": {
            "crs": "EPSG:3031",
            "x0_m": float(x[0]),
            "y0_m": float(y[0]),
            "dx_m": float(x[1] - x[0]),
            "dy_m": float(y[1] - y[0]),
            "cols": int(x.size),
            "rows": int(y.size),
            "order": "row-major following y0+row*dy, x0+col*dx",
        },
        "arrays": [
            {"name": name, "dtype": "int16", "encoding": "row-delta"} for name in arrays
        ] + [{"name": "mask", "dtype": "int8", "encoding": "raw", "classes": classes}],
        "nodata": NODATA,
        "stats": {
            "cells_by_mask": {name: int((mask == i).sum()) for i, name in enumerate(classes)},
            "max_thickness_m": int(arrays["thickness_m"].max()),
            "min_bed_m": int(arrays["bed_m"][~invalid_bed].min()),
            "floating_cells_with_cavity": int(
                (floating & ((surface - thickness) > bed + 1)).sum()
            ),
        },
    }
    write_grid(out, "polar_twin_bedmachine", blob, meta)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--ibcso-factor", type=int, nargs=2, default=(4, 10), metavar=("ROWS", "COLS"))
    parser.add_argument("--bedmachine-stride", type=int, default=10)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    build_ibcso(args.data, args.out, *args.ibcso_factor)
    build_bedmachine(args.data, args.out, args.bedmachine_stride)


if __name__ == "__main__":
    main()
