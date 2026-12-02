#!/usr/bin/env python3
"""Build apps/web/public/data/science/multispecies_migrations.json from the
real, local RAATD (Ropert-Coudert) multi-taxa tracking shapefiles bundled in
Quantarctica v4 (Zenodo-derived, CC BY 4.0), at
C:\\AMOH\\data\\quantarctica\\v4\\raw\\Quantarctica4\\Biology\\MarineMammals\\.

No synthetic or fabricated points: every fix is a real Argos/GPS daily
position from the RAATD dataset, reprojected from EPSG:3031 to EPSG:4326 with
pyproj. Depth is sampled from the real local IBCSO v2 bed grid
(IBCSO_v2_bed_WGS84.tif). Only species with real continuous telemetry tracks
are included (5 marine mammals). Penguins and albatrosses/petrels have only
occurrence points or Important Bird Area polygons locally (no tracks), so
they are explicitly left out rather than invented -- see NOT_INCLUDED below.

Per-individual RDP (Ramer-Douglas-Peucker) simplification is applied in the
native projected CRS (EPSG:3031, meters) so the tolerance is a true distance,
then points are re-densified for any gap > 150 km with great-circle
interpolation on the client (OneOceanCanvas.greatCircle), matching the
existing whale-corridor rendering. This script only ships the simplified
real fixes; it never invents intermediate positions itself.
"""
import hashlib
import json
import math
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np
import pyproj
import rasterio
import shapefile

AMOH_DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/root/mnt/AMOH/data")
REPO = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(".")
MARINE_MAMMALS = AMOH_DATA / "quantarctica/v4/raw/Quantarctica4/Biology/MarineMammals"
IBCSO_TIF = AMOH_DATA / "bathymetry/ibcso_v2/IBCSO_v2_bed_WGS84.tif"
OUT = REPO / "apps/web/public/data/science/multispecies_migrations.json"

SPECIES = {
    "HUWH": {
        "file": "HumpbackWhaleTrack",
        "common_es": "Ballena jorobada",
        "common_en": "Humpback whale",
        "scientific": "Megaptera novaeangliae",
        "guild": "cetaceos",
        "guild_label_es": "Cetáceos",
        "color": "#7c5cff",
    },
    "SOES": {
        "file": "SouthernElephantSealTrack",
        "common_es": "Elefante marino del sur",
        "common_en": "Southern elephant seal",
        "scientific": "Mirounga leonina",
        "guild": "pinnipedos",
        "guild_label_es": "Pinnípedos",
        "color": "#2fb8c6",
    },
    "ANFS": {
        "file": "AntarcticFurSealTrack",
        "common_es": "Lobo fino antártico",
        "common_en": "Antarctic fur seal",
        "scientific": "Arctocephalus gazella",
        "guild": "pinnipedos",
        "guild_label_es": "Pinnípedos",
        "color": "#3ddc84",
    },
    "CRAS": {
        "file": "CrabeaterSealTrack",
        "common_es": "Foca cangrejera",
        "common_en": "Crabeater seal",
        "scientific": "Lobodon carcinophaga",
        "guild": "pinnipedos",
        "guild_label_es": "Pinnípedos",
        "color": "#ffb347",
    },
    "WESE": {
        "file": "WeddellSealTrack",
        "common_es": "Foca de Weddell",
        "common_en": "Weddell seal",
        "scientific": "Leptonychotes weddellii",
        "guild": "pinnipedos",
        "guild_label_es": "Pinnípedos",
        "color": "#ff6f91",
    },
}

NOT_INCLUDED = [
    {
        "candidate_es": "Pingüino Adelia / Emperador / Barbijo",
        "candidate_en": "Adelie / Emperor / Chinstrap penguin",
        "reason": "Solo hay puntos de ocurrencia GBIF/eBird y polígonos de Important Bird Area en los datos "
        "locales; ningún shapefile de trayectoria (track) por individuo como el de RAATD para mamíferos marinos.",
    },
    {
        "candidate_es": "Albatros errante / de ceja negra, petreles",
        "candidate_en": "Wandering / black-browed albatross, petrels",
        "reason": "Mismo caso: Auer_GBIF_eBirdObservationDatasetClipped.shp y las capas de Important Bird Area "
        "son ocurrencias o áreas, no trayectorias migratorias por individuo.",
    },
]

# Low-confidence humpback whale tracks already flagged in raatd_unassigned.json
# (no fixes south of 50 S; sector assigned by heading hypothesis, not observed).
UNASSIGNED_WHALE_IDS = {"13440_111871", "13440_112721", "88717_Eden2009", "98139_JIP2010"}

