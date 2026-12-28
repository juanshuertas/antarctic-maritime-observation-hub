"""Las doce Expediciones Antárticas de Colombia → data/expeditions.json.

Cifras y lugares: páginas e informes del Programa Antártico Colombiano (CCO) y del CIOH/DIMAR, con su enlace.
Viento: ERA5 (0,25°) de las fechas de cada expedición, 12:00 UTC, desde la copia pública de Google (ARCO-ERA5).
Lo que la fuente no dice queda en null y la obra lo declara; ninguna posición se deduce.
"""
import base64, datetime as dt, hashlib, json, re, urllib.request
from pathlib import Path

import numcodecs, numpy as np
from pyproj import Transformer

HERE = Path(__file__).resolve().parents[1]
PAC, ERA = "https://pac.cco.gov.co/", "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
page = lambda n, y: f"{PAC}{n}-expedicion-antartica-de-colombia-verano-austral-{y}/"
CIOH1, INF5 = "https://cioh.dimar.mil.co/files/iceman/informes/informecioh2.pdf", "https://cco.gov.co/download/251/pac-informes/5102/5-informe-v-expedicion-cientifica-almirante-campos.pdf"
INF8, CCO12 = "https://cco.gov.co/download/251/pac-informes/16832/8-informe-viii-eac.pdf", "https://cco.gov.co/colombia-consolida-su-presencia-cientifica-global-con-el-exito-de-la-xii-expedicion-antartica-y-la-vii-campana-aerea/"
DIMAR12, PRESS4 = "https://www.dimar.mil.co/el-buque-arc-simon-bolivar-llego-la-antartica-en-el-marco-de-la-xii-expedicion-cientifica", "https://americamilitar.com/armada/2377-iv-expedicion-cientifica-de-colombia-a-la-antartida-verano-austral-2017-2018.html"
bases = {f["properties"]["base"]: f["geometry"]["coordinates"] for f in json.loads((HERE.parents[1] / "apps/web/public/data/bases_antarticas_olea.geojson").read_text(encoding="utf8"))["features"]}
base = lambda n, projects=None: {"name": n, "lon": bases[n][0], "lat": bases[n][1], "projects": projects, "position": "COMNAP"}
# Lugares nombrados sin coordenada en la fuente: centro del topónimo (Composite Gazetteer of Antarctica, SCAR), solo para ubicarlos.
area = lambda n, lon, lat, projects=None: {"name": n, "lon": lon, "lat": lat, "projects": projects, "position": "centro del topónimo"}
GER, FIL, LIV, DEC, BRA = area("Estrecho de Gerlache", -62.3, -64.5), area("Bahía Fildes", -58.88, -62.22), area("Isla Livingston", -60.5, -62.6), area("Isla Decepción", -60.65, -62.95), area("Estrecho de Bransfield", -59.0, -63.0)

