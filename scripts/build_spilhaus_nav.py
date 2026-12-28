"""Malla inversa del Spilhaus completo (ESRI:54099) para el Ojo Polar.

269 x 269 nodos sobre el cuadrado de ±16.690 km: vector unitario (coseno de latitud y longitud
geodésicas) por 32767, int16. Los nodos fuera del mundo (las esquinas) quedan en 0,0,0. La malla
anterior llegaba a ±15.000 km y dejaba fuera Colombia y parte de Suramérica.
"""
from pathlib import Path

import numpy as np
from pyproj import Transformer

HALF, NODES = 16_690_000, 269


def build() -> np.ndarray:
    axis = np.linspace(-HALF, HALF, NODES)
    x, y = np.meshgrid(axis, axis)
    lon, lat = Transformer.from_crs("ESRI:54099", 4326, always_xy=True).transform(x, y)
    ok = np.isfinite(lon) & np.isfinite(lat)
    a, b = np.radians(np.where(ok, lon, 0)), np.radians(np.where(ok, lat, 0))
    v = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1) * ok[..., None]
    print("nodos fuera del mundo:", int((~ok).sum()))
    return np.rint(v * 32767).astype("<i2")


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "apps/web/public/data/science/spilhaus_full_nav.bin"
    target.write_bytes(build().tobytes())
    print(target, target.stat().st_size)
