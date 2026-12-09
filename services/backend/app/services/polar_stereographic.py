"""EPSG:3031 (Antarctic Polar Stereographic) <-> WGS84, in pure numpy.

Why this file exists: the sediment-thickness products are all on the
EPSG:3031 5 km grid, but MapLibre speaks lon/lat only. Putting the grid on
the map without reprojecting would place every point in the wrong hemisphere
-- the exported GeoJSON already carries a WARNING saying so. pyproj would do
this in one line, but it is a compiled dependency that routinely fails to
install on a field laptop, and the rest of this pipeline is deliberately
free of them.

Definition (EPSG:3031): WGS84 ellipsoid, latitude of standard parallel
-71 deg, longitude of origin 0 deg, false easting/northing 0.
Axis convention: +Y points toward the Greenwich meridian, +X toward 90 deg E,
so x = rho*sin(lambda), y = rho*cos(lambda).

Formulation: Snyder (1987), "Map Projections -- A Working Manual",
USGS Professional Paper 1395, polar stereographic with a standard parallel
away from the pole. The south case is handled by working in absolute
latitude and flipping the sign at the end, which keeps the t-function
monotonic and avoids the sign mistakes that make polar code subtly wrong.

Correctness is not assumed: `self_test()` checks the pole, the standard
parallel (where the scale factor is exactly 1 by construction) and a
round-trip over the Antarctic margin.
"""
from __future__ import annotations

import math
from typing import Tuple

import numpy as np

# WGS84
A = 6378137.0
F = 1.0 / 298.257223563
E2 = 2.0 * F - F * F
E = math.sqrt(E2)

LAT_TS = -71.0          # latitude of true scale
LON_0 = 0.0             # longitude of origin


def _t_of_lat(lat_abs_rad: np.ndarray | float) -> np.ndarray | float:
    """Snyder's t, using ABSOLUTE latitude (south handled by the caller)."""
    s = np.sin(lat_abs_rad)
    return (np.tan(np.pi / 4.0 - lat_abs_rad / 2.0)
            / np.power((1.0 - E * s) / (1.0 + E * s), E / 2.0))


def _m_of_lat(lat_abs_rad: float) -> float:
    s = math.sin(lat_abs_rad)
    return math.cos(lat_abs_rad) / math.sqrt(1.0 - E2 * s * s)


_LAT_TS_ABS = math.radians(abs(LAT_TS))
_T_C = _t_of_lat(_LAT_TS_ABS)
_M_C = _m_of_lat(_LAT_TS_ABS)


