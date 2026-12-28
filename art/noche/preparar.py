# SPDX-License-Identifier: AGPL-3.0-or-later
"""Deja en una carpeta lo que lee noche.rs. Uso: preparar.py carpeta

Relieve, corriente y viento salen de art/splats4d/data/gerlache.json (IBCSO v2, SMOC y GFS). datos/bases.txt
son las bases de COMNAP y datos/visitas.txt los sitios visitados según IAATO, ya en décimas del recorte."""
import base64, json, shutil, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; V = Path(sys.argv[1]); V.mkdir(parents=True, exist_ok=True)
d = json.loads((HERE.parent / "splats4d/data/gerlache.json").read_text())
g = {k: np.frombuffer(base64.b64decode(d[k]), "<i2") for k in ("relief", "cu", "cv", "wu", "wv")}
for name, v in (("relieve", g["relief"]), ("este", g["cu"]), ("sur", -g["cv"]), ("viento_este", g["wu"]), ("viento_sur", -g["wv"])): v.astype("<i2").tofile(V / f"{name}.i16")
for n in ("bases.txt", "visitas.txt"): shutil.copy(HERE / "datos" / n, V / n)