E = [
 dict(id="1", name="I Expedición «Caldas»", season="2014-2015", region="gerlache", ship="ARC 20 de Julio", projects=9, researchers=19, institutions=17, window=["2015-01-17", "2015-02-05"], window_note="fechas de las estaciones", places=[GER], sources=[page("i", "2014-2015"), CIOH1]),
 dict(id="2", name="II Expedición «Almirante Lemaitre»", season="2015-2016", region="norte", ship=None, projects=15, researchers=24, institutions=16, window=["2015-11-20", "2016-03-13"], window_note="fechas de la CCO", places=[], sources=[page("ii", "2015-2016")]),
 dict(id="3", name="III Expedición «Almirante Padilla»", season="2016-2017", region="norte", ship="ARC 20 de Julio", projects=27, researchers=33, institutions=None, window=["2016-12-16", "2017-03-01"], window_note="fechas de la CCO", places=[GER, LIV], sources=[page("iii", "2016-2017")]),
 dict(id="4", name="IV Expedición «Almirante Tono»", season="2017-2018", region="norte", ship="ARC 20 de Julio", projects=27, researchers=43, institutions=23, window=["2018-01-05", "2018-02-15"], window_note="enero y parte de febrero de 2018, según prensa", places=[FIL, GER], sources=[page("iv", "2017-2018"), PRESS4]),
 dict(id="5", name="V Expedición «Almirante Campos»", season="2018-2019", region="gerlache", ship="ARC 20 de Julio", projects=17, researchers=26, institutions=None, window=["2018-12-26", "2019-01-05"], window_note="fechas de las estaciones", places=[GER], sources=[page("v", "2018-2019"), INF5]),
 dict(id="6", name="VI Expedición", season="2019-2020", region="norte", ship="Hespérides, Laura Bassi y BAP Carrasco", projects=14, researchers=24, institutions=15, window=["2019-12-13", "2020-04-28"], window_note="fechas de la CCO", places=[FIL, LIV, BRA, base("Comandante Ferraz"), base("St. Kliment Ohridski")], sources=[page("vi", "2019-2020"), "https://cco.gov.co/download/251/pac-informes/5101/6-informe-vi-expedicion.pdf"]),
 dict(id="7", name="VII Expedición", season="2020-2021", region="shetland", ship=None, projects=3, researchers=6, institutions=3, window=["2020-12-15", "2021-01-31"], window_note="diciembre de 2020 y enero de 2021", places=[base("Pedro Vicente Maldonado", 1)], sources=[page("vii", "2020-2021")]),
 dict(id="8", name="VIII Expedición", season="2021-2022", region="norte", ship="Laura Bassi", projects=11, researchers=18, institutions=9, window=["2021-12-01", "2022-03-15"], window_note="la fuente no da fechas: se usa el verano austral", places=[base("Decepción", 1), base("Marambio", 1), base("Professor Julio Escudero", 3), base("King Sejong", 1), base("Gabriel de Castilla", 2)], sources=[page("viii", "2021-2022"), INF8]),
 dict(id="9", name="IX Expedición", season="2022-2023", region="norte", ship=None, projects=9, researchers=16, institutions=None, window=["2022-12-01", "2023-03-31"], window_note="diciembre de 2022 a marzo de 2023", places=[FIL], sources=[page("ix", "2022-2023")]),
 dict(id="10", name="X Expedición", season="2023-2024", region="norte", ship="ARC Simón Bolívar", projects=19, researchers=None, institutions=None, window=["2023-12-15", "2024-03-15"], window_note="la fuente no da fechas: se usa el verano austral", places=[GER], sources=[page("x", "2023-2024")]),
 dict(id="11", name="XI Expedición", season="2024-2025", region="cap", ship="Laura Bassi", projects=10, researchers=24, institutions=7, window=["2024-12-01", "2025-03-31"], window_note="diciembre de 2024 a marzo de 2025", places=[area("Mar de Ross", 176, -75.5), base("Marambio")], sources=[page("xi", "2024-2025")]),
 dict(id="12", name="XII Expedición", season="2025-2026", region="shetland", ship="ARC Simón Bolívar", projects=22, researchers=46, institutions=21, window=["2026-01-16", "2026-03-20"], window_note="llegada a los 41 días de zarpar; el final es aproximado", places=[base("Pedro Vicente Maldonado"), BRA], casts=78, sources=[page("xii", "2025-2026"), CCO12, DIMAR12]),
]

