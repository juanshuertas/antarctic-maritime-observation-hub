"""El océano como fluido: corriente medida por altimetría y temperatura del mar, del mismo día.

- Corriente geostrófica superficial (ugos, vgos), 0,25°: NOAA CoastWatch «noaacwBLENDEDsshDaily»,
  calculada con la altura del mar que miden los altímetros. No incluye marea, oleaje ni el empuje
  directo del viento, y no existe bajo el hielo marino: ahí queda sin dato.
- Temperatura superficial, 0,25°: NOAA OISST v2.1 preliminar (satélite, boyas y barcos).

Se muestrean por vecino bilineal en una rejilla EPSG:3031 de 25 km al sur de 48° S, sin rellenar
huecos. u y v siguen siendo este y norte. Salida: gzip de int16 LE, planos u, v (mm/s), t (0,01 °C).

    python scripts/build_polar_fluid.py [carpeta_de_salida]
"""
import gzip
import hashlib
import io
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.io import netcdf_file

ROOT = Path(__file__).resolve().parents[1]
HALF, STEP, EDGE, NODATA = 4_800_000, 25_000, -48.0, -32768
SSH = "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsshDaily"
MIRROR = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/nesdisSSH1day"  # la misma serie, con semanas de retraso
SST = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg_LonPM180"


def fetch(url: str) -> bytes:
    url = url.replace("[", "%5B").replace("]", "%5D")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "OLEA observatory"}), timeout=180) as r:
        return r.read()


def grid(raw: bytes, names: list[str]):
    with netcdf_file(io.BytesIO(raw), mmap=False) as f:
        lat, lon, time = (np.array(f.variables[k][:], float) for k in ("latitude", "longitude", "time"))
        out = []
        for name in names:
            v = f.variables[name]
            a = np.array(v[:], float).reshape(len(lat), len(lon))
            fill = getattr(v, "_FillValue", None)
            if fill is not None:
                a[a == float(np.ravel(fill)[0])] = np.nan
            a[np.abs(a) > 1e4] = np.nan
            out.append(a)
    if lat[0] > lat[-1]:
        lat, out = lat[::-1], [a[::-1] for a in out]
    return lat, lon, float(time[0]), out


def sample(lat, lon, a, qlat, qlon):
    """Bilineal que da la vuelta en longitud y exige los cuatro nodos."""
    gy, gx = (qlat - lat[0]) / (lat[1] - lat[0]), (qlon - lon[0]) / (lon[1] - lon[0])
    j, i = np.floor(gy).astype(int), np.floor(gx).astype(int)
    fy, fx, n = gy - j, gx - i, len(lon)
    ok = (j >= 0) & (j < len(lat) - 1)
    j = np.clip(j, 0, len(lat) - 2)
    v = a[j, i % n] * (1 - fx) * (1 - fy) + a[j, (i + 1) % n] * fx * (1 - fy) + a[j + 1, i % n] * (1 - fx) * fy + a[j + 1, (i + 1) % n] * fx * fy
    return np.where(ok, v, np.nan)


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "apps/web/public/data/science"
    box = "[(-80):1:(-46)][(-179.875):1:(179.875)]"
    stamp = lambda s: np.datetime64(int(s), "s").item().strftime("%Y-%m-%dT%H:%MZ")
    for ssh in (SSH, MIRROR):
        try:
            raw_c = fetch(f"{ssh}.nc?ugos[(last)]{box},vgos[(last)]{box}")
            break
        except OSError as error:
            print("sin respuesta de", ssh, error, file=sys.stderr)
    else:
        raise SystemExit("ninguna copia de la altimetría respondió: no se publica")
    lat, lon, t_c, (u, v) = grid(raw_c, ["ugos", "vgos"])
    try:
        raw_t = fetch(f"{SST}.nc?sst[({stamp(t_c)[:10]}T12:00:00Z)][(0.0)]{box}")  # el mismo día que la corriente
    except OSError:
        raw_t = fetch(f"{SST}.nc?sst[(last)][(0.0)]{box}")
    lat2, lon2, t_t, (sst,) = grid(raw_t, ["sst"])
    axis = np.arange(-HALF, HALF + 1, STEP)
    x, y = np.meshgrid(axis, axis)
    qlon, qlat = Transformer.from_crs(3031, 4326, always_xy=True).transform(x, y)
    planes = np.full((3, *x.shape), NODATA, "<i2")
    for plane, (la, lo, a, k) in zip(planes, ((lat, lon, u, 1000), (lat, lon, v, 1000), (lat2, lon2, sst, 100))):
        q = sample(la, lo, a, qlat, qlon) * k
        good = np.isfinite(q) & (qlat <= EDGE) & (np.abs(q) < 32000)
        plane[good] = np.round(q[good]).astype("<i2")
    speed = np.hypot(planes[0], planes[1])[planes[0] != NODATA] / 1000
    if speed.size < 20_000:
        raise SystemExit("la corriente llegó casi vacía: no se publica")
    blob = gzip.compress(planes.tobytes(), 9, mtime=0)
    out.mkdir(parents=True, exist_ok=True)
    before = out / "polar_fluid.json"
    if before.exists() and json.loads(before.read_text())["current"]["time_utc"] > stamp(t_c):
        return print("ya hay una más reciente publicada")
    (out / "polar_fluid.bin").write_bytes(blob)
    (out / "polar_fluid.json").write_text(json.dumps({
        "crs": "EPSG:3031", "half": HALF, "step": STEP, "n": len(axis), "nodata": NODATA, "planes": ["u_mm_s", "v_mm_s", "sst_centi_c"],
        "layout": "gzip int16 LE; fila j de y=-half a +half, columna i de x=-half a +half", "interpolation": "bilineal, exige los cuatro nodos de 0,25°",
        "current": {"time_utc": stamp(t_c), "what": "corriente geostrófica superficial por altimetría; sin marea, oleaje ni deriva del viento; sin dato bajo el hielo", "source": "NOAA CoastWatch, altimetría combinada diaria", "url": ssh, "nodes": int(speed.size), "max_m_s": round(float(speed.max()), 2)},
        "sst": {"time_utc": stamp(t_t), "what": "temperatura superficial del mar, OISST v2.1 preliminar", "source": "NOAA NCEI OISST, vía CoastWatch ERDDAP", "url": SST, "nodes": int((planes[2] != NODATA).sum())},
        "sha256": hashlib.sha256(blob).hexdigest()}, ensure_ascii=False, indent=1) + "\n")
    print(stamp(t_c), stamp(t_t), speed.size, "nodos", round(float(speed.max()), 2), "m/s máx,", len(blob) // 1024, "KB")


if __name__ == "__main__":
    main()
