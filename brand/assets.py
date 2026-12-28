# SPDX-License-Identifier: AGPL-3.0-or-later
"""Baja luz y superficies escaneadas de Poly Haven (CC0) para las fotos de producto. No se guardan en el repositorio."""
import json, urllib.request
from pathlib import Path
CACHE = Path.home() / ".cache/olea-merch"; CACHE.mkdir(parents=True, exist_ok=True)
AGENT = {"User-Agent": "olea-merch/1.0"}


def _get(url, path):
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120) as r: path.write_bytes(r.read())
    return str(path)


def _files(name):
    return json.loads(Path(_get(f"https://api.polyhaven.com/files/{name}", CACHE / f"{name}.json")).read_text())


def light(name, size="2k"):
    return _get(_files(name)["hdri"][size]["hdr"]["url"], CACHE / f"{name}_{size}.hdr")


def surface(name, size="2k"):
    """Rutas de color, rugosidad y relieve de una superficie."""
    f = _files(name); out = {}
    for key, names in (("color", ("Diffuse", "diffuse", "col_01", "col_1", "coll1")), ("rough", ("Rough", "rough")), ("normal", ("nor_gl",)), ("height", ("Displacement",))):
        k = next((n for n in names if n in f), None)
        if k: kind = "jpg" if "jpg" in f[k][size] else "png"; out[key] = _get(f[k][size][kind]["url"], CACHE / f"{name}_{key}.{kind}")
    return out