# ---- Estaciones con coordenada publicada (transcritas de las tablas de los informes)
T1 = """1|17/01/2015 22:20|63 59 16.26|61 45 3.18;2|17/01/2015 18:56|64 02 41.34|61 33 26.70;3|17/01/2015 14:00|64 05 35.91|61 23 14.74;4|17/01/2015 9:00|64 08 59.47|61 10 32.11;5|18/01/2015 19:47|64 31 49.09|62 47 4.44;6|18/01/2015 11:09|64 32 8.29|62 47 12.72;7|18/01/2015 9:34|64 32 6.08|62 47 8.74;8|19/01/2015 20:11|64 31 59.65|62 45 29.95;9|19/01/2015 16:02|64 31 35.89|62 47 17.44;10|19/01/2015 10:52|64 31 49.73|62 47 40.26;11|19/01/2015 8:08|64 32 1.06|62 47 39.52;12|20/01/2015 20:42|64 34 13.86|62 41 0.27;13|20/01/2015 17:02|64 33 43.08|62 39 59.16;14|20/01/2015 14:02|64 33 25.89|62 39 11.64;15|20/01/2015 10:02|64 32 32.72|62 39 2.64;16|21/01/2015 8:09|64 36 24.89|62 36 39.84;17|21/01/2015 17:24|64 36 22.66|62 36 49.87;18|22/01/2015 14:42|64 35 56.92|62 38 6.24;19|22/01/2015 11:25|64 35 58.26|62 38 3.66;20|22/01/2015 9:33|64 36 1.18|62 37 59.29"""
T2 = """BAT1|23/01/2015 11:16|-62.94275367|-64.75321389;BAT2|24/01/2015 20:29|-62.96345653|-64.76135906;BAT3|25/01/2015 10:12|-62.97535747|-64.73634978;BAT4|25/01/2015 15:03|-62.98280558|-64.68619664;BAT5|25/01/2015 17:44|-62.98297872|-64.68647442;BAT6|26/01/2015 15:03|-62.83453575|-64.66780897;BAT7|27/01/2015 10:05|-62.71776103|-64.59624208;BAT8|27/01/2015 18:30|-62.73259542|-64.58626539;BAT9|28/01/2015 12:24|-62.74162578|-64.51836286;BAT10|28/01/2015 18:00|-62.79965311|-64.51705342;BAT11|29/01/2015 11:41|-62.15362103|-64.61426822;BAT12|29/01/2015 16:49|-62.14440503|-64.64394847;BAT13|30/01/2015 14:33|-62.82146228|-64.64642106;BAT14|30/01/2015 23:33|-62.87108269|-64.645096;BAT15|31/01/2015 8:44|-62.52392697|-64.54815792;BAT16|31/01/2015 14:17|-62.89153436|-64.63674447;BAT17|31/01/2015 20:23|-62.45961264|-64.51209464;BAT18|01/02/2015 10:04|-62.80338106|-64.61765914;BAT19|04/02/2015 12:13|-64.43363889|-61.67780556;BAT20|05/02/2015 8:46|-61.2675|-64.06833333"""
T3 = """Duarte 1|17/01/2015 12:14|-60.9247|-64.2016;Duarte 2|05/02/2015 12:00|-60.92268333|-64.20511667;Duarte 3|05/02/2015 12:21|-60.90905|-64.20461667;Duarte 4|05/02/2015 13:20|-60.94101667|-64.2061;Duarte 5|05/02/2015 13:57|-60.9788|-64.20855;Duarte 6|05/02/2015 14:15|-61.01648333|-64.21041667;Duarte 7|05/02/2015 12:46|-61.055|-64.212;Eckener 1|18/01/2015 13:51|-61.5684|-64.43223333;Eckener 2|18/01/2015 14:21|-61.59228333|-64.42131667;Eckener 3|18/01/2015 14:47|-61.62193333|-64.4119;Eckener 4|18/01/2015 15:55|-61.65056667|-64.4008;Frei 1|04/02/2015 10:22|-61.63825|-64.50036667;Frei 2|04/02/2015 10:47|-61.58205|-64.51065;Frei 3|04/02/2015 11:05|-61.54133333|-64.51866667;Frei 4|04/02/2015 11:30|-61.52178333|-64.52236667;Frei 5|04/02/2015 11:52|-61.50723333|-64.5245;Frei 6|04/02/2015 12:40|-61.49185|-64.52728333;Paraíso 1|21/01/2015 9:44|-62.91013333|-64.93496667;Paraíso 2|21/01/2015 12:38|-62.88596667|-64.87996667;Paraíso 3|21/01/2015 13:37|-62.87988333|-64.86021667;Wilhelmina 1|29/01/2015 12:01|-62.05346667|-64.722;Wilhelmina 2|29/01/2015 13:18|-62.06638333|-64.70033333;Wilhelmina 3|29/01/2015 14:00|-62.07865|-64.68561667;Wilhelmina 4|29/01/2015 15:04|-62.0873|-64.66941667;Wilhelmina 5|29/01/2015 15:41|-62.12618333|-64.65076667"""
T5 = """G01_B|26/12/2018|-63.938|-60.772;G02_B|27/12/2018|-63.956|-61.703;G03_B|29/12/2018|-64.041|-61.543;G04_B|29/12/2018|-64.074|-61.189;G05_B|30/12/2018|-64.279|-61.832;G06_B|30/12/2018|-64.274|-61.832;G07_B|28/12/2018|-64.256|-61.948;G08_B|28/12/2018|-64.454|-61.8;G09_B|31/12/2018|-64.468|-61.927;G10_B|31/12/2018|-64.419|-62.186;G11_B|02/01/2019|-64.583|-62.257;G12_B|02/01/2019|-64.564|-62.592;G14_B|03/01/2019|-64.654|-62.851;G16_B|03/01/2019|-64.768|-62.856;G18_B|04/01/2019|-64.871|-63.189;G19_B|04/01/2019|-64.945|-63.299;NYU1|04/01/2019|-63.14|-65.09;NYU2|04/01/2019|-63.2|-65.05;NYU3|04/01/2019|-63.28|-65.03;NYU4|04/01/2019|-63.37|-65;NYU5|04/01/2019|-63.46|-64.99;NYU6|04/01/2019|-63.55|-64.97;NYU7|04/01/2019|-63.64|-64.95;NYU8|04/01/2019|-63.71|-64.9;NYU9|04/01/2019|-63.79|-64.86;NYU10|04/01/2019|-63.89|-64.85;NYU11|03/01/2019|-62.55|-64.86;NYU12|03/01/2019|-62.59|-64.85;NYU13|03/01/2019|-62.64|-64.83;NYU14|03/01/2019|-62.68|-64.8;NYU15|03/01/2019|-62.73|-64.78;NYU16|03/01/2019|-62.79|-64.76;NYU17|03/01/2019|-62.83|-64.75;NYU18|03/01/2019|-62.87|-64.71;NYU19|03/01/2019|-62.93|-64.69;NYU20|03/01/2019|-62.99|-64.67;NYU25|27/12/2018|-61.83|-64.4;NYU26|27/12/2018|-61.89|-64.36;NYU27|27/12/2018|-61.9|-64.3;NYU28|27/12/2018|-61.89|-64.23;NYU29|27/12/2018|-61.88|-64.17"""
SWAPPED = []