TO_WGS84 = pyproj.Transformer.from_crs("EPSG:3031", "EPSG:4326", always_xy=True)
# NOTE: pre-projecting to ESRI:54099 (Spilhaus) server-side was attempted but this
# environment's PROJ build cannot construct that transformation (ESRI method
# "Adams_Square_II" has no proj4/pipeline export registered in this proj.db, even
# though the CRS itself resolves and the native `adams_ws2` operator exists).
# Projection to the Spilhaus canvas is instead done client-side, once per track,
# in apps/web/src/lib/fluid-migration-engine.ts, reusing OneOceanCanvas's proven
# nav-mesh-based project() -- this script ships real WGS84 lon/lat only.


def haversine_km(lon1, lat1, lon2, lat2):
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1, math.sqrt(a)))


def rdp(points, epsilon):
    """Ramer-Douglas-Peucker on a list of (x, y) tuples in a projected CRS (meters)."""
    if len(points) < 3:
        return points
    start, end = points[0], points[-1]

    def perp_dist(p, a, b):
        if a == b:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        num = abs((b[1] - a[1]) * p[0] - (b[0] - a[0]) * p[1] + b[0] * a[1] - b[1] * a[0])
        den = math.hypot(b[0] - a[0], b[1] - a[1])
        return num / den

    dmax, idx = 0.0, 0
    for i in range(1, len(points) - 1):
        d = perp_dist(points[i], start, end)
        if d > dmax:
            dmax, idx = d, i
    if dmax > epsilon:
        left = rdp(points[: idx + 1], epsilon)
        right = rdp(points[idx:], epsilon)
        return left[:-1] + right
    return [start, end]


def load_daily(abbr, file_stem):
    sf = shapefile.Reader(str(MARINE_MAMMALS / f"Ropert-Coudert_RAATD_{file_stem}Daily.shp"))
    by_ind = defaultdict(list)
    for sr in sf.iterShapeRecords():
        rec = sr.record
        pt = sr.shape.points[0]
        by_ind[rec[0]].append((rec[2], pt[0], pt[1]))  # (date, x3031, y3031)
    for ind in by_ind:
        by_ind[ind].sort(key=lambda t: t[0])
    return by_ind


def load_ibcso_band(tif_path):
    with rasterio.open(tif_path) as ds:
        band = ds.read(1)
        inv = ~ds.transform
    return band, inv


def sample_depths(lonlat_points, band, inv):
    if not lonlat_points:
        return []
    rows = []
    cols = []
    for lon, lat in lonlat_points:
        c, r = inv * (lon, lat)
        rows.append(int(r))
        cols.append(int(c))
    rows = np.clip(np.array(rows), 0, band.shape[0] - 1)
    cols = np.clip(np.array(cols), 0, band.shape[1] - 1)
    return band[rows, cols].astype(int).tolist()


