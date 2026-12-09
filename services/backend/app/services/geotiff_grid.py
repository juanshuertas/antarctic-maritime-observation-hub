"""Minimal GeoTIFF reader for the OLEA geophysics line. No GDAL, no rasterio.

Needed because ADMAP-2 was obtained as GeoTIFF rather than NetCDF
(PANGAEA 965433 publishes both). Adding GDAL for two files would pull a
compiled stack into a pipeline that is otherwise pure numpy, and GDAL is
the single most common reason a polar pipeline will not install on a field
laptop.

Scope is deliberately narrow and the reader REFUSES anything outside it
rather than returning plausible-looking wrong numbers:
  * classic TIFF and BigTIFF, little- or big-endian
  * single band, strip or tile layout
  * compression: none, Deflate/zlib, PackBits
  * sample formats: float32/64, (u)int8/16/32
  * georeferencing from ModelPixelScaleTag + ModelTiepointTag

LZW and JPEG are reported as unsupported with the exact remedy, because a
half-decoded raster is worse than a clear refusal.

Verified against the real ADMAP-2S grid: 1334x1334, 5 km pixels,
EPSG:3031 origin (-3335745.33, 3335746.29), values -2135.67..2224.52 nT,
which match the GDAL_METADATA block the file carries about itself.
"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .netcdf_grid import Grid

_TYPE_SIZE = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4,
              10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8}
_TYPE_FMT = {1: 'B', 3: 'H', 4: 'I', 6: 'b', 8: 'h', 9: 'i',
             11: 'f', 12: 'd', 16: 'Q', 17: 'q', 18: 'Q'}

COMPRESSION_NAMES = {1: "none", 5: "LZW", 6: "JPEG (old-style)", 7: "JPEG",
                     8: "Deflate/zlib", 32773: "PackBits", 34925: "LZMA",
                     50000: "ZSTD", 50001: "WEBP"}
SUPPORTED_COMPRESSION = {1, 8, 32773}


class GeoTiffError(RuntimeError):
    pass


def _sample_dtype(bits: int, fmt: int, bo: str) -> np.dtype:
    if fmt == 3:
        if bits == 32:
            return np.dtype(bo + "f4")
        if bits == 64:
            return np.dtype(bo + "f8")
        raise GeoTiffError(f"float with {bits} bits is not supported")
    if fmt == 2:
        return np.dtype(bo + {8: "i1", 16: "i2", 32: "i4"}[bits])
    return np.dtype(bo + {8: "u1", 16: "u2", 32: "u4"}[bits])


def _unpackbits(data: bytes, expected: int) -> bytes:
    out = bytearray()
    i = 0
    while i < len(data) and len(out) < expected:
        n = data[i]
        i += 1
        if n < 128:
            out += data[i:i + n + 1]
            i += n + 1
        elif n > 128:
            if i >= len(data):
                break
            out += bytes([data[i]]) * (257 - n)
            i += 1
    return bytes(out)


def _read_ifd(f, bo: str, big: bool, offset: int) -> Dict[int, Any]:
    f.seek(offset)
    n = struct.unpack(bo + ('Q' if big else 'H'), f.read(8 if big else 2))[0]
    entry = 20 if big else 12
    tags: Dict[int, Any] = {}
    for _ in range(n):
        raw = f.read(entry)
        if big:
            tag, typ, cnt = struct.unpack(bo + 'HHQ', raw[:12])
            valoff = raw[12:20]
        else:
            tag, typ, cnt = struct.unpack(bo + 'HHI', raw[:8])
            valoff = raw[8:12]
        size = _TYPE_SIZE.get(typ, 1) * cnt
        if size <= len(valoff):
            data = valoff[:size]
        else:
            ptr = struct.unpack(bo + ('Q' if big else 'I'), valoff)[0]
            cur = f.tell()
            f.seek(ptr)
            data = f.read(size)
            f.seek(cur)
        if typ == 2:
            tags[tag] = data.rstrip(b"\x00").decode("latin-1", "replace")
        elif typ in (5, 10):
            raw_n = struct.unpack(bo + ('I' if typ == 5 else 'i') * (cnt * 2),
                                  data)
            tags[tag] = [raw_n[i * 2] / raw_n[i * 2 + 1]
                         if raw_n[i * 2 + 1] else 0.0 for i in range(cnt)]
        else:
            fmt = _TYPE_FMT.get(typ)
            tags[tag] = (list(struct.unpack(bo + fmt * cnt, data))
                         if fmt else data)
    return tags


def read_geotiff(path: str | Path, name: Optional[str] = None) -> Grid:
    """Read a single-band GeoTIFF into the same Grid type as NetCDF."""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(str(p))
    with open(p, "rb") as f:
        head = f.read(8)
        if head[:2] == b"II":
            bo = "<"
        elif head[:2] == b"MM":
            bo = ">"
        else:
            raise GeoTiffError(f"{p.name} is not a TIFF "
                               f"(starts {head[:4]!r})")
        magic = struct.unpack(bo + "H", head[2:4])[0]
        big = magic == 43
        if magic not in (42, 43):
            raise GeoTiffError(f"bad TIFF magic {magic}")
        if big:
            f.seek(8)
            ifd0 = struct.unpack(bo + "Q", f.read(8))[0]
        else:
            ifd0 = struct.unpack(bo + "I", head[4:8])[0]
        t = _read_ifd(f, bo, big, ifd0)

        width = int(t[256][0])
        height = int(t[257][0])
        bits = int(t.get(258, [8])[0])
        comp = int(t.get(259, [1])[0])
        spp = int(t.get(277, [1])[0])
        sfmt = int(t.get(339, [1])[0])
        predictor = int(t.get(317, [1])[0])

        if comp not in SUPPORTED_COMPRESSION:
            raise GeoTiffError(
                f"{p.name} uses compression {comp} "
                f"({COMPRESSION_NAMES.get(comp, 'unknown')}), which this "
                f"reader does not decode. Convert it once with "
                f"`gdal_translate -co COMPRESS=DEFLATE in.tif out.tif`, or "
                f"download the NetCDF edition of the same grid instead of "
                f"guessing at the pixels.")
        if spp != 1:
            raise GeoTiffError(f"{p.name} has {spp} samples per pixel; this "
                               f"reader handles single-band rasters only")
        if predictor not in (1, 2):
            raise GeoTiffError(f"unsupported predictor {predictor}")

        dt = _sample_dtype(bits, sfmt, bo)
        arr = np.zeros((height, width), dtype=dt)

        if 324 in t:        # tiled
            tw, th = int(t[322][0]), int(t[323][0])
            offs, counts = t[324], t[325]
            across = (width + tw - 1) // tw
            for i, (off, cnt) in enumerate(zip(offs, counts)):
                f.seek(int(off))
                buf = f.read(int(cnt))
                if comp == 8:
                    buf = zlib.decompress(buf)
                elif comp == 32773:
                    buf = _unpackbits(buf, tw * th * dt.itemsize)
                tile = np.frombuffer(buf, dtype=dt,
                                     count=tw * th).reshape(th, tw)
                if predictor == 2:
                    tile = np.cumsum(tile, axis=1, dtype=dt)
                r, c = (i // across) * th, (i % across) * tw
                hh = min(th, height - r)
                ww = min(tw, width - c)
                arr[r:r + hh, c:c + ww] = tile[:hh, :ww]
        else:               # stripped
            rps = int(t.get(278, [height])[0])
            offs = t[273]
            counts = t[279]
            row = 0
            for off, cnt in zip(offs, counts):
                f.seek(int(off))
                buf = f.read(int(cnt))
                if comp == 8:
                    buf = zlib.decompress(buf)
                elif comp == 32773:
                    buf = _unpackbits(buf, rps * width * dt.itemsize)
                rows = min(rps, height - row)
                strip = np.frombuffer(buf, dtype=dt,
                                      count=rows * width).reshape(rows, width)
                if predictor == 2:
                    strip = np.cumsum(strip, axis=1, dtype=dt)
                arr[row:row + rows] = strip
                row += rows
                if row >= height:
                    break

        vals = arr.astype("float64")

        nodata = t.get(42113)
        if isinstance(nodata, str):
            s = nodata.strip().lower()
            if s in ("nan", "-nan"):
                pass                       # already NaN in a float raster
            else:
                try:
                    vals[vals == float(s)] = np.nan
                except ValueError:
                    pass
        vals[np.abs(vals) > 1e29] = np.nan

        # Georeferencing. Without BOTH tags the pixel grid has no position
        # and the only honest move is to refuse.
        scale = t.get(33550)
        tie = t.get(33922)
        if not scale or not tie or len(tie) < 6:
            raise GeoTiffError(
                f"{p.name} has no ModelPixelScale/ModelTiepoint, so its "
                f"pixels cannot be georeferenced. Refusing to invent a "
                f"grid origin.")
        px, py = float(scale[0]), float(scale[1])
        i0, j0 = float(tie[0]), float(tie[1])
        x0, y0 = float(tie[3]), float(tie[4])
        # Pixel CENTRES; the tiepoint refers to the upper-left pixel CORNER.
        x = x0 + (np.arange(width) - i0 + 0.5) * px
        y = y0 - (np.arange(height) - j0 + 0.5) * py

        crs_hint = None
        gd = t.get(34736)
        gk = t.get(34735)
        if gd and len(gd) >= 1:
            crs_hint = (f"polar stereographic, lat_ts={gd[0]}, "
                        f"a={gd[-1] if len(gd) > 1 else '?'}")
        if gk:
            crs_hint = (crs_hint or "") + f" | GeoKeyDirectory present"

        return Grid(values=vals, x=x, y=y, name=name or p.stem,
                    crs_hint=crs_hint,
                    attrs={"compression": COMPRESSION_NAMES.get(comp, comp),
                           "bits": bits, "sample_format": sfmt,
                           "gdal_metadata": t.get(42112),
                           "geo_double_params": t.get(34736)},
                    source_file=str(p))
