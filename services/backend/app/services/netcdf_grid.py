"""Minimal NetCDF grid reader with a three-way backend fallback.

Why this exists: every dataset in ``geophysics_catalog`` is available as
NetCDF, which lets the whole geophysics line run WITHOUT rasterio, GDAL or
xarray.  That was a deliberate choice -- those three are the usual reason a
polar-science pipeline will not install on a field laptop.

Backends tried in order:
  1. ``netCDF4``  -- reads classic and NetCDF-4/HDF5.
  2. ``h5netcdf`` -- reads NetCDF-4/HDF5 only.
  3. ``scipy.io.netcdf_file`` -- reads NetCDF-3 CLASSIC ONLY.

The third is the important one: scipy ships with almost every scientific
Python install, so a NetCDF-3 file needs no extra dependency at all.  If a
file is NetCDF-4 and only scipy is present, the error says exactly that and
names the one package to install, instead of a TypeError from deep inside a
library.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger(__name__)

_BACKENDS: List[str] = []


def available_backends() -> List[str]:
    global _BACKENDS
    if _BACKENDS:
        return _BACKENDS
    found = []
    for mod in ("netCDF4", "h5netcdf", "scipy"):
        try:
            __import__(mod)
            found.append(mod)
        except Exception:
            pass
    _BACKENDS = found
    return found


def _is_hdf5(path: Path) -> bool:
    with open(path, "rb") as fh:
        return fh.read(8) == b"\x89HDF\r\n\x1a\n"


@dataclass
class Grid:
    """A 2-D geolocated raster on a regular axis-aligned grid."""
    values: np.ndarray            # (ny, nx) float64, NaN where no data
    x: np.ndarray                 # (nx,) projected easting or longitude
    y: np.ndarray                 # (ny,) projected northing or latitude
    name: str
    crs_hint: Optional[str] = None
    attrs: Dict[str, Any] = None
    source_file: Optional[str] = None

    @property
    def shape(self) -> Tuple[int, int]:
        return self.values.shape

    @property
    def dx(self) -> float:
        return float(abs(self.x[1] - self.x[0])) if self.x.size > 1 else 0.0

    @property
    def dy(self) -> float:
        return float(abs(self.y[1] - self.y[0])) if self.y.size > 1 else 0.0

    def extent(self) -> Dict[str, float]:
        return {"xmin": float(np.min(self.x)), "xmax": float(np.max(self.x)),
                "ymin": float(np.min(self.y)), "ymax": float(np.max(self.y))}

    def finite_fraction(self) -> float:
        return float(np.isfinite(self.values).mean())

    def summary(self) -> Dict[str, Any]:
        v = self.values[np.isfinite(self.values)]
        return {
            "name": self.name,
            "source_file": self.source_file,
            "shape": list(self.shape),
            "dx": self.dx, "dy": self.dy,
            "crs_hint": self.crs_hint,
            "extent": self.extent(),
            "finite_fraction": round(self.finite_fraction(), 4),
            "value_min": float(np.min(v)) if v.size else None,
            "value_max": float(np.max(v)) if v.size else None,
            "value_mean": float(np.mean(v)) if v.size else None,
            "value_p50": float(np.percentile(v, 50)) if v.size else None,
        }

    def sample_nearest(self, xq: np.ndarray, yq: np.ndarray) -> np.ndarray:
        """Nearest-cell lookup. Points outside the grid come back NaN.

        Nearest, not bilinear, on purpose: these are compiled/interpolated
        geophysical products already, and bilinear would add a second,
        undocumented smoothing on top of the publisher's own.
        """
        xs, ys = self.x, self.y
        x_inc = xs[-1] >= xs[0]
        y_inc = ys[-1] >= ys[0]
        xa = xs if x_inc else xs[::-1]
        ya = ys if y_inc else ys[::-1]

        ix = np.searchsorted(xa, xq)
        ix = np.clip(ix, 1, len(xa) - 1)
        ix = np.where(np.abs(xq - xa[ix - 1]) <= np.abs(xq - xa[ix]),
                      ix - 1, ix)
        iy = np.searchsorted(ya, yq)
        iy = np.clip(iy, 1, len(ya) - 1)
        iy = np.where(np.abs(yq - ya[iy - 1]) <= np.abs(yq - ya[iy]),
                      iy - 1, iy)

        if not x_inc:
            ix = len(xs) - 1 - ix
        if not y_inc:
            iy = len(ys) - 1 - iy

        out = self.values[iy, ix].astype(float)

        half_x = self.dx / 2.0 if self.dx else np.inf
        half_y = self.dy / 2.0 if self.dy else np.inf
        off = ((xq < np.min(xs) - half_x) | (xq > np.max(xs) + half_x) |
               (yq < np.min(ys) - half_y) | (yq > np.max(ys) + half_y))
        out[off] = np.nan
        return out


_X_NAMES = ("x", "X", "easting", "xc", "lon", "longitude", "Longitude")
_Y_NAMES = ("y", "Y", "northing", "yc", "lat", "latitude", "Latitude")
_SKIP = set(_X_NAMES) | set(_Y_NAMES) | {
    "crs", "spatial_ref", "polar_stereographic", "transverse_mercator",
    "lambert_conformal_conic", "map_projection", "grid_mapping", "time"}


def _pick_var(varnames: List[str], prefer: Optional[str]) -> str:
    if prefer and prefer in varnames:
        return prefer
    cands = [v for v in varnames if v not in _SKIP]
    if not cands:
        raise ValueError(f"no data variable found among {varnames}")
    return cands[0]


def _clean(arr: np.ndarray, fill_values: List[float]) -> np.ndarray:
    a = np.asarray(arr, dtype="float64")
    a = np.squeeze(a)
    if a.ndim != 2:
        raise ValueError(f"expected a 2-D grid, got shape {a.shape}")
    for fv in fill_values:
        if fv is None or not np.isfinite(fv):
            continue
        a[np.isclose(a, float(fv), rtol=0, atol=abs(float(fv)) * 1e-6 + 1e-12)] = np.nan
    # Sentinel values that appear in legacy polar grids even when the file
    # declares no _FillValue.
    for sent in (-9999.0, -99999.0, -1e30, 9.96921e36, 1.0e30):
        a[np.isclose(a, sent, rtol=1e-6, atol=0)] = np.nan
    a[np.abs(a) > 1e29] = np.nan
    return a


def _read_values(var, fills, x_var, y_var):
    values = _clean(var[:], fills)
    xy = (x_var.dimensions[0], y_var.dimensions[0])
    horizontal = tuple(dim for dim in var.dimensions if dim in xy)
    return values.T if horizontal == xy else values


def read_grid(path: str | Path, variable: Optional[str] = None,
              name: Optional[str] = None) -> Grid:
    """Read a 2-D geolocated grid. Dispatches on the file extension.

    GeoTIFF is routed to geotiff_grid, because ADMAP-2 was obtained in that
    format even though PANGAEA publishes NetCDF too. Both come back as the
    same Grid type, so nothing downstream has to care which it got.
    """
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"{p} does not exist. Run "
                                f"scripts/download_geophysics.py first.")
    if p.suffix.lower() in (".tif", ".tiff"):
        from .geotiff_grid import read_geotiff
        return read_geotiff(p, name=name)
    backends = available_backends()
    if not backends:
        raise RuntimeError(
            "no NetCDF backend available. Install one of: "
            "`pip install netCDF4` (recommended, reads every variant), "
            "or `pip install scipy` (NetCDF-3 only).")

    errors: List[str] = []

    if "netCDF4" in backends:
        try:
            import netCDF4  # type: ignore
            with netCDF4.Dataset(str(p)) as ds:
                vnames = list(ds.variables.keys())
                vn = _pick_var(vnames, variable)
                var = ds.variables[vn]
                fills = []
                for a in ("_FillValue", "missing_value"):
                    if hasattr(var, a):
                        fills.append(float(getattr(var, a)))
                try:
                    var.set_auto_mask(False)
                except Exception:
                    pass
                xv = next((k for k in _X_NAMES if k in ds.variables), None)
                yv = next((k for k in _Y_NAMES if k in ds.variables), None)
                if xv is None or yv is None:
                    raise ValueError(
                        f"could not find coordinate variables in {vnames}")
                vals = _read_values(var, fills, ds.variables[xv], ds.variables[yv])
                x = np.asarray(ds.variables[xv][:], dtype="float64").ravel()
                y = np.asarray(ds.variables[yv][:], dtype="float64").ravel()
                attrs = {k: str(getattr(ds, k)) for k in ds.ncattrs()}
                crs = attrs.get("proj4") or attrs.get("spatial_ref") or None
                if crs is None and "crs" in ds.variables:
                    cv = ds.variables["crs"]
                    for a in cv.ncattrs():
                        if "epsg" in a.lower() or "proj" in a.lower():
                            crs = str(getattr(cv, a))
                            break
                return Grid(values=vals, x=x, y=y,
                            name=name or vn, crs_hint=crs, attrs=attrs,
                            source_file=str(p))
        except Exception as exc:
            errors.append(f"netCDF4: {exc}")

    if "h5netcdf" in backends and _is_hdf5(p):
        try:
            import h5netcdf  # type: ignore
            with h5netcdf.File(str(p), "r") as ds:
                vnames = list(ds.variables.keys())
                vn = _pick_var(vnames, variable)
                var = ds.variables[vn]
                fills = [float(var.attrs[a]) for a in
                         ("_FillValue", "missing_value") if a in var.attrs]
                xv = next((k for k in _X_NAMES if k in ds.variables), None)
                yv = next((k for k in _Y_NAMES if k in ds.variables), None)
                if xv is None or yv is None:
                    raise ValueError("no coordinate variables")
                vals = _read_values(var, fills, ds.variables[xv], ds.variables[yv])
                x = np.asarray(ds.variables[xv][:], dtype="float64").ravel()
                y = np.asarray(ds.variables[yv][:], dtype="float64").ravel()
                return Grid(values=vals, x=x, y=y, name=name or vn,
                            crs_hint=None, attrs={}, source_file=str(p))
        except Exception as exc:
            errors.append(f"h5netcdf: {exc}")

    if "scipy" in backends:
        if _is_hdf5(p):
            errors.append(
                "scipy: file is NetCDF-4/HDF5 and scipy reads NetCDF-3 "
                "classic only -> install netCDF4 (`pip install netCDF4`)")
        else:
            try:
                from scipy.io import netcdf_file  # type: ignore
                with netcdf_file(str(p), "r", mmap=False) as ds:
                    vnames = list(ds.variables.keys())
                    vn = _pick_var(vnames, variable)
                    var = ds.variables[vn]
                    fills = []
                    for a in (b"_FillValue", b"missing_value",
                              "_FillValue", "missing_value"):
                        try:
                            fills.append(float(getattr(var, a if isinstance(a, str)
                                                       else a.decode())))
                        except Exception:
                            pass
                    xv = next((k for k in _X_NAMES if k in ds.variables), None)
                    yv = next((k for k in _Y_NAMES if k in ds.variables), None)
                    if xv is None or yv is None:
                        raise ValueError("no coordinate variables")
                    vals = _read_values(var, fills, ds.variables[xv], ds.variables[yv])
                    x = np.asarray(ds.variables[xv][:], dtype="float64").ravel()
                    y = np.asarray(ds.variables[yv][:], dtype="float64").ravel()
                    return Grid(values=vals, x=x, y=y, name=name or vn,
                                crs_hint=None, attrs={}, source_file=str(p))
            except Exception as exc:
                errors.append(f"scipy: {exc}")

    raise RuntimeError(f"could not read {p}. Attempts:\n  " +
                       "\n  ".join(errors))


def block_stats_at(grid: "Grid", xq: np.ndarray, yq: np.ndarray,
                   cell: float) -> Dict[str, np.ndarray]:
    """Aggregate a FINE grid into cells of size `cell` centred on (xq, yq).

    Nearest-cell sampling throws away everything a fine grid knows. ADMAP-2B
    is 1500 m against a 5000 m label grid, so each label cell covers roughly
    11 magnetic measurements; picking one and discarding ten loses the
    short-wavelength structure, which for a potential field is signal, not
    noise. The within-cell standard deviation is a magnetic-gradient proxy
    and is returned as its own predictor.

    Returns mean, std, count and valid_fraction, all NaN where a cell has
    no fine data under it. O(n) via bincount, so the full 4534x4533 ADMAP-2B
    aggregates in one pass with no distance matrix.
    """
    vals = grid.values
    ny, nx = vals.shape
    gx = np.repeat(grid.x[None, :], ny, axis=0).ravel()
    gy = np.repeat(grid.y[:, None], nx, axis=1).ravel()
    gv = vals.ravel()

    ok = np.isfinite(gv)
    gx, gy, gv = gx[ok], gy[ok], gv[ok]
    if gv.size == 0:
        nan = np.full(xq.shape, np.nan)
        return {"mean": nan, "std": nan.copy(),
                "count": np.zeros(xq.shape), "valid_fraction": nan.copy()}

    # Integer block key, anchored on the query grid's own origin so blocks
    # line up with the label cells rather than with an arbitrary offset.
    x0 = float(np.min(xq)) - cell / 2.0
    y0 = float(np.min(yq)) - cell / 2.0
    qbx = np.rint((xq - x0 - cell / 2.0) / cell).astype(np.int64)
    qby = np.rint((yq - y0 - cell / 2.0) / cell).astype(np.int64)
    gbx = np.floor((gx - x0) / cell).astype(np.int64)
    gby = np.floor((gy - y0) / cell).astype(np.int64)

    span_x = int(max(qbx.max(), gbx.max())) - int(min(qbx.min(),
                                                      gbx.min())) + 1
    offx = int(min(qbx.min(), gbx.min()))
    offy = int(min(qby.min(), gby.min()))
    qkey = (qby - offy) * span_x + (qbx - offx)
    gkey = (gby - offy) * span_x + (gbx - offx)

    nbins = int(max(qkey.max(), gkey.max())) + 1
    cnt = np.bincount(gkey, minlength=nbins).astype(float)
    ssum = np.bincount(gkey, weights=gv, minlength=nbins)
    sqsum = np.bincount(gkey, weights=gv * gv, minlength=nbins)

    c = cnt[qkey]
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = np.where(c > 0, ssum[qkey] / np.maximum(c, 1), np.nan)
        var = np.where(c > 1,
                       sqsum[qkey] / np.maximum(c, 1) - mean ** 2, np.nan)
    var = np.where(np.isfinite(var), np.maximum(var, 0.0), np.nan)
    expected = max(1.0, (cell / max(grid.dx, 1e-9))
                   * (cell / max(grid.dy, 1e-9)))
    return {"mean": mean, "std": np.sqrt(var), "count": c,
            "valid_fraction": np.minimum(c / expected, 1.0)}


def write_netcdf3(path: str | Path, grid: Grid) -> None:
    """Write a NetCDF-3 classic grid (used to build test fixtures)."""
    from scipy.io import netcdf_file  # type: ignore
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with netcdf_file(str(p), "w") as ds:
        ds.createDimension("y", grid.values.shape[0])
        ds.createDimension("x", grid.values.shape[1])
        vy = ds.createVariable("y", "d", ("y",)); vy[:] = grid.y
        vx = ds.createVariable("x", "d", ("x",)); vx[:] = grid.x
        vv = ds.createVariable(grid.name, "d", ("y", "x"))
        out = np.array(grid.values, dtype="float64", copy=True)
        out[~np.isfinite(out)] = -9999.0
        vv[:, :] = out
        vv._FillValue = -9999.0
