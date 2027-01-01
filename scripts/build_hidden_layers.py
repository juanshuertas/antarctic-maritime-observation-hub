"""Lo que el ojo no ve: capas de lo que solo detectan el láser, el radar, los muones o el sonar.

Tres familias, todas con fuente publicada y verificable:

1. Bajo el hielo antártico (EPSG:3031, rejilla BedMachine de 5 km que ya está en el repositorio):
   * ``subglacial_active_lakes.geojson``: los 131 contornos de lagos subglaciales activos compilados por
     Siegfried y Fricker (2018) con altimetría láser ICESat y radar CryoSat-2. El láser no atraviesa el
     hielo: ve la superficie subir y bajar cuando el lago de abajo se llena o se vacía.
   * ``under_ice_bed.geojson``: altura del lecho rocoso bajo el hielo apoyado (BedMachine v4.1, radar de
     penetración y conservación de masa), una muestra cada 20 km.
   * ``subglacial_lake_candidates_ml.geojson``: regresión logística (numpy, sin dependencias nuevas) entrenada
     con esos 131 lagos sobre siete rasgos de BedMachine, validada por bloques de 250 km. Se publican solo las
     celdas del 1 % superior del puntaje que no son ya un lago conocido: CANDIDATOS sin confirmar.

2. Patrimonio que se halló sin verlo: sitios mayas y amazónicos bajo la selva (lidar aéreo), pirámides de
   Egipto (muones, radar satelital), una ciudad sumergida (sonar, magnetómetro) y naufragios antárticos
   (Tratado Antártico, HSM 93 y 95). Solo posiciones a nivel de sitio, redondeadas a 0,01°: nunca
   coordenadas de estructuras, para no ayudar al saqueo.

  python scripts/build_hidden_layers.py --lakes-kml <ruta>/SiegfriedFricker2018-outlines.kml

El KML sale de https://github.com/mrsiegfried/Siegfried2021-GRL (licencia BSD-3-Clause), carpeta
``data/outlines``; el script registra su SHA-256 y falla si cambia.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import heapq
import json
import math
import re
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[1]
SCI = REPO / "apps/web/public/data/science"
PRODUCTS = SCI / "scientific_products.json"
LAKES_SHA = "f7105e7d63e3da4da86b7075282dc6fab9d1661b85c1fd70034dc3cb224800e1"
LAKES_SRC = "https://github.com/mrsiegfried/Siegfried2021-GRL/blob/748422144fc4c78650fa09bd37a006a843da1ce7/data/outlines/SiegfriedFricker2018-outlines.kml"
LAKES_REF = ("Siegfried, M. R. y Fricker, H. A. (2018). Thirteen years of subglacial lake activity in Antarctica from "
             "multi-mission satellite altimetry. Annals of Glaciology 59(76pt1). https://doi.org/10.1017/aog.2017.36")
BM_REF = ("Morlighem, M. et al. (2020). Deep glacial troughs and stabilizing ridges unveiled beneath the margins of the "
          "Antarctic ice sheet. Nat. Geosci. 13, 132-137. https://doi.org/10.1038/s41561-019-0510-8")
SEED = 31
TOP = 0.99  # percentil mínimo publicado

# --------------------------------------------------------------------------- proyección EPSG:3031 (Snyder 1987)
A, F = 6378137.0, 1 / 298.257223563
E = math.sqrt(F * (2 - F))


def _t(lat: float) -> float:
    p = -lat
    return math.tan(math.pi / 4 - p / 2) / ((1 - E * math.sin(p)) / (1 + E * math.sin(p))) ** (E / 2)


_LC = math.radians(-71.0)
_TC, _MC = _t(_LC), math.cos(-_LC) / math.sqrt(1 - (E * math.sin(-_LC)) ** 2)


def forward(lon: float, lat: float) -> tuple[float, float]:
    rho = A * _MC * _t(math.radians(lat)) / _TC
    return rho * math.sin(math.radians(lon)), rho * math.cos(math.radians(lon))


def inverse(x: float, y: float) -> tuple[float, float]:
    t = math.hypot(x, y) * _TC / (A * _MC)
    p = math.pi / 2 - 2 * math.atan(t)
    for _ in range(8):
        p = math.pi / 2 - 2 * math.atan(t * ((1 - E * math.sin(p)) / (1 + E * math.sin(p))) ** (E / 2))
    return math.degrees(math.atan2(x, y)), -math.degrees(p)


# --------------------------------------------------------------------------- utilidades
def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write(name: str, doc: dict, registry: dict) -> None:
    payload = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (SCI / name).write_bytes(payload)
    registry[name] = {"bytes": len(payload), "sha256": sha256(payload)}
    print(f"{name}: {len(doc['features'])} elementos, {len(payload)} bytes, {registry[name]['sha256']}")


def load_bedmachine() -> tuple[dict, dict[str, np.ndarray]]:
    meta = json.loads((SCI / "polar_twin_bedmachine.json").read_text(encoding="utf-8"))
    payload = (SCI / "polar_twin_bedmachine.bin").read_bytes()
    if sha256(payload) != meta["payload"]["sha256"]:
        raise SystemExit("polar_twin_bedmachine.bin no coincide con su SHA-256")
    raw, g = gzip.decompress(payload), meta["grid"]
    n, off, out = g["rows"] * g["cols"], 0, {}
    for a in meta["arrays"]:
        if a["dtype"] == "int16":
            v = np.frombuffer(raw, "<i2", n, off).reshape(g["rows"], g["cols"]).astype(np.int64)
            off += 2 * n
            v = (np.cumsum(v, axis=1) + 32768) % 65536 - 32768
        else:
            v = np.frombuffer(raw, "i1", n, off).reshape(g["rows"], g["cols"]).astype(np.int64)
            off += n
        out[a["name"]] = v
    return meta, out


def read_lakes(path: Path) -> list[tuple[str, float, str, list[list[tuple[float, float]]]]]:
    data = path.read_bytes()
    if sha256(data) != LAKES_SHA:
        raise SystemExit(f"{path} no es el KML publicado (SHA-256 distinto)")
    lakes = []
    for pm in re.findall(r"<Placemark>(.*?)</Placemark>", data.decode("utf-8"), re.S):
        name = re.search(r"<name>(.*?)</name>", pm).group(1).strip()
        area = float(re.search(r'name="area \(km\^2\)">([^<]+)<', pm).group(1))
        cite = re.search(r'name="cite">([^<]*)<', pm).group(1).strip()
        rings = [[tuple(map(float, p.split(",")[:2])) for p in c.split()]
                 for c in re.findall(r"<coordinates>(.*?)</coordinates>", pm, re.S)]
        lakes.append((name, area, cite, rings))
    if len(lakes) != 131:
        raise SystemExit(f"Se esperaban 131 lagos y hay {len(lakes)}")
    return lakes


def inside(x: float, y: float, poly: list[tuple[float, float]]) -> bool:
    hit, n = False, len(poly)
    for i in range(n):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


# --------------------------------------------------------------------------- 1. bajo el hielo
def lake_layer(lakes, reg) -> None:
    feats = []
    for name, area, cite, rings in lakes:
        feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[round(lo, 4), round(la, 4)] for lo, la in r] for r in rings]},
                      "properties": {"nombre": name.replace("_", " "), "area_km2": round(area, 1), "detectado_por": cite or "Siegfried y Fricker 2018"}})
    write("subglacial_active_lakes.geojson", {
        "type": "FeatureCollection",
        "source": "Siegfried y Fricker (2018), compilación de lagos subglaciales activos: altimetría láser ICESat (2003-2009) y radar CryoSat-2 (2010-2016)",
        "license": "BSD-3-Clause (repositorio Siegfried2021-GRL)", "reference": LAKES_REF,
        "provenance": {"source_url": LAKES_SRC, "sha256": LAKES_SHA},
        "note": "Lagos a 1-4 km bajo el hielo. Ningún láser los ve directamente: el satélite mide cómo sube y baja la superficie del hielo cuando el lago se llena o se vacía.",
        "features": feats}, reg)


def grid_xy(meta):
    g = meta["grid"]
    return g["x0_m"], g["y0_m"], g["dx_m"], g["rows"], g["cols"]


def bed_layer(meta, bm, reg, step: int = 8) -> None:
    x0, y0, dx, rows, cols = grid_xy(meta)
    m, bed, H = bm["mask"], bm["bed_m"], bm["thickness_m"]
    feats = []
    for r in range(step // 2, rows, step):
        for c in range(step // 2, cols, step):
            if m[r, c] not in (2, 4):
                continue
            lon, lat = inverse(x0 + c * dx, y0 - r * dx)
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 3), round(lat, 3)]},
                          "properties": {"value": int(bed[r, c]), "hielo_m": int(H[r, c])}})
    write("under_ice_bed.geojson", {
        "type": "FeatureCollection", "source": "BedMachine Antarctica v4.1 (NSIDC-0756), muestra de la rejilla de 5 km del repositorio",
        "license": "Sin restricciones de acceso o uso (NSIDC)", "reference": BM_REF, "method": f"una celda de cada {step}x{step} (cada {step * 5} km) donde hay hielo apoyado",
        "note": "Altura del lecho en metros sobre el nivel del mar; negativo es roca bajo el nivel del mar escondida bajo el hielo. Se midió con radar de penetración de hielo y conservación de masa, no con láser.",
        "features": feats}, reg)


def lake_features(meta, bm, lakes):
    x0, y0, dx, R, C = grid_xy(meta)
    m, s, H, b = bm["mask"], bm["surface_m"].astype(float), bm["thickness_m"].astype(float), bm["bed_m"].astype(float)
    ice = (m == 2) | (m == 4)
    label = np.zeros((R, C), bool)
    for _, _, _, rings in lakes:
        for ring in rings:
            P = [forward(lo, la) for lo, la in ring]
            xs, ys = [p[0] for p in P], [p[1] for p in P]
            c0, c1 = int((min(xs) - x0) // dx), int((max(xs) - x0) // dx) + 1
            r0, r1 = int((y0 - max(ys)) // dx), int((y0 - min(ys)) // dx) + 1
            hit = False
            for r in range(max(r0, 0), min(r1 + 1, R)):
                for c in range(max(c0, 0), min(c1 + 1, C)):
                    if inside(x0 + c * dx, y0 - r * dx, P):
                        label[r, c] = hit = True
            if not hit:  # lago más chico que una celda: la celda de su centro
                label[int(round((y0 - sum(ys) / len(ys)) / dx)), int(round((sum(xs) / len(xs) - x0) / dx))] = True
    label &= ice
    # Carga hidráulica de Shreve (m de agua): el agua bajo el hielo corre hacia donde baja y se junta en sus hoyos.
    head = np.where(ice, b + 0.917 * H, np.nan)
    filled, done, pq = head.copy(), ~ice, []
    edge = ice & ~(np.pad(ice, 1)[2:, 1:-1] & np.pad(ice, 1)[:-2, 1:-1] & np.pad(ice, 1)[1:-1, 2:] & np.pad(ice, 1)[1:-1, :-2])
    for r, c in zip(*np.nonzero(edge)):
        heapq.heappush(pq, (head[r, c], int(r), int(c)))
    done = done | edge
    while pq:
        h, r, c = heapq.heappop(pq)
        for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
            if 0 <= rr < R and 0 <= cc < C and not done[rr, cc]:
                done[rr, cc] = True
                filled[rr, cc] = max(head[rr, cc], h)
                heapq.heappush(pq, (filled[rr, cc], rr, cc))
    sink = np.where(ice, filled - head, 0)
    gy, gx = np.gradient(np.where(ice, s, np.nan), dx)
    hy, hx = np.gradient(head, dx)

    def box(a, k=2):
        p, out = np.pad(a, k, mode="edge"), np.zeros_like(a)
        for i in range(2 * k + 1):
            for j in range(2 * k + 1):
                out += p[i:i + R, j:j + C]
        return out / (2 * k + 1) ** 2

    bm0 = np.where(ice, b, 0)
    rough = np.sqrt(np.maximum(box(bm0 ** 2) - box(bm0) ** 2, 0))
    curv = np.where(ice, box(np.where(ice, s, 0)) - s, 0)
    feats = {"grosor_hielo_m": H, "lecho_m": b, "log10_pendiente_superficie": np.log10(np.hypot(gx, gy) + 1e-5),
             "log10_pendiente_hidraulica": np.log10(np.hypot(hx, hy) + 1e-5), "log10_hoyo_hidraulico_m": np.log10(sink + 1),
             "log10_rugosidad_lecho_m": np.log10(rough + 1), "curvatura_superficie_m": curv}
    ok = ice & np.all([np.isfinite(v) for v in feats.values()], axis=0)
    X = np.stack([v[ok] for v in feats.values()], 1)
    return list(feats), X, label[ok].astype(float), np.nonzero(ok), label, (m == 4)[ok]


def expand(Z):
    return np.hstack([Z] + [Z[:, i:i + 1] * Z[:, j:j + 1] for i in range(Z.shape[1]) for j in range(i, Z.shape[1])])


def fit(Z, y, lam=1e-2):
    """Regresión logística con términos cuadráticos, pesos balanceados y L2, por Newton."""
    mu, sd = Z.mean(0), Z.std(0) + 1e-9
    Zs = np.hstack([(Z - mu) / sd, np.ones((len(Z), 1))])
    w, sw = np.zeros(Zs.shape[1]), np.where(y == 1, (len(y) - y.sum()) / max(y.sum(), 1), 1.0)
    sw /= sw.mean()
    reg = lam * np.r_[np.ones(len(w) - 1), 0]
    for _ in range(30):
        p = 1 / (1 + np.exp(-np.clip(Zs @ w, -30, 30)))
        step = np.linalg.solve((Zs * (sw * p * (1 - p))[:, None]).T @ Zs / len(y) + np.diag(reg), Zs.T @ (sw * (p - y)) / len(y) + reg * w)
        w -= step
        if np.abs(step).max() < 1e-7:
            break
    return lambda Q: 1 / (1 + np.exp(-np.clip(np.hstack([(Q - mu) / sd, np.ones((len(Q), 1))]) @ w, -30, 30)))


def auc(score, y):
    o = np.argsort(score, kind="stable")
    rank = np.empty(len(o))
    rank[o] = np.arange(1, len(o) + 1)
    P = y.sum()
    return float((rank[y == 1].sum() - P * (P + 1) / 2) / (P * (len(y) - P)))


def ap(score, y):
    t = y[np.argsort(-score, kind="stable")]
    return float((np.cumsum(t) / np.arange(1, len(t) + 1) * t).sum() / t.sum())


def candidates_layer(meta, bm, lakes, reg) -> dict:
    names, X, y, (rr, cc), label, vostok = lake_features(meta, bm, lakes)
    block = (rr * 5 // 250) * 1000 + (cc * 5 // 250)
    ub = np.unique(block)
    fold_of = dict(zip(ub.tolist(), np.random.default_rng(SEED).integers(0, 5, len(ub)).tolist()))
    fold = np.array([fold_of[k] for k in block.tolist()])
    metrics = {}
    for label_name, cols in (("modelo", list(range(len(names)))), ("solo_hoyo_hidraulico", [names.index("log10_hoyo_hidraulico_m")]),
                             ("solo_pendiente_superficie", [names.index("log10_pendiente_superficie")])):
        Z, oof = expand(X[:, cols]), np.zeros(len(y))
        for k in range(5):
            f = fit(Z[fold != k], y[fold != k])
            oof[fold == k] = f(Z[fold == k])
        q1, q5 = np.quantile(oof, .99), np.quantile(oof, .95)
        metrics[label_name] = {"auc_roc": round(auc(oof, y), 3), "precision_media": round(ap(oof, y), 4),
                               "lagos_en_el_1pct_superior": round(float((oof[y == 1] >= q1).mean()), 3),
                               "lagos_en_el_5pct_superior": round(float((oof[y == 1] >= q5).mean()), 3),
                               "vostok_en_el_5pct_superior": round(float((oof[vostok] >= q5).mean()), 3)}
    full = fit(expand(X), y)(expand(X))
    pct = np.argsort(np.argsort(full, kind="stable"), kind="stable") / (len(full) - 1)
    near = np.zeros_like(label)
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            near |= np.roll(np.roll(label, dr, 0), dc, 1)
    x0, y0, dx, _, _ = grid_xy(meta)
    feats = []
    for i in np.nonzero(pct >= TOP)[0]:
        r, c = int(rr[i]), int(cc[i])
        if near[r, c]:
            continue
        lon, lat = inverse(x0 + c * dx, y0 - r * dx)
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 3), round(lat, 3)]},
                      "properties": {"value": round(float(pct[i]) * 100, 2), "hielo_m": int(bm["thickness_m"][r, c]), "lecho_m": int(bm["bed_m"][r, c]),
                                     "estado": "candidato sin confirmar"}})
    base = round(float(y.mean()), 4)
    write("subglacial_lake_candidates_ml.geojson", {
        "type": "FeatureCollection", "source": "OLEA · regresión logística sobre BedMachine v4.1, entrenada con 131 lagos activos (Siegfried y Fricker 2018)",
        "license": "CC BY 4.0 (OLEA); insumos con sus licencias", "reference": "research/hidden_structures/README.md",
        "method": (f"Siete rasgos por celda de 5 km ({', '.join(names)}) y sus productos de a dos; pesos balanceados; validación cruzada "
                   f"por bloques de 250 km (5 pliegues, semilla {SEED}). Se publican las celdas con percentil >= {int(TOP * 100)} que no están "
                   "a 10 km o menos de un lago conocido."),
        "metrics": {**metrics, "tasa_base": base, "celdas": int(len(y)), "celdas_lago": int(y.sum())},
        "note": ("CANDIDATOS: lugares cuyo hielo y lecho se parecen a donde ya se vieron lagos activos. No son lagos encontrados. "
                 "El modelo no conoce la velocidad del hielo, que es lo que más explica dónde hay lagos activos, y casi no marca lagos estables "
                 "como Vostok. Confirmarlo pide altimetría repetida (ICESat-2) o radar de penetración."),
        "features": feats}, reg)
    return metrics


# --------------------------------------------------------------------------- 3. figuras parecidas a una pirámide
DIRS = [(0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)]


def sample(Z, y: float, x: float) -> float:
    """Valor bilineal en una fila y columna fraccionarias."""
    r0, c0 = int(math.floor(y)), int(math.floor(x))
    fy, fx = y - r0, x - c0
    q = Z[r0:r0 + 2, c0:c0 + 2]
    return float(q[0, 0] * (1 - fy) * (1 - fx) + q[0, 1] * (1 - fy) * fx + q[1, 0] * fy * (1 - fx) + q[1, 1] * fy * fx)


def pyramid_like_layer(meta, bm, reg) -> None:
    """Cimas aisladas que bajan parecido en las ocho direcciones y con caras casi rectas: la forma de una pirámide.

    Se mira la superficie (hielo o roca, lo que se ve desde arriba) y el lecho donde hay más de 300 m de hielo encima
    (lo enterrado). Con celdas de 5 km solo se ven montañas enteras: todo lo que sale son volcanes y macizos naturales."""
    x0, y0, dx, R, C = grid_xy(meta)
    m, H = bm["mask"], bm["thickness_m"]
    land = (m == 1) | (m == 2) | (m == 4)
    unit = [(a / math.hypot(a, b), b / math.hypot(a, b)) for a, b in DIRS]  # pasos de una celda (5 km) en cada dirección

    def scan(Z, keep):
        found = []
        for r in range(4, R - 4):
            for c in range(4, C - 4):
                if not keep[r, c]:
                    continue
                z, win = Z[r, c], Z[r - 2:r + 3, c - 2:c + 3]
                if np.isnan(win).any() or z < win.max():
                    continue
                near = np.array([z - sample(Z, r + a, c + b) for a, b in unit])          # a 5 km
                far = np.array([z - sample(Z, r + 2 * a, c + 2 * b) for a, b in unit])  # a 10 km, también en diagonal
                if np.isnan(far).any() or far.min() <= 0 or far.mean() < 400:
                    continue
                even = 1 - min(1.0, far.std() / far.mean())               # 1: baja igual hacia todos lados
                flat = 1 - min(1.0, float(np.abs(near / far - .5).mean()))  # 1: caras rectas, como un cono
                found.append((r, c, float(z), float(far.mean()), far.mean() / 1000 * even * flat))
        return found

    def kind(what: str, ice: int) -> str:
        if what == "lecho":
            return "relieve natural de la roca bajo el hielo"
        return "montaña o volcán natural, en roca" if ice == 0 else "forma natural de la superficie del hielo; no dice qué hay debajo"

    groups = (("se ve en la superficie", scan(np.where(land, bm["surface_m"].astype(float), np.nan), land), "superficie"),
              ("enterrada bajo el hielo", scan(np.where(land, bm["bed_m"].astype(float), np.nan), land & (H > 300)), "lecho"))
    top = max(q[4] for _, found, _ in groups for q in found)
    feats = []
    for where, found, what in groups:
        for r, c, z, drop, score in sorted(found, key=lambda q: -q[4]):
            if score < 0.5:
                break
            lon, lat = inverse(x0 + c * dx, y0 - r * dx)
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 3), round(lat, 3)]},
                          "properties": {"donde": where, "value": round(score / top * 100), "altura_m": int(z), "medida": what,
                                         "baja_en_10_km_m": int(drop), "hielo_m": int(H[r, c]), "que_es": kind(what, int(H[r, c]))}})
    write("pyramid_like_peaks.geojson", {
        "type": "FeatureCollection", "source": "OLEA · búsqueda de formas sobre BedMachine Antarctica v4.1 (rejilla de 5 km)",
        "license": "CC BY 4.0 (OLEA); BedMachine sin restricciones (NSIDC)", "reference": BM_REF,
        "method": ("Cimas que son el punto más alto en un cuadro de 25 por 25 km, bajan al menos 400 m a 10 km en las ocho direcciones (las diagonales, interpoladas), "
                   "lo hacen parecido hacia todos lados y con caras casi rectas. Puntaje = caída en km × parejo × recto; se publica "
                   "el que pasa de 0,5, en la superficie y en el lecho con más de 300 m de hielo encima. «value» es ese puntaje sobre el mayor, de 0 a 100."),
        "note": ("Formas parecidas a una pirámide, no pirámides. A 5 km por celda solo se ven montañas enteras: volcanes y macizos "
                 "naturales. En la superficie, solo las que no tienen hielo encima son roca; las demás son formas del hielo, que no dicen qué hay debajo. Las del lecho son roca enterrada, medida con radar."),
        "features": feats}, reg)


# --------------------------------------------------------------------------- 2. patrimonio que se halló sin verlo
HERITAGE = [
    # (id, nombre, lon, lat, sensor, qué se vio, cita, enlace)
    ("pacunam", "Reserva de la Biosfera Maya (Tikal y alrededores), Guatemala", -89.62, 17.22, "lidar aéreo",
     "En 2016 un lidar sobre 2.144 km² de selva en el norte de Guatemala mostró decenas de miles de casas, terrazas, calzadas y defensas que no se veían "
     "desde el suelo. Sobre los mismos datos, cerca de Uaxactún, Bundzel et al. (2020) entrenaron redes U-Net que hallaron el 60-66 % de los objetos.",
     "Canuto, M. A. et al. (2018). Science 361(6409). Bundzel, M. et al. (2020). Remote Sensing 12(22), 3685.", "https://doi.org/10.1126/science.aau0137"),
    ("aguada_fenix", "Aguada Fénix, Tabasco, México", -91.15, 17.80, "lidar aéreo",
     "Plataforma de unos 1.400 m de largo y 400 m de ancho, construida hacia 1000-800 a. C.: la obra maya más grande y antigua conocida. "
     "Es tan larga y baja que a pie parece terreno natural.",
     "Inomata, T. et al. (2020). Monumental architecture at Aguada Fénix and the rise of Maya civilization. Nature 582, 530-533.", "https://doi.org/10.1038/s41586-020-2343-4"),
    ("valeriana", "Valeriana, Campeche, México", -89.32, 18.90, "lidar aéreo reutilizado",
     "Ciudad maya con más de 6.500 estructuras en unos 120 km², hallada en datos de lidar tomados en 2013 para un estudio de bosques: "
     "nadie los había mirado buscando ruinas.",
     "Auld-Thomas, L. et al. (2024). Running out of empty space. Antiquity 98(401), 1340-1358.", "https://doi.org/10.15184/aqy.2024.148"),
    ("el_mirador", "El Mirador, Petén, Guatemala", -89.92, 17.76, "lidar aéreo",
     "Lidar de la cuenca Mirador-Calakmul: asentamientos preclásicos unidos por calzadas elevadas bajo la selva.",
     "Hansen, R. D. et al. (2022). Ancient Mesoamerica.", "https://doi.org/10.1017/S0956536122000244"),
    ("giza", "Gran Pirámide de Guiza, Egipto", 31.13, 29.98, "muones de rayos cósmicos",
     "Detectores de muones hallaron un gran vacío de al menos 30 m sobre la Gran Galería (2017) y un corredor detrás de la cara norte, "
     "confirmado con una cámara endoscópica en 2023.",
     "Morishima, K. et al. (2017). Nature 552, 386-390. Procureur, S. et al. (2023). Nature Communications 14, 1144.", "https://doi.org/10.1038/nature24647"),
    ("ahramat", "Saqqara y la cadena de pirámides, Egipto", 31.22, 29.87, "radar satelital, geofísica y núcleos de suelo",
     "Un brazo extinto y enterrado del Nilo, el brazo Ahramat, corría al pie de la meseta donde está la mayoría de las pirámides; "
     "muchas calzadas terminan en templos que pudieron ser puertos.",
     "Ghoneim, E. et al. (2024). The Egyptian pyramid chain was built along the now abandoned Ahramat Nile Branch. Communications Earth & Environment 5.",
     "https://doi.org/10.1038/s43247-024-01379-7"),
    ("thonis", "Thonis-Heracleion, bahía de Abukir, Egipto (sumergida)", 30.13, 31.31, "sonar de barrido lateral, batimetría multihaz y magnetómetro",
     "Ciudad portuaria egipcia hundida a unos 6 m bajo el mar y a unos 7 km de la costa, ubicada con levantamientos geofísicos antes de bucear.",
     "Goddio, F. (2007). The Topography and Excavation of Heracleion-Thonis and East-Canopus (1996-2006). OCMA Monograph 1. Robinson, D. (2018). International Journal of Nautical Archaeology 47(2), 325-336.",
     "https://doi.org/10.1111/1095-9270.12321"),
    ("angkor", "Angkor y Mahendraparvata (Phnom Kulen), Camboya", 103.87, 13.41, "lidar aéreo",
     "Lidar de 2012 mostró la ciudad de Mahendraparvata con una red de calles, diques y estanques bajo el bosque de Phnom Kulen.",
     "Evans, D. H. et al. (2013). Uncovering archaeological landscapes at Angkor using lidar. PNAS 110(31), 12595-12600.", "https://doi.org/10.1073/pnas.1306539110"),
    ("upano", "Valle del Upano, Ecuador", -78.11, -2.13, "lidar aéreo",
     "Unas 6.000 plataformas, 15 asentamientos y caminos de hasta 25 km en unos 300 km² de selva amazónica, habitados desde hacia 500 a. C.",
     "Rostain, S. et al. (2024). Two thousand years of garden urbanism in the Upper Amazon. Science 383(6679), 183-189.", "https://doi.org/10.1126/science.adi6317"),
    ("casarabe", "Cultura Casarabe, Llanos de Mojos, Bolivia", -64.48, -14.85, "lidar aéreo",
     "Urbanismo prehispánico de baja densidad (500-1400 d. C.) con plataformas, canales y calzadas bajo la sabana y el bosque amazónico.",
     "Prümers, H. et al. (2022). Lidar reveals pre-Hispanic low-density urbanism in the Bolivian Amazon. Nature 606, 325-328.", "https://doi.org/10.1038/s41586-022-04780-4"),
]


def heritage_layer(reg) -> None:
    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
              "properties": {"id": i, "nombre": name, "sensor": sensor, "que_se_vio": what, "cita": cite, "url": url, "precision": "nivel de sitio (0,01°)"}}
             for i, name, lon, lat, sensor, what, cite, url in HERITAGE]
    write("hidden_heritage_remote_sensing.geojson", {
        "type": "FeatureCollection", "source": "Estudios revisados por pares (cita y DOI en cada sitio); coordenadas de sitio de Wikipedia, redondeadas",
        "license": "CC BY 4.0 (OLEA); los hallazgos son de sus autores",
        "note": "Solo hallazgos publicados. La posición es la del sitio, nunca la de una estructura, para no ayudar al saqueo.",
        "features": feats}, reg)


def wrecks_layer(reg) -> None:
    src = json.loads((REPO / "apps/web/public/data/verified_layers/historic_sites_monuments.geojson").read_text(encoding="utf-8"))
    extra = {93: ("Hallado el 5 de marzo de 2022 por Endurance22 a 3.008 m de profundidad, a 5,4 millas náuticas de la posición que anotó Worsley en 1915 "
                  "(la que se muestra); se documentó con vehículos submarinos y escaneo 3D.", "encontrado"),
             95: ("El Tratado lo protege, pero el casco no se ha localizado: la posición es aproximada.", "no localizado")}
    feats = []
    for f in src["features"]:
        n = f["properties"].get("numero")
        if n in extra:
            lon, lat = f["geometry"]["coordinates"]
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 3), round(lat, 3)]},
                          "properties": {"nombre": f["properties"]["nombre"].strip(), "hsm": n, "estado": extra[n][1], "que_se_vio": extra[n][0]}})
    if len(feats) != 2:
        raise SystemExit("No se hallaron los HSM 93 y 95 en historic_sites_monuments.geojson")
    write("antarctic_wrecks_hsm.geojson", {
        "type": "FeatureCollection", "source": "Secretaría del Tratado Antártico, sitios y monumentos históricos 93 y 95 (vía Quantarctica 4)",
        "license": "Datos públicos del Tratado Antártico",
        "note": "Solo naufragios protegidos por el Tratado. Al sur de 60° S casi no hay levantamientos con sonar públicos: que no aparezca un pecio no significa que no exista.",
        "features": feats}, reg)


def main() -> None:
    ap_ = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap_.add_argument("--lakes-kml", type=Path, required=True)
    args = ap_.parse_args()
    reg: dict = {}
    meta, bm = load_bedmachine()
    lakes = read_lakes(args.lakes_kml)
    lake_layer(lakes, reg)
    bed_layer(meta, bm, reg)
    metrics = candidates_layer(meta, bm, lakes, reg)
    pyramid_like_layer(meta, bm, reg)
    heritage_layer(reg)
    wrecks_layer(reg)
    products = json.loads(PRODUCTS.read_text(encoding="utf-8"))
    products.update(reg)
    PRODUCTS.write_text(json.dumps(products, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    out = REPO / "research/hidden_structures/metrics.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(metrics, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(metrics, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