def stations(table):
    out = []
    for row in re.split(r"[;\n]+", table):
        name, when, a, b = row.split("|"); num = lambda s: -sum(float(x) / 60 ** i for i, x in enumerate(s.split())) if " " in s else float(s)
        a, b = num(a), num(b); inside = lambda la, lo: -65.4 < la < -63.7 and -65.5 < lo < -60.5
        # Dos tablas traen latitud y longitud en columnas cambiadas. Solo una lectura cae en el estrecho de Gerlache.
        if inside(a, b) == inside(b, a):  # ambas caben: se lee como el resto de su serie
            first, other = (a, b), (b, a)
        else:
            first, other = ((a, b), None) if inside(a, b) else ((b, a), None)
        d, *h = when.split(); day, month, year = map(int, d.split("/")); hour, minute = map(int, (h[0] if h else "12:00").split(":"))
        out.append({"name": name, "time": dt.datetime(year, month, day, hour, minute).isoformat(timespec="minutes"), "time_known": bool(h), "ll": first, "other": other, "printed": (a, b)})
    series = lambda s: re.match(r"[^\d_]*", s["name"]).group()
    for s in out:
        if s["other"]:
            mates = {t["ll"] != t["printed"] for t in out if series(t) == series(s) and not t["other"]}; assert len(mates) == 1, s
            s["ll"] = s["printed"][::-1] if mates.pop() else s["printed"]
    return out


fine = json.loads((HERE / "raw/ibcso_norte.json").read_text()); import gzip
fz = np.frombuffer(gzip.decompress((HERE / "raw/ibcso_norte.i16.gz").read_bytes()), "<i2").reshape(fine["rows"], fine["cols"]); to_xy = Transformer.from_crs(4326, 3031, always_xy=True); to_ll = Transformer.from_crs(3031, 4326, always_xy=True)
to_ibcso = Transformer.from_crs(4326, 9354, always_xy=True)
def depth(la, lo):
    x, y = to_ibcso.transform(lo, la); i, j = int((x - fine["x0"]) / 500), int((fine["y0"] - y) / 500); return int(fz[max(0, j - 1):j + 2, max(0, i - 1):i + 2].min()) if 0 <= i < fine["cols"] and 0 <= j < fine["rows"] else 9999
for e in E: e["stations"] = []
for eid, table in (("1", T1), ("1", T2), ("1", T3), ("5", T5)):
    e = next(x for x in E if x["id"] == eid)
    for s in stations(table):
        la, lo = s["ll"]
        z = depth(la, lo); swapped = (la, lo) != s["printed"] and table is not T3  # T3 imprime longitud primero y lo rotula así
        e["stations"].append({"name": s["name"], "time": s["time"], "time_known": s["time_known"], "lat": round(la, 5), "lon": round(lo, 5), "depth_m": z if z < 0 else None, **({"columns_swapped": True} if swapped else {})})
