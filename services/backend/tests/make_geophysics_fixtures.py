#!/usr/bin/env python3
"""Synthetic NetCDF fixtures with the REAL file names, CRS and resolution.

These exist to test the pipeline's machinery and, above all, to check that
it can return a NEGATIVE result. They are NOT science and are written into
a separate fixture directory so they can never be mistaken for the
downloaded data.

Two scenarios:
  signal   -- thickness genuinely depends on bathymetry + gravity, plus a
              spatially smooth component. A sound pipeline should beat the
              baselines here.
  nosignal -- thickness is a smooth spatial field with NO dependence on any
              predictor. A sound pipeline MUST FAIL to beat the spatial
              k-NN baseline here. If it "wins", the validation is leaking.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.netcdf_grid import Grid, write_netcdf3  # noqa: E402


def smooth_field(ny, nx, rng, scale=6, amp=1.0):
    """Low-pass random field: stands in for spatial autocorrelation."""
    cy, cx = max(2, ny // scale), max(2, nx // scale)
    coarse = rng.normal(size=(cy, cx))
    yi = np.linspace(0, cy - 1, ny)
    xi = np.linspace(0, cx - 1, nx)
    r0 = np.clip(np.floor(yi).astype(int), 0, cy - 2)
    c0 = np.clip(np.floor(xi).astype(int), 0, cx - 2)
    fy = (yi - r0)[:, None]
    fx = (xi - c0)[None, :]
    a = coarse[np.ix_(r0, c0)]
    b = coarse[np.ix_(r0, c0 + 1)]
    c = coarse[np.ix_(r0 + 1, c0)]
    d = coarse[np.ix_(r0 + 1, c0 + 1)]
    return amp * ((a * (1 - fx) + b * fx) * (1 - fy) +
                  (c * (1 - fx) + d * fx) * fy)


def build(dest: Path, scenario: str, seed: int = 7) -> None:
    rng = np.random.default_rng(seed)
    # Amundsen Sea / Bellingshausen sector, EPSG:3031 metres, 5 km grid.
    res = 5000.0
    nx, ny = 180, 140
    x = -1.95e6 + np.arange(nx) * res
    y = -1.10e6 + np.arange(ny) * res

    bathy = -(500.0 + 3200.0 * (1.0 / (1.0 + np.exp(
        -(np.arange(ny)[:, None] - ny * 0.45) / 12.0)))) \
        + 180.0 * smooth_field(ny, nx, rng, 5)
    grav = 25.0 * smooth_field(ny, nx, rng, 7) - 0.004 * bathy
    boug = 40.0 * smooth_field(ny, nx, rng, 9) + 0.010 * bathy
    sigma = np.abs(2.0 + 1.5 * smooth_field(ny, nx, rng, 4))
    srd = 3.0 * smooth_field(ny, nx, rng, 6)
    mag = 120.0 * smooth_field(ny, nx, rng, 8)

    # ADMAP-2B style gaps: whole swathes with no near-surface coverage.
    mag2b = mag.copy()
    gapmask = smooth_field(ny, nx, rng, 3) > 0.35
    mag2b[gapmask] = np.nan

    spatial = 900.0 * smooth_field(ny, nx, rng, 5, 1.0)
    if scenario == "signal":
        thick_m = (1800.0
                   - 0.95 * bathy          # deeper water -> thicker
                   + 11.0 * grav
                   + 2.2 * np.abs(mag)
                   + spatial
                   + rng.normal(scale=120.0, size=(ny, nx)))
    elif scenario == "nosignal":
        thick_m = (2600.0
                   + 3.0 * smooth_field(ny, nx, rng, 4, 300.0)
                   + rng.normal(scale=120.0, size=(ny, nx)))
    else:
        raise SystemExit(f"unknown scenario {scenario}")
    thick_m = np.clip(thick_m, 0.0, 19000.0)

    # Labels exist only on the shelf/margin, as a real seismic compilation
    # would: an irregular footprint, not a full rectangle.
    cover = smooth_field(ny, nx, rng, 4) > -0.55
    thick_km = np.where(cover, thick_m / 1000.0, np.nan)   # stored in KM

    def w(key, fname, arr, nm):
        write_netcdf3(dest / key / fname,
                      Grid(values=arr, x=x, y=y, name=nm))

    w("lindeque2016_sedthick", "sedthick_total_v2_5km_epsg3031.nc",
      thick_km, "sedthick")
    w("antgg2021_gravity", "AntGG2021_Gravity-anomaly.nc",
      grav, "gravity_anomaly")
    w("antgg2021_gravity", "AntGG2021_Bouguer-anomaly.nc",
      boug, "bouguer_anomaly")
    w("antgg2021_gravity", "AntGG2021_Standard-deviation_GA-from-LSC.nc",
      sigma, "gravity_sigma")
    w("antgg2021_gravity",
      "AntGG2021_Second-radial-derivative-of-disturbing-potential.nc",
      srd, "second_radial_derivative")
    w("admap2_magnetic_opensource", "ADMAP_2B_2017_epsg3031_gdal_SF0.9725.nc",
      mag2b, "magnetic_anomaly")
    w("admap2_magnetic_opensource", "ADMAP_2S_epsg3031_gdal.nc",
      mag, "magnetic_anomaly")
    w("ibcso_v2_bathymetry", "ibcso_v2_bed_epsg3031_5km.nc",
      bathy, "bathymetry")

    print(f"fixtures[{scenario}] -> {dest}")
    print(f"  grid {ny}x{nx} @ {res/1000:.0f} km EPSG:3031 | "
          f"label cells {int(np.isfinite(thick_km).sum())} | "
          f"label km range {np.nanmin(thick_km):.2f}-{np.nanmax(thick_km):.2f} | "
          f"ADMAP-2B gaps {gapmask.mean()*100:.0f}%")


if __name__ == "__main__":
    scen = sys.argv[1] if len(sys.argv) > 1 else "signal"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(
        f"/tmp/fx_{scen}")
    build(out, scen)
