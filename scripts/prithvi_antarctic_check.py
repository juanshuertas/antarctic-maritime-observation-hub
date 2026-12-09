"""Is NASA/IBM Prithvi-EO-2.0 usable over Antarctica? A measured answer.

Prithvi-EO-2.0 was pre-trained on NASA's Harmonized Landsat-Sentinel (HLS v2)
product. HLS tiles global land but NOT Antarctica, so Antarctic scenes are
outside the pre-training distribution. Before anyone builds a Khalifa
product on Prithvi embeddings, this script measures how far outside.

Test: the model's own pre-training task. Each 224x224 chip (30 m, six bands
Blue, Green, Red, Narrow NIR, SWIR1, SWIR2 -- Sentinel-2 B02, B03, B04, B8A,
B11, B12) is masked at the pre-training ratio (75 %) and the model is asked to
reconstruct the hidden patches. The masked-patch MSE in the model's own
normalised units is compared between:

  * Antarctic sites (Antarctic Peninsula, Amundsen Sea margin, Ross Sea),
  * controls INSIDE the HLS footprint, including snow and glacier controls
    (Iceland, Patagonia) so that "Antarctic" is not confused with "icy".

Same model, same number of frames (1), same mask ratio, five random masks
per chip. No fine-tuning, no labels: this is an applicability check, not a
product. Imagery: Sentinel-2 L2A COGs from the Earth Search STAC
(Element 84, AWS Open Data); scene IDs and the BOA offset handling are
written to the report so every number can be reproduced.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[1]
# Raw data live outside the repo (AGENTS.md); override with OLEA_DATA.
DATA_HOME = Path(os.environ.get("OLEA_DATA", "C:/AMOH/data"))
# Model files (config.json, prithvi_mae.py, Prithvi_EO_V2_300M.pt, 1.3 GB) are
# NOT in the repo. Fetch them from Hugging Face at the pinned revision below:
#   https://huggingface.co/ibm-nasa-geospatial/Prithvi-EO-2.0-300M/tree/<rev>
MODEL_DIR = Path(os.environ.get("PRITHVI_DIR", DATA_HOME / "models" / "prithvi_eo_v2_300m"))
OUT_DEFAULT = DATA_HOME / "derived" / "prithvi" / "prithvi_antarctic_check.json"
sys.path.insert(0, str(MODEL_DIR))

STAC = "https://earth-search.aws.element84.com/v1"
ASSETS = ["blue", "green", "red", "nir08", "swir16", "swir22"]  # B02 B03 B04 B8A B11 B12
CHIP = 224
RES = 30.0
MASKS_PER_CHIP = 5
MODEL_REVISION = "9eb1b1102806593963daa333bcc491b1c6f8562f"

SITES = [
    # name, lat, lon, group, surface, months window
    ("King George Island (Fildes)", -62.20, -58.96, "antarctic", "coast / ice-free rock + glacier"),
    ("Anvers Island (Palmer)", -64.77, -64.05, "antarctic", "glacier + sea ice"),
    ("Marguerite Bay (Rothera)", -67.57, -68.13, "antarctic", "glacier + sea ice"),
    ("Pine Island Bay", -74.90, -101.0, "antarctic", "ice shelf / sea ice (Amundsen margin)"),
    ("McMurdo Dry Valleys", -77.55, 162.30, "antarctic", "ice-free valley"),
    ("Ross Island (McMurdo)", -77.85, 166.70, "antarctic", "ice shelf + volcanic rock"),
    ("Vatnajokull, Iceland", 64.40, -16.80, "control_ice", "ice cap"),
    ("Southern Patagonian Icefield", -50.30, -73.20, "control_ice", "icefield"),
    ("Perito Moreno, Patagonia", -50.48, -73.05, "control_ice", "glacier tongue + lake"),
    ("Aletsch Glacier, Alps", 46.45, 8.05, "control_ice", "valley glacier"),
    ("Svalbard (Nordenskiold Land)", 78.10, 16.00, "control_ice", "glaciers + tundra"),
    ("Sabana de Bogota", 4.70, -74.10, "control", "agriculture / urban"),
    ("Cartagena coast", 10.40, -75.50, "control", "coast / urban"),
    ("Abu Dhabi coast", 24.45, 54.40, "control", "desert coast"),
    ("Chihuahua, Mexico", 28.60, -106.10, "control", "dryland agriculture"),
]

def season(lat, group):
    if group == "antarctic":
        return ["2025-12-01/2026-02-28", "2024-12-01/2025-02-28", "2023-12-01/2024-02-29"]
    if lat < 0:
        return ["2025-01-01/2025-03-31", "2024-01-01/2024-03-31"]
    return ["2025-06-15/2025-09-15", "2024-06-15/2024-09-15"]


def find_scene(client, lat, lon, group):
    for window in season(lat, group):
        search = client.search(collections=["sentinel-2-l2a"],
                               intersects={"type": "Point", "coordinates": [lon, lat]},
                               datetime=window, query={"eo:cloud_cover": {"lt": 20}},
                               max_items=50)
        items = sorted(search.items(), key=lambda it: it.properties.get("eo:cloud_cover", 100))
        for it in items:
            if all(a in it.assets for a in ASSETS):
                return it
    return None


def read_chip(item, lat, lon):
    import rasterio
    from rasterio.warp import transform as wtransform
    from rasterio.windows import from_bounds
    from rasterio.enums import Resampling
    bands = []
    for a in ASSETS:
        href = item.assets[a].href
        with rasterio.open(href) as src:
            xs, ys = wtransform("EPSG:4326", src.crs, [lon], [lat])
            half = CHIP * RES / 2
            win = from_bounds(xs[0] - half, ys[0] - half, xs[0] + half, ys[0] + half, src.transform)
            arr = src.read(1, window=win, out_shape=(CHIP, CHIP),
                           resampling=Resampling.average, boundless=True, fill_value=0)
            bands.append(arr.astype("float32"))
    x = np.stack(bands)  # (6, H, W) DN
    props = item.properties
    baseline = float(props.get("s2:processing_baseline", "0") or 0)
    offset_applied = bool(props.get("earthsearch:boa_offset_applied", False))
    offset = 0.0
    if baseline >= 4.0 and not offset_applied:
        offset = -1000.0   # L2A BOA_ADD_OFFSET introduced with PB 04.00 (Jan 2022)
    nodata_frac = float((x == 0).all(0).mean())
    refl = np.clip(x + offset, 0, None)  # surface reflectance x 10000, HLS scale
    return refl, {"processing_baseline": baseline, "boa_offset_applied_by_provider": offset_applied,
                  "offset_applied_here": offset, "nodata_fraction": nodata_frac}


def main() -> int:
    import torch
    import yaml  # noqa: F401  (inference.py dependency check)
    from pystac_client import Client
    from prithvi_mae import PrithviMAE

    cfg = json.loads((MODEL_DIR / "config.json").read_text())["pretrained_cfg"]
    mean = np.array(cfg["mean"], "float32")[:, None, None]
    std = np.array(cfg["std"], "float32")[:, None, None]
    ckpt = MODEL_DIR / "Prithvi_EO_V2_300M.pt"
    ckpt_sha = hashlib.sha256(ckpt.read_bytes()).hexdigest()

    model_cfg = dict(cfg)
    for k in ("bands", "mean", "std", "origin_url", "paper_ids"):
        model_cfg.pop(k, None)
    model_cfg.update(num_frames=1, coords_encoding=[])
    torch.set_num_threads(2)
    model = PrithviMAE(**model_cfg)
    sd = torch.load(ckpt, map_location="cpu", weights_only=True)
    for k in list(sd):
        if "pos_embed" in k:
            del sd[k]
    missing, unexpected = model.load_state_dict(sd, strict=False)
    model.eval()

    client = Client.open(STAC)
    rows = []
    for name, lat, lon, group, surface in SITES:
        t0 = time.time()
        item = find_scene(client, lat, lon, group)
        if item is None:
            rows.append({"site": name, "group": group, "status": "no scene < 20 % cloud"})
            print(f"  {name}: no scene"); continue
        refl, meta = read_chip(item, lat, lon)
        if meta["nodata_fraction"] > 0.05:
            rows.append({"site": name, "group": group, "scene": item.id,
                         "status": f"chip {meta['nodata_fraction']:.0%} outside the scene footprint"})
            print(f"  {name}: chip off-footprint"); continue
        z = (refl - mean) / std
        xt = torch.from_numpy(z[None, :, None]).float()   # (1, C, T=1, H, W)
        losses, naive, skills = [], [], []
        with torch.no_grad():
            target = model.patchify(xt)            # (1, L, p*p*C), channel-last per patch
            C = xt.shape[1]
            for s in range(MASKS_PER_CHIP):
                torch.manual_seed(1000 + s)
                loss, pred, mask = model(xt, None, None, cfg["mask_ratio"])
                m = mask[0].bool()
                # Texture-fair reference: fill every hidden patch with the
                # per-band mean of the VISIBLE patches. A uniform snowfield is
                # trivially reconstructed by both, so raw MSE alone would
                # reward blandness; skill against this fill does not.
                vis = target[0, ~m].reshape(-1, C)
                fill = vis.mean(0)
                naive_pred = fill.repeat(target.shape[-1] // C)
                mse_m = float(((pred[0, m] - target[0, m]) ** 2).mean())
                mse_n = float(((naive_pred[None] - target[0, m]) ** 2).mean())
                losses.append(mse_m); naive.append(mse_n)
                skills.append(1.0 - mse_m / mse_n if mse_n > 0 else float("nan"))
        rows.append({
            "site": name, "group": group, "surface": surface, "lat": lat, "lon": lon,
            "scene": item.id, "datetime": item.properties.get("datetime"),
            "cloud_cover": item.properties.get("eo:cloud_cover"), **meta,
            "masked_mse": round(float(np.mean(losses)), 4),
            "masked_mse_sd": round(float(np.std(losses)), 4),
            "naive_fill_mse": round(float(np.mean(naive)), 4),
            "skill_vs_naive_fill": round(float(np.nanmean(skills)), 4),
            "skill_vs_naive_fill_sd": round(float(np.nanstd(skills)), 4),
            "mean_abs_z": round(float(np.abs(z).mean()), 3),
            "frac_pixels_any_band_abs_z_gt_3": round(float((np.abs(z) > 3).any(0).mean()), 4),
            "mean_reflectance_x1e4": [round(float(v), 1) for v in refl.reshape(6, -1).mean(1)],
            "status": "ok", "seconds": round(time.time() - t0, 1)})
        print(f"  {name:<30} {group:<12} mse={np.mean(losses):.3f} skill={np.nanmean(skills):+.3f}  |z|>3: "
              f"{rows[-1]['frac_pixels_any_band_abs_z_gt_3']:.2f}  {item.id}", flush=True)

    ok = [r for r in rows if r.get("status") == "ok"]
    summary = {}
    for g in ("antarctic", "control_ice", "control"):
        v = [r["masked_mse"] for r in ok if r["group"] == g]
        k = [r["skill_vs_naive_fill"] for r in ok if r["group"] == g]
        summary[g] = {"n": len(v),
                      "median_masked_mse": round(float(np.median(v)), 4) if v else None,
                      "median_skill_vs_naive_fill": round(float(np.median(k)), 4) if k else None,
                      "sites": [r["site"] for r in ok if r["group"] == g],
                      "masked_mse": v, "skill_vs_naive_fill": k}
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generator": "scripts/prithvi_antarctic_check.py",
        "model": {"id": "ibm-nasa-geospatial/Prithvi-EO-2.0-300M", "revision": MODEL_REVISION,
                  "checkpoint_sha256": ckpt_sha, "licence": "Apache-2.0",
                  "citation": "Szwarcman, D. et al. (2024). Prithvi-EO-2.0: A Versatile "
                              "Multi-Temporal Foundation Model for Earth Observation "
                              "Applications. arXiv:2412.02732",
                  "frames": 1, "mask_ratio": cfg["mask_ratio"],
                  "missing_keys": len(missing), "unexpected_keys": len(unexpected)},
        "imagery": {"stac": STAC, "collection": "sentinel-2-l2a",
                    "bands": "B02 B03 B04 B8A B11 B12 -> Prithvi Blue Green Red NarrowNIR SWIR1 SWIR2",
                    "chip": f"{CHIP} x {CHIP} at {RES:.0f} m (area-average resampled)"},
        "summary": summary, "sites": rows,
    }
    out = Path(os.environ.get("PRITHVI_OUT", OUT_DEFAULT))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(summary, indent=1))
    print(f"report -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
