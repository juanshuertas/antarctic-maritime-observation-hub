#!/usr/bin/env python3
"""Run OLEA's ocean forecasts and monitors and write dated, hashed JSON products.

    python scripts/run_ocean_forecasts.py --out pages/olea/data/live/ocean --cache .cache/ocean
    python scripts/run_ocean_forecasts.py --jobs navigation,cameras --out /tmp/ocean

Jobs:
  sea_ice     NSIDC Sea Ice Index -> ML extent forecast by sector (1-30 days)
  sea_level   UHSLC + ERA5 + IOC + Open-Meteo -> tide + learned residual, 72 h
  navigation  Open-Meteo Marine/forecast grid + Drake crossing windows, 7 days
  cameras     public station/ship webcams -> image metrics and vessel candidates
  media       Commons / iNaturalist / Flickr (CC) + FieldFly drone shots -> metrics
  anomalies   UHSLC + ERA5 -> LSTM sea-level anomaly candidates (telemanom), needs torch
  currents    Open-Meteo Marine (MeteoFrance SMOC) -> Spilhaus surface-current field, needs pyproj>=3.8

Every product is written with its SHA-256 into ``index.json``. A job that fails keeps the
previous product untouched and records the error; nothing is filled in.
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
import traceback
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.ocean import camera_4d, cameras, marine, open_media, sea_ice, sea_level, sea_level_anomaly  # noqa: E402
from app.ocean.common import cached_download, iso, sha256_bytes, utc_now, write_json  # noqa: E402

JOBS = ("sea_ice", "sea_level", "navigation", "cameras", "media", "anomalies", "currents")
LAND_MASK = REPO / "apps/web/public/data/science/one_ocean_land.png"


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def scene_4d(out: Path):
    """Keyframes for the 4D scenes. The depth model is loaded only when there is a new picture."""
    model: list = []

    def depth(image):
        if not model:
            model.append(camera_4d.depth_model())
        return model[0](image)

    def on_frame(cam, entry, data):
        if entry["analysis"]["descriptors"]["dark_frame"]:
            return
        meta = {"key": cam.key, "name": cam.name, "operator": cam.operator, "lat": cam.lat, "lon": cam.lon, "page": cam.page,
                "credit": entry["credit"], "licence": entry["licence"]}
        camera_4d.publish_frame(out, meta, data, entry["sha256"], entry["checked_utc"], depth,
                                (entry["analysis"].get("detection") or {}).get("objects"))

    return on_frame


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--cache", type=Path, default=None)
    ap.add_argument("--jobs", default=",".join(JOBS))
    ap.add_argument("--no-detect", action="store_true", help="skip the torch object detector")
    args = ap.parse_args()
    jobs = [j.strip() for j in args.jobs.split(",") if j.strip()]
    unknown = set(jobs) - set(JOBS)
    if unknown:
        ap.error(f"unknown jobs: {sorted(unknown)}")
    out, now = args.out, utc_now()
    out.mkdir(parents=True, exist_ok=True)
    index = read_json(out / "index.json") or {"products": {}}
    products = index.setdefault("products", {})

    def publish(job: str, name: str, payload) -> None:
        digest = write_json(out / name, payload)
        products[name] = {"job": job, "generated_utc": payload.get("generated_utc", iso(now)), "sha256": digest,
                          "bytes": (out / name).stat().st_size, "status": "ok"}
        print(f"[ok] {name} {digest[:12]}")

    def publish_bytes(job: str, name: str, data: bytes, generated: str) -> None:
        (out / name).write_bytes(data)
        products[name] = {"job": job, "generated_utc": generated, "sha256": sha256_bytes(data),
                          "bytes": len(data), "status": "ok"}
        print(f"[ok] {name} {products[name]['sha256'][:12]}")

    failures = 0
    for job in jobs:
        try:
            if job == "sea_ice":
                data = cached_download(sea_ice.SOURCE_URL, args.cache, "nsidc/regional_daily.xlsx", max_age_h=6, timeout=120)
                publish(job, "sea_ice_forecast.json", sea_ice.run(data, sha256_bytes(data), iso(now)))
            elif job == "sea_level":
                publish(job, "sea_level_forecast.json", sea_level.run(args.cache, now))
            elif job == "navigation":
                summary, grid = marine.run(now)
                publish(job, "navigation_forecast.json", summary)
                publish(job, "navigation_grid.json", grid)
            elif job == "cameras":
                product, history = cameras.run(now, read_json(out / "cameras.json"), read_json(out / "cameras_history.json"),
                                               detect=not args.no_detect, on_frame=scene_4d(out))
                for c in product["cameras"]:
                    if (out / "4d" / c["key"] / "scene.json").exists():
                        c["scene_4d"] = f"4d/{c['key']}/scene.json"
                publish(job, "cameras.json", product)
                if not args.no_detect:
                    from app.ocean import camera_4d, vision
                    print("4D frames recognised:", camera_4d.label_frames(out, vision.detect_objects, vision.VOCABULARY))
                publish(job, "cameras_history.json", {"generated_utc": iso(now), **history})
            elif job == "anomalies":
                detail, geojson = sea_level_anomaly.run(args.cache, now)
                publish(job, "sea_level_anomalies.json", detail)
                publish(job, "sea_level_anomalies.geojson", geojson)
            elif job == "currents":
                # Imported here: pyproj>=3.8 (ESRI:54099) needs Python 3.12 and only this job uses it.
                from app.ocean import spilhaus_currents
                # Never under --out: that folder is committed to Pages as is.
                root = (args.cache or Path(tempfile.mkdtemp(prefix="olea-currents-"))) / "spilhaus_currents"
                cache, hour = spilhaus_currents.snapshot_dir(root, refresh=True, now=now)
                meta, field = spilhaus_currents.build(LAND_MASK, cache, hour, log=lambda m: print(m, flush=True))
                spilhaus_currents.prune(root, keep=2)
                # The field first, then the JSON that names its SHA-256: the web checks they match.
                publish_bytes(job, "spilhaus_currents.bin", field, iso(now))
                publish(job, "spilhaus_currents.json", {"generated_utc": iso(now), **meta})
            elif job == "media":
                publish(job, "open_media.json", open_media.run(now, REPO, out, read_json(out / "open_media.json"),
                                                               detect=not args.no_detect))
        except Exception as exc:  # keep the previous product, record why this run failed
            failures += 1
            traceback.print_exc()
            index.setdefault("errors", {})[job] = {"utc": iso(now), "error": f"{type(exc).__name__}: {str(exc)[:300]}"}
            continue
        index.get("errors", {}).pop(job, None)
    index["updated_utc"] = iso(now)
    write_json(out / "index.json", index)
    return 1 if failures == len(jobs) else 0


if __name__ == "__main__":
    raise SystemExit(main())