for e in E:
    e["stations"].sort(key=lambda s: s["time"])
    if e["stations"]: print(e["id"], len(e["stations"]), "estaciones,", sum(s["depth_m"] is None for s in e["stations"]), "sobre tierra o hielo en IBCSO,", sum("columns_swapped" in s for s in e["stations"]), "con columnas cambiadas; hondo", min(s["depth_m"] or 0 for s in e["stations"]))

# ---- Viento ERA5 de las fechas reales
S, M, VOID, EPOCH = 12, 28, -32768, dt.datetime(1900, 1, 1); cache = HERE / ".era5"; cache.mkdir(exist_ok=True); codec = numcodecs.Blosc()
def era(var, t):
    h = int((t - EPOCH).total_seconds() // 3600); f = cache / f"{var[:5]}_{h}.npy"
    if not f.exists():
        raw = urllib.request.urlopen(f"{ERA}/{var}/{h}.0.0", timeout=90).read(); np.save(f, np.frombuffer(codec.decode(raw), "<f4").reshape(721, 1440)[560:].copy())
    return np.load(f)
TWELVE = dict(id="todas", region="norte", window=["2015-01-17", "2026-02-17"]); TWELVE["at"] = [(lambda a, b: a + (b - a) / 2)(*(dt.datetime.fromisoformat(d) + dt.timedelta(hours=12) for d in e["window"])) for e in E]
for e in [*E, TWELVE]:
    r = json.loads((HERE / "data" / f"{e['region']}.json").read_text()); cx, cy = to_xy.transform(*r["center"]); ax = ((np.arange(M) + .5) / M * 2 - 1) * r["half_km"] * 1000; X, Y = np.meshgrid(cx + ax, cy - ax); LO, LA = to_ll.transform(X, Y); a = np.radians(LO)
    t0, t1 = (dt.datetime.fromisoformat(d) + dt.timedelta(hours=12) for d in e["window"]); e["wind"] = []; peak = 0
    for k in range(S):
        t = e["at"][k] if "at" in e else t0 + (t1 - t0) * k / (S - 1); t = t.replace(hour=12, minute=0, second=0); u, v = era("10m_u_component_of_wind", t), era("10m_v_component_of_wind", t)
        fi, fj = (90 - LA) * 4 - 560, (LO % 360) * 4; i, j = np.minimum(np.floor(fi).astype(int), 159), np.floor(fj).astype(int) % 1440; p, q = fi - i, fj - np.floor(fj)
        bil = lambda g: (g[i, j] * (1 - p) + g[i + 1, j] * p) * (1 - q) + (g[i, (j + 1) % 1440] * (1 - p) + g[i + 1, (j + 1) % 1440] * p) * q
        u, v = bil(u), bil(v); w = np.hypot(u, v); assert np.isfinite(w).all() and w.max() < 60; peak = max(peak, float(w.max()))
        pack = lambda g: base64.b64encode(np.round(g * 100).astype("<i2").tobytes()).decode()
        e["wind"].append({"time": t.strftime("%Y-%m-%dT%H:%MZ"), "mean_ms": round(float(w.mean()), 1), "max_ms": round(float(w.max()), 1), "wu": pack(u * np.cos(a) + v * np.sin(a)), "wv": pack(-u * np.sin(a) + v * np.cos(a))})
    print(e["id"], e.get("name", "un día por expedición"), "viento medio", [w["mean_ms"] for w in e["wind"]], "máx", round(peak, 1))
pubs = json.loads((HERE / "raw/publicaciones.json").read_text(encoding="utf8"))
doc = {"program": "Programa Antártico Colombiano (Comisión Colombiana del Océano)", "consulted": "2026-12-27", "wind_grid": M,
       "wind_source": {"layer": "Viento a 10 m", "source": "ERA5 0,25° (Hersbach et al.; Copernicus C3S), vía ARCO-ERA5 de Google", "license": "Copernicus C3S, atribución", "unit": "m/s", "url": ERA},
       "note": "Las cifras son las que publica la CCO en cada expedición. No suman el total del folleto oficial (104 proyectos, 247 investigadores) porque hay proyectos y personas que repiten.",
       "twelve_wind": TWELVE["wind"], "expeditions": E, "publications": pubs}
(HERE / "data/expeditions.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf8"); print((HERE / "data/expeditions.json").stat().st_size // 1024, "KB", len(pubs), "publicaciones")
