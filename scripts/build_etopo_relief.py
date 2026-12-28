"""Relieve mundial para el Spilhaus del Ojo Polar: ETOPO 2022 a 10 minutos de arco, en metros.

Entrada: etopo2022_60s_x10.nc (NOAA NCEI vía ERDDAP, un punto de cada 10 de la malla de 60"; muestreo,
no promedio). Salida: PNG RGB sin pérdida; metros = 256·R + G - 12000. Dominio público (NOAA).
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.io import netcdf_file


def build(source: Path, target: Path) -> None:
    with netcdf_file(source, mmap=False) as nc:
        z = nc.variables["z"].data.astype(float)
        lat, lon = nc.variables["latitude"].data, nc.variables["longitude"].data
    assert z.shape == (1080, 2160) and lat[0] < lat[-1] and lon[0] < 0.1
    assert np.isfinite(z).all() and -11500 < z.min() < z.max() < 9000
    v = np.rint(np.roll(z, 1080, axis=1)[::-1] + 12000).astype(np.uint16)  # norte arriba, desde 180° O
    rgb = np.dstack([v >> 8, v & 255, np.zeros_like(v)]).astype(np.uint8)
    Image.fromarray(rgb).save(target, optimize=True)
    back = np.asarray(Image.open(target)).astype(int)
    assert np.array_equal(back[:, :, 0] * 256 + back[:, :, 1], v)
    print(target, target.stat().st_size, "bytes")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path)
    p.add_argument("--target", type=Path, default=Path("apps/web/public/data/science/etopo2022_10min.png"))
    a = p.parse_args()
    build(a.source, a.target)
