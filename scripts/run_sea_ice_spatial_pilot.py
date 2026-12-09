"""Historical Bellingshausen sea-ice pilot using ASF and OSI SAF observations."""
import argparse
from datetime import date, timedelta
from hashlib import file_digest
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import urlopen

from netCDF4 import Dataset, num2date
import numpy as np

ASF = "https://api.daac.asf.alaska.edu/services/search/param"
OSI = "https://thredds.met.no/thredds/fileServer/osisaf/met.no/reprocessed/ice/conc_438_files"
BOUNDS = (-90, -73, -55, -61)
LEADS = (1, 3, 7)
# OSI-438 status masks: land, lake, high_t2m, spatial_interp, temporal_interp.
EXCLUDED_STATUS_FLAGS = 1 | 2 | 16 | 32 | 64


def scenes(day):
    west, south, east, north = BOUNDS
    query = urlencode({
        "intersectsWith": f"POLYGON(({west} {south},{east} {south},{east} {north},{west} {north},{west} {south}))",
        "platform": "Sentinel-1", "beamMode": "EW", "processingLevel": "GRD_MD",
        "start": day.isoformat(), "end": (day + timedelta(days=8)).isoformat(),
        "maxResults": 250, "output": "geojson",
    })
    url = f"{ASF}?{query}"
    with urlopen(url, timeout=60) as response:
        features = json.load(response)["features"]
    selected = []
    for feature in features:
        scene = feature["properties"]
        if scene["polarization"] == "HH+HV":
            selected.append({
                "id": scene["sceneName"], "acquired_utc": scene["startTime"],
                "download_url": scene["url"], "footprint": feature["geometry"],
            })
    return {"query": url, "possibly_truncated": len(features) == 250,
            "scenes": sorted(selected, key=lambda scene: scene["id"])}


def observation(day, cache):
    stamp = day.strftime("%Y%m%d")
    name = f"ice_conc_sh_ease2-250_icdr-v3p0-amsr_{stamp}1200.nc"
    url = f"{OSI}/{day:%Y/%m}/{name}"
    path = cache / name
    if not path.exists():
        with urlopen(url, timeout=60) as response:
            content = response.read()
        with NamedTemporaryFile(dir=cache, delete=False) as temporary:
            temporary.write(content)
        Path(temporary.name).replace(path)
    with path.open("rb") as source:
        digest = file_digest(source, "sha256").hexdigest()
    with Dataset(path) as dataset:
        time = dataset["time"]
        stamp = num2date(time[0], time.units, calendar=getattr(time, "calendar", "standard"))
        if stamp.strftime("%Y-%m-%d") != day.isoformat() or dataset["ice_conc"].units != "%":
            raise ValueError(f"Unexpected OSI SAF date or concentration units: {path}")
        lon, lat = (dataset[key][:].astype(float).filled(np.nan) for key in ("lon", "lat"))
        concentration = dataset["ice_conc"][0].astype(float).filled(np.nan)
        flags = dataset["status_flag"][0].filled(32767)
    concentration[((flags & EXCLUDED_STATUS_FLAGS) != 0) | (concentration < 0) | (concentration > 100)] = np.nan
    return concentration, lon, lat, {"url": url, "sha256": digest, "date": day.isoformat()}


def evaluate(day, cache):
    initial, lon, lat, source = observation(day, cache)
    west, south, east, north = BOUNDS
    region = (west <= lon) & (lon <= east) & (south <= lat) & (lat <= north)
    scores = []
    for lead in LEADS:
        target, target_lon, target_lat, verification = observation(day + timedelta(days=lead), cache)
        if not all(np.array_equal(a, b, equal_nan=True) for a, b in ((lon, target_lon), (lat, target_lat))):
            raise ValueError("OSI SAF grids differ")
        paired = region & np.isfinite(initial) & np.isfinite(target)
        if not paired.any():
            raise ValueError(f"No paired valid cells for lead {lead}")
        predicted_ice = initial[paired] >= 15
        observed_ice = target[paired] >= 15
        union = int((predicted_ice | observed_ice).sum())
        scores.append({
            "lead_days": lead, "verification": verification, "paired_cells": int(paired.sum()),
            "region_cells_including_land": int(region.sum()),
            "mae_percentage_points": float(np.abs(initial[paired] - target[paired]).mean()),
            "ice_iou": int((predicted_ice & observed_ice).sum()) / union if union else None,
        })
    return {"method": "retrospective persistence", "ice_threshold_percent": 15,
            "source": source, "scores": scores}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True, help="Raw data root outside the repository")
    parser.add_argument("--date", type=date.fromisoformat, required=True, help="OSI-438 initialization date")
    args = parser.parse_args()
    data_root = args.data.resolve()
    if data_root.is_relative_to(Path(__file__).resolve().parents[1]):
        parser.error("--data must be outside the OLEA checkout")
    cache = data_root / "sea_ice_pilot"
    cache.mkdir(parents=True, exist_ok=True)
    report = {
        "bbox_wgs84": BOUNDS, "credit": f"copyright {args.date.year} EUMETSAT",
        "sentinel_1_catalog": scenes(args.date), "baseline": evaluate(args.date, cache),
    }
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