def main():
    assert MARINE_MAMMALS.exists(), f"RAATD source not found at {MARINE_MAMMALS}"
    assert IBCSO_TIF.exists(), f"IBCSO bed grid not found at {IBCSO_TIF}"

    individuals = []
    species_counts = defaultdict(int)
    guild_counts = defaultdict(int)
    rdp_tolerance_m = 12000  # 12 km in the native polar-stereographic CRS
    print("Loading IBCSO v2 bed grid into memory...", file=sys.stderr)
    band, inv = load_ibcso_band(IBCSO_TIF)
    print("IBCSO loaded.", file=sys.stderr)

    for abbr, meta in SPECIES.items():
        by_ind = load_daily(abbr, meta["file"])
        print(f"{abbr}: {len(by_ind)} individuals, processing...", file=sys.stderr)
        for ind_id, fixes in by_ind.items():
            if len(fixes) < 2:
                continue
            xy = [(x, y) for _, x, y in fixes]
            simplified_xy = rdp(xy, rdp_tolerance_m)
            simplified_set = set(simplified_xy)
            # Keep simplified points in original chronological order with their dates.
            kept = [(d, x, y) for (d, x, y) in fixes if (x, y) in simplified_set]
            # rdp() can revisit duplicate coordinates; de-dup while preserving order.
            seen = set()
            kept_unique = []
            for d, x, y in kept:
                key = (round(x, 1), round(y, 1))
                if key in seen:
                    continue
                seen.add(key)
                kept_unique.append((d, x, y))
            if len(kept_unique) < 2:
                kept_unique = [fixes[0], fixes[-1]]

            lons_k, lats_k = TO_WGS84.transform([x for _, x, _ in kept_unique], [y for _, _, y in kept_unique])
            lonlat = list(zip(lons_k, lats_k))
            depths = sample_depths(lonlat, band, inv)

            all_lons, all_lats = TO_WGS84.transform([x for _, x, _ in fixes], [y for _, _, y in fixes])
            total_km = 0.0
            for i in range(1, len(fixes)):
                total_km += haversine_km(all_lons[i - 1], all_lats[i - 1], all_lons[i], all_lats[i])
            d0, dN = fixes[0][0], fixes[-1][0]
            days = max(1, (dN - d0).days)
            avg_speed_km_day = round(total_km / days, 2)

            path = []
            for (d, _x, _y), (lon, lat), depth in zip(kept_unique, lonlat, depths):
                path.append({
                    "lon": round(lon, 4),
                    "lat": round(lat, 4),
                    "date": d.isoformat(),
                    "julian_day": d.timetuple().tm_yday,
                    "depth_m": int(depth),
                })

            low_conf = ind_id in UNASSIGNED_WHALE_IDS
            individuals.append({
                "individual": ind_id,
                "species_code": abbr,
                "species_common_es": meta["common_es"],
                "species_common_en": meta["common_en"],
                "species_scientific": meta["scientific"],
                "guild": meta["guild"],
                "guild_label_es": meta["guild_label_es"],
                "color": meta["color"],
                "start_date": d0.isoformat(),
                "end_date": dN.isoformat(),
                "n_fixes_raw": len(fixes),
                "n_fixes_simplified": len(path),
                "total_distance_km": round(total_km, 1),
                "avg_speed_km_day": avg_speed_km_day,
                "mean_depth_m": int(round(sum(p["depth_m"] for p in path) / len(path))),
                "confidence": "baja" if low_conf else "alta",
                "confidence_note": (
                    "Sin fijos observados al sur de 50° S; sector reproductivo hipotético por rumbo, no observado."
                    if low_conf else None
                ),
                "path": path,
            })
            species_counts[abbr] += 1
            guild_counts[meta["guild"]] += 1

    out = {
        "generated_by": "scripts/build_multispecies_migrations.py",
        "source": {
            "dataset": "RAATD (Retrospective Analysis of Antarctic Tracking Data), Ropert-Coudert et al.",
            "distribution": "Quantarctica v4, Biology/MarineMammals (CC BY 4.0)",
            "zenodo": "https://doi.org/10.5281/zenodo.3722948",
            "crs_native": "EPSG:3031 (WGS 84 Antarctic Polar Stereographic)",
            "depth_source": "IBCSO v2 bed grid (IBCSO_v2_bed_WGS84.tif), nearest-cell sample at 0.01°",
        },
        "projection": {
            "note": "Each path point carries WGS84 lon/lat only. Projection to the Spilhaus (ESRI:54099) "
            "canvas used by the observatory is done client-side, once per track at load time, by "
            "apps/web/src/lib/fluid-migration-engine.ts, reusing the same nav-mesh project() already proven "
            "in OneOceanCanvas.tsx for the existing whale corridors -- this environment's pyproj/PROJ build "
            "cannot construct an EPSG:4326->ESRI:54099 transformation (the ESRI method Adams_Square_II has no "
            "proj4/pipeline export registered in its proj.db here).",
            "crs_storage": "EPSG:4326",
            "crs_canvas": "ESRI:54099",
        },
        "simplification": {
            "method": "Ramer-Douglas-Peucker on native EPSG:3031 coordinates",
            "tolerance_m": rdp_tolerance_m,
            "note": "Gaps left by simplification are re-densified for rendering only, client-side, with "
            "great-circle interpolation (see OneOceanCanvas.greatCircle); no new fixes are stored here.",
        },
        "species": {abbr: {k: v for k, v in meta.items() if k != "file"} for abbr, meta in SPECIES.items()},
        "species_not_included": NOT_INCLUDED,
        "counts": {
            "individuals_total": len(individuals),
            "by_species": dict(species_counts),
            "by_guild": dict(guild_counts),
            "fixes_raw_total": sum(i["n_fixes_raw"] for i in individuals),
            "fixes_simplified_total": sum(i["n_fixes_simplified"] for i in individuals),
        },
        "individuals": individuals,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sha = hashlib.sha256(OUT.read_bytes()).hexdigest()
    print(json.dumps({"path": str(OUT), "sha256": sha, "bytes": OUT.stat().st_size, "counts": out["counts"]}, indent=2))


if __name__ == "__main__":
    main()