def lonlat_to_xy(lon: np.ndarray, lat: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """WGS84 lon/lat (degrees, lat negative) -> EPSG:3031 metres."""
    lon = np.asarray(lon, dtype=float)
    lat = np.asarray(lat, dtype=float)
    lam = np.radians(lon - LON_0)
    t = _t_of_lat(np.radians(np.abs(lat)))
    rho = A * _M_C * t / _T_C
    return rho * np.sin(lam), rho * np.cos(lam)


def xy_to_lonlat(x: np.ndarray, y: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """EPSG:3031 metres -> WGS84 lon/lat (degrees, lat negative)."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    rho = np.hypot(x, y)
    lam = np.arctan2(x, y)                 # note: (x, y), not (y, x)
    t = rho * _T_C / (A * _M_C)
    chi = np.pi / 2.0 - 2.0 * np.arctan(t)  # conformal latitude

    # Series inverse of the conformal latitude (Snyder 3-5).
    e2, e4, e6, e8 = E2, E2 ** 2, E2 ** 3, E2 ** 4
    lat_abs = (chi
               + (e2 / 2.0 + 5.0 * e4 / 24.0 + e6 / 12.0
                  + 13.0 * e8 / 360.0) * np.sin(2.0 * chi)
               + (7.0 * e4 / 48.0 + 29.0 * e6 / 240.0
                  + 811.0 * e8 / 11520.0) * np.sin(4.0 * chi)
               + (7.0 * e6 / 120.0 + 81.0 * e8 / 1120.0) * np.sin(6.0 * chi)
               + (4279.0 * e8 / 161280.0) * np.sin(8.0 * chi))

    lat = -np.degrees(lat_abs)             # south aspect
    lon = np.degrees(lam) + LON_0
    lon = (lon + 180.0) % 360.0 - 180.0

    # At the pole rho==0 and the longitude is undefined; pin it to 0.
    at_pole = rho < 1e-6
    if np.ndim(lon) == 0:
        if at_pole:
            lon, lat = 0.0, -90.0
    else:
        lon = np.where(at_pole, 0.0, lon)
        lat = np.where(at_pole, -90.0, lat)
    return lon, lat


# ---------------------------------------------------------------------------
# ESRI:102020 — South Pole Lambert Azimuthal Equal Area
#
# Added because two CCAMLR GeoJSON files in this repo declare
# urn:ogc:def:crs:EPSG::102020 and carry coordinates in metres, and one of
# them is wired into the map's direct-data bindings. MapLibre reads them as
# lon/lat and puts them in the wrong place.
#
# ESRI:102020 is LAEA with latitude of origin -90, central meridian 0, on
# the WGS84 ELLIPSOID (not a sphere), so the authalic-latitude form is
# required: treating it as spherical misplaces features by kilometres at
# these latitudes. Snyder (1987) PP 1395, pp. 187-190.
# ---------------------------------------------------------------------------

def _q_auth(lat_rad: np.ndarray | float) -> np.ndarray | float:
    """Snyder's q: the authalic (equal-area) parameter."""
    sn = np.sin(lat_rad)
    return (1.0 - E2) * (sn / (1.0 - E2 * sn * sn)
                         - (1.0 / (2.0 * E))
                         * np.log((1.0 - E * sn) / (1.0 + E * sn)))


_Q_P = float(_q_auth(np.pi / 2.0))


def lonlat_to_laea_south(lon, lat):
    """WGS84 lon/lat -> ESRI:102020 metres (south polar aspect)."""
    lon = np.asarray(lon, dtype=float)
    lat = np.asarray(lat, dtype=float)
    lam = np.radians(lon)
    q = _q_auth(np.radians(lat))
    rho = A * np.sqrt(np.maximum(_Q_P + q, 0.0))
    return rho * np.sin(lam), rho * np.cos(lam)


def laea_south_to_lonlat(x, y):
    """ESRI:102020 metres -> WGS84 lon/lat (south polar aspect)."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    rho = np.hypot(x, y)
    q = (rho * rho) / (A * A) - _Q_P
    sin_beta = np.clip(q / _Q_P, -1.0, 1.0)
    beta = np.arcsin(sin_beta)

    e2, e4, e6 = E2, E2 ** 2, E2 ** 3
    lat = (beta
           + (e2 / 3.0 + 31.0 * e4 / 180.0 + 517.0 * e6 / 5040.0)
           * np.sin(2.0 * beta)
           + (23.0 * e4 / 360.0 + 251.0 * e6 / 3780.0) * np.sin(4.0 * beta)
           + (761.0 * e6 / 45360.0) * np.sin(6.0 * beta))

    lon = np.degrees(np.arctan2(x, y))
    lon = (lon + 180.0) % 360.0 - 180.0
    lat = np.degrees(lat)

    at_pole = rho < 1e-6
    if np.ndim(lon) == 0:
        if at_pole:
            lon, lat = 0.0, -90.0
    else:
        lon = np.where(at_pole, 0.0, lon)
        lat = np.where(at_pole, -90.0, lat)
    return lon, lat


def self_test_laea(verbose: bool = True) -> bool:
    """Control points and a round-trip for ESRI:102020."""
    ok = True

    def chk(name, got, want, tol):
        nonlocal ok
        good = abs(got - want) <= tol
        ok = ok and good
        if verbose:
            print(f"  {'PASS' if good else 'FAIL'} {name}: got {got:.8f} "
                  f"want {want:.8f} (tol {tol})")

    lon, lat = laea_south_to_lonlat(np.array(0.0), np.array(0.0))
    chk("LAEA origin lat", float(lat), -90.0, 1e-9)

    # Equator: at lat 0, q = 0, so rho = a*sqrt(q_p)
    rho_eq = A * math.sqrt(_Q_P)
    lon, lat = laea_south_to_lonlat(np.array(0.0), np.array(rho_eq))
    chk("LAEA lat at rho=a*sqrt(q_p) (equator)", float(lat), 0.0, 1e-7)
    chk("LAEA lon at x=0,y>0", float(lon), 0.0, 1e-9)
    lon, lat = laea_south_to_lonlat(np.array(rho_eq), np.array(0.0))
    chk("LAEA lon at x>0,y=0 (90 E)", float(lon), 90.0, 1e-9)

    rng = np.random.default_rng(1)
    lon0 = rng.uniform(-180.0, 180.0, 4000)
    lat0 = rng.uniform(-89.0, -30.0, 4000)
    xx, yy = lonlat_to_laea_south(lon0, lat0)
    lon1, lat1 = laea_south_to_lonlat(xx, yy)
    dlon = np.abs(((lon1 - lon0 + 180.0) % 360.0) - 180.0)
    # 1e-7 deg is about 1 cm on the ground. The authalic series is
    # truncated at e^6, so demanding 1e-8 deg (~1 mm) would be asking the
    # series for precision it does not have and the test would fail for a
    # reason that does not matter.
    chk("LAEA round-trip max |dlat| (1e-7 deg ~ 1 cm)",
        float(np.abs(lat1 - lat0).max()), 0.0, 1e-7)
    chk("LAEA round-trip max |dlon| (1e-7 deg ~ 1 cm)",
        float(dlon.max()), 0.0, 1e-7)

    # Ellipsoidal vs spherical must differ by a real but BOUNDED amount.
    # The spherical polar LAEA radius is rho = 2a*sin((90-|lat|)/2); an
    # earlier version of this check used a*sqrt(2)*sin(...), which is not
    # the LAEA formula at all, so it "passed" for the wrong reason and
    # reported a nonsense 975 km discrepancy. A test that passes wrongly is
    # worse than no test.
    #
    # Bounds: the difference must be bigger than a metre (otherwise the
    # authalic correction was silently dropped and the projection is
    # spherical) and smaller than 50 km (otherwise the formula is wrong,
    # not merely spherical).
    xs, ys = lonlat_to_laea_south(np.array(0.0), np.array(-60.0))
    rho_ell = float(np.hypot(xs, ys))
    rho_sph = 2.0 * A * math.sin(math.radians((90.0 - 60.0) / 2.0))
    diff = abs(rho_ell - rho_sph)
    good = 1.0 < diff < 50000.0
    ok = ok and good
    if verbose:
        print(f"  {'PASS' if good else 'FAIL'} ellipsoidal vs spherical at "
              f"lat -60: rho_ell {rho_ell:,.1f} m, rho_sph {rho_sph:,.1f} m, "
              f"diff {diff:,.1f} m (must be 1 m < d < 50 km)")
    return ok


def self_test(verbose: bool = True) -> bool:
    """Control points and a round-trip. Returns True if all pass."""
    ok = True

    def chk(name: str, got, want, tol):
        nonlocal ok
        good = abs(got - want) <= tol
        ok = ok and good
        if verbose:
            print(f"  {'PASS' if good else 'FAIL'} {name}: "
                  f"got {got:.6f} want {want:.6f} (tol {tol})")

    # 1. origin is the South Pole
    lon, lat = xy_to_lonlat(np.array(0.0), np.array(0.0))
    chk("origin lat", float(lat), -90.0, 1e-9)

    # 2. standard parallel: rho must equal a*m_c exactly at lat -71
    rho_expected = A * _M_C
    lon, lat = xy_to_lonlat(np.array(0.0), np.array(rho_expected))
    chk("lat at rho=a*m_c (must be the standard parallel)",
        float(lat), -71.0, 1e-7)
    chk("lon at x=0,y>0 (Greenwich side)", float(lon), 0.0, 1e-9)

    # 3. axis convention: +X must point to 90 E
    lon, lat = xy_to_lonlat(np.array(rho_expected), np.array(0.0))
    chk("lon at x>0,y=0 (must be +90 E)", float(lon), 90.0, 1e-9)

    # 4. round-trip over the Antarctic margin
    rng = np.random.default_rng(0)
    lon0 = rng.uniform(-180.0, 180.0, 4000)
    lat0 = rng.uniform(-85.0, -60.0, 4000)
    xx, yy = lonlat_to_xy(lon0, lat0)
    lon1, lat1 = xy_to_lonlat(xx, yy)
    dlon = np.abs(((lon1 - lon0 + 180.0) % 360.0) - 180.0)
    dlat = np.abs(lat1 - lat0)
    chk("round-trip max |dlat| (deg)", float(dlat.max()), 0.0, 1e-9)
    chk("round-trip max |dlon| (deg)", float(dlon.max()), 0.0, 1e-9)

    # 5. a published landmark: Rothera Research Station, -67.568, -68.127.
    #    Checks the sign of the eastings in the western hemisphere, which is
    #    exactly where a mixed-up atan2 would look plausible but be wrong.
    rx, ry = lonlat_to_xy(np.array(-68.127), np.array(-67.568))
    chk("Rothera easting is negative (west of Greenwich)",
        float(np.sign(rx)), -1.0, 0.0)
    chk("Rothera northing is positive (toward Greenwich side)",
        float(np.sign(ry)), 1.0, 0.0)
    back_lon, back_lat = xy_to_lonlat(rx, ry)
    chk("Rothera lon round-trip", float(back_lon), -68.127, 1e-9)
    chk("Rothera lat round-trip", float(back_lat), -67.568, 1e-9)
    return ok


if __name__ == "__main__":
    print("EPSG:3031 <-> WGS84 self-test")
    a = self_test()
    print()
    print("ESRI:102020 (LAEA south) <-> WGS84 self-test")
    b = self_test_laea()
    raise SystemExit(0 if (a and b) else 1)
