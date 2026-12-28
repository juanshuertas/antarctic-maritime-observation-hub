"""Geopolítica, oceanopolítica y zonas grises del Ojo Polar, solo con textos y cartografía citados.

Una «zona gris» aquí es un lugar donde una pregunta concreta (quién reclama, quién rescata, quién reparte
la pesca, quién mira) tiene más de una respuesta o ninguna. No atribuye intención, ilegalidad ni hostilidad.

  python3 scripts/build_geopolitics_layers.py --shp CARPETA_SHP_QUANTARCTICA --gbif CARPETA_GBIF
"""
import argparse, glob, json, sys, warnings
from pathlib import Path

import numpy as np, shapefile
from pyproj import Transformer
sys.path.insert(0, str(Path(__file__).parent))
from antarctic_claims import CLAIMS

warnings.filterwarnings("ignore")
REPO = Path(__file__).resolve().parents[1]; DATA = REPO / "apps/web/public/data"; OUT = DATA / "verified_layers"
to_ll = Transformer.from_crs(3031, 4326, always_xy=True); READ = "2026-12-27"
ATCM = "https://documents.ats.aq/ATCM48/fr/ATCM48_fr001_e.pdf"; HOST = "https://worldjpn.net/documents/texts/docs/20260521.D1E.html"; PARTIES = "https://www.ats.aq/devAS/Parties?lang=e"
GSARP = "https://denizcilik.uab.gov.tr/uploads/pages/aakkm-mevzuat/global-sar-plan.pdf"; WP40 = "https://repository.kopri.re.kr/bitstream/201206/4949/1/ATCM40_wp040_e.pdf"; AAD = "https://www.antarctica.gov.au/law-and-treaty/the-madrid-protocol/treaty-inspections/"
KRILL, KRILL2 = "https://www.seafoodsource.com/news/ccamlr-again-fails-to-reach-agreement-on-krill-conservation-measures", "https://www.antarcticwildlife.org/news/ccamlr-45-intensified-fishing-pressure-in-critical-wildlife-areas"
MPA26 = "https://africasustainabilitymatters.com/antarctic-marine-protection-talks-end-without-agreement-but-2027-negotiations-offer-a-new-opportunity-to-break-the-deadlock/"
CCAMLR = "https://github.com/ccamlr/data/tree/main/geographical_data"
CONSULTATIVE = ["Argentina", "Australia", "Bélgica", "Brasil", "Bulgaria", "Chile", "China", "Chequia", "Ecuador", "Finlandia", "Francia", "Alemania", "India", "Italia", "Japón", "Corea del Sur", "Países Bajos", "Nueva Zelanda", "Noruega", "Perú", "Polonia", "Rusia", "Sudáfrica", "España", "Suecia", "Ucrania", "Reino Unido", "Estados Unidos", "Uruguay"]
OTHERS = ["Austria", "Bielorrusia", "Canadá", "Colombia", "Costa Rica", "Cuba", "Dinamarca", "Estonia", "Grecia", "Guatemala", "Hungría", "Islandia", "Kazajistán", "Corea del Norte", "Malasia", "Mónaco", "Mongolia", "Pakistán", "Papúa Nueva Guinea", "Portugal", "Rumania", "San Marino", "Arabia Saudita", "Eslovaquia", "Eslovenia", "Suiza", "Türkiye", "Emiratos Árabes Unidos", "Venezuela"]
assert len(CONSULTATIVE) == len(OTHERS) == 29
COUNTRY = {"AR": "Argentina", "CL": "Chile", "GB": "Reino Unido", "NO": "Noruega", "AU": "Australia", "FR": "Francia", "NZ": "Nueva Zelanda"}


def claimants(lon):
    lon = (lon + 180) % 360 - 180
    return [COUNTRY[iso] for _, _, iso, w, e, *_ in CLAIMS if iso and (w <= lon < e if w < e else lon >= w or lon < e)]


# Global SAR Plan (OMI SAR.8/Circ.4), límites que cada país declara. Solo los textos que se pudieron leer.
SAR = [("Argentina", -74, -10, -90, "Ushuaia y Orcadas del Sur: hasta el Polo Sur"), ("Chile", -131, -53, -90, "Al oeste de 53° O, incluido el territorio antártico"), ("Australia", 75, 163, None, "Hasta la costa del continente, entre 75° E y 163° E")]
sar_at = lambda lon: [c for c, w, e, *_ in SAR if w <= lon < e]


def sector(w, e, south=-90, north=-60):
    xs = list(np.arange(w, e, 1.0)) + [e]
    return {"type": "Polygon", "coordinates": [[[round(float(x), 4), north] for x in xs] + [[round(float(x), 4), south] for x in reversed(xs)] + [[w, north]]]}


def write(name, title, features, **meta):
    doc = {"type": "FeatureCollection", "name": name, "title": title, **{k: v for k, v in meta.items() if v}, "retrieved": READ, "records": len(features), "features": features}
    (OUT / f"{name}.geojson").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf8"); print(f"{name:30} {len(features):6} {(OUT / f'{name}.geojson').stat().st_size // 1024} KB")


feature = lambda g, **p: {"type": "Feature", "geometry": g, "properties": {k: v for k, v in p.items() if v not in (None, "", "None")}}
point = lambda lon, lat, **p: feature({"type": "Point", "coordinates": [round(float(lon), 5), round(float(lat), 5)]}, **p)


def thin(ring, tol):
    """Douglas-Peucker en metros: la cartografía de referencia no necesita más detalle que la pantalla."""
    P = np.asarray(ring, float)[:, :2]; keep = np.zeros(len(P), bool); keep[[0, -1]] = True; stack = [(0, len(P) - 1)]
    if np.allclose(P[0], P[-1]) and len(P) > 3:
        k = int(np.argmax(np.hypot(*(P - P[0]).T))); keep[k] = True; stack = [(0, k), (k, len(P) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2: continue
        d = P[b] - P[a]; q = P[a + 1:b] - P[a]; L = np.hypot(*d); dist = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / L if L else np.hypot(*q.T); k = int(np.argmax(dist))
        if dist[k] > tol: m = a + 1 + k; keep[m] = True; stack += [(a, m), (m, b)]
    return P[keep]


def polygons(path, props, tol=800):
    out = []
    for sr in shapefile.Reader(str(path), encodingErrors="replace").iterShapeRecords():
        g = sr.shape; parts = [*g.parts, len(g.points)]; rings = []
        for a, b in zip(parts, parts[1:]):
            r = thin(g.points[a:b], tol)
            if len(r) >= 4: lon, lat = to_ll.transform(r[:, 0], r[:, 1]); rings.append([[round(float(x), 4), round(float(y), 4)] for x, y in zip(lon, lat)])
        if rings: out.append(feature({"type": "MultiLineString" if False else "Polygon", "coordinates": rings}, **props(sr.record.as_dict())))
    return out


def inside(xy, path, tol=0):
    """Máscara de puntos (metros polares) dentro de cada polígono de un shapefile."""
    res = {}
    for sr in shapefile.Reader(str(path), encodingErrors="replace").iterShapeRecords():
        g = sr.shape; parts = [*g.parts, len(g.points)]; hit = np.zeros(len(xy), bool)
        for a, b in zip(parts, parts[1:]):
            P = thin(g.points[a:b], 2000); x, y = xy.T
            for (x1, y1), (x2, y2) in zip(P, P[1:]):
                c = (y1 > y) != (y2 > y)
                if c.any(): hit ^= c & (x < (x2 - x1) * (y - y1) / (y2 - y1 if y2 != y1 else 1) + x1)
        res[sr.record.as_dict()["LongLabel"]] = hit
    return res


def main():
    ap = argparse.ArgumentParser(description=__doc__); ap.add_argument("--shp", type=Path, required=True); ap.add_argument("--gbif", type=Path, required=True); a = ap.parse_args()
    # 1 · Reclamaciones: donde se superponen o no hay ninguna
    edges = sorted({-180.0, 180.0, *(float(x) for c in CLAIMS for x in (c[3], c[4]))}); bands = []
    for w, e in zip(edges, edges[1:]):
        who = claimants((w + e) / 2)
        if len(who) != 1: bands.append(feature(sector(w, e), nombre=" · ".join(who) if who else "Sin reclamación", paises=len(who), lectura="Reclamaciones superpuestas. El artículo IV las mantiene congeladas." if who else "Ningún país ha reclamado este sector.", desde_grados=round(w, 2), hasta_grados=round(e, 2)))
    write("claims_overlap", "Reclamaciones superpuestas y sector sin reclamar", bands, source="Instrumentos legales de cada país (scripts/antarctic_claims.py)", reference="https://www.ats.aq/e/antarctictreaty.html", note="Mostrar una reclamación no implica reconocerla. El artículo IV del Tratado Antártico las mantiene congeladas.")
    # 2 · Búsqueda y rescate
    s = [feature(sector(w, e, so or -67.5), nombre=f"Búsqueda y rescate: {c}", pais=c, texto=t, **({"dibujo": "El límite sur es la costa; aquí se dibuja hasta 67,5° S."} if so is None else {})) for c, w, e, so, t in SAR]
    s.append(feature(sector(-74, -53), nombre="Dos países declaran el rescate aquí: Argentina y Chile", pais="Argentina y Chile", texto="Los dos textos publicados cubren este sector. Superposición calculada por OLEA; el documento no la menciona."))
    write("sar_regions_imo", "Búsqueda y rescate marítimo según el plan mundial de la OMI", s, source="OMI, Global SAR Plan, SAR.8/Circ.4 (2012)", reference=GSARP, note="No es una guía de emergencia. Faltan Nueva Zelanda y Sudáfrica: sus textos no se pudieron leer. En una emergencia usa los canales oficiales.")
    # 3 · Pesca y conservación
    K = {"48.1", "48.2", "48.3", "48.4"}
    def area(p):
        k = p["LongLabel"]; return dict(nombre=p["Name"], subarea=k, creada=str(p["StartDate"]), **({"kril": "Límite conjunto de 620.000 t para las subáreas 48.1 a 48.4. El reparto por subárea (Medida 51-07) venció en 2024 y no se renovó en 2024, 2025 ni 2026.", "source_url": KRILL} if k in K else {}))
    write("ccamlr_statistical_areas", "Subáreas y divisiones de la CCRVMA", polygons(a.shp / "CCAMLR_StatisticalAreas.shp", area), source="CCRVMA (GIS) y FAO, vía Quantarctica 4", reference=CCAMLR)
    write("ccamlr_krill_units", "Unidades de manejo del kril (SSMU)", polygons(a.shp / "CCAMLR_SmallScaleManagementUnits.shp", lambda p: dict(nombre=p["Name"], unidad=p["ShortLabel"], creada=str(p["StartDate"]), nota="Unidad definida en 2002 para repartir la captura de kril.")), source="CCRVMA (GIS), vía Quantarctica 4", reference=CCAMLR + "/ssmu")
    write("krill_voluntary_closures", "Cierres voluntarios de la pesca de kril", polygons(a.shp / "ARK_VoluntaryRestrictedZones2021_QA.shp", lambda p: dict(nombre=str(p["name"]).replace("_", " "), subarea=str(p["Subarea"]), tipo="estacional" if p["type"] == "seasonal" else p["type"], radio_km=p["Radius_km"], area_km2=round(p["Area_km2"]), actualizado=str(p["Updated"]), alcance="Compromiso de las empresas de ARK; no obliga a los demás.")), source="ARK, 2021, vía Quantarctica 4", reference="https://doi.org/10.5281/zenodo.11508624")
    vme = [point(p["Longitude"], p["Latitude"], nombre=f"Zona de riesgo {p['Identifier']}", tipo="riesgo", subarea=str(p["CCAMLR Sub"]), profundidad_m=p["Depth(m)"], unidades_indicadoras=p["VME-indica"], nota="Cerrada a la pesca de fondo a 1 milla náutica (MC 22-07).") for p in (r.as_dict() for r in shapefile.Reader(str(a.shp / "CCAMLR_RiskAreas.shp"), encodingErrors="replace").iterRecords())]
    vme += [point(p["Longitud_2"], p["Latitude a"], nombre=str(p["VME Name"]) or p["Identifier"], tipo="registrado", subarea=str(p["CCAMLR Sub"]), profundidad_m=p["Depth star"], notificado=str(p["Notificati"])) for p in (r.as_dict() for r in shapefile.Reader(str(a.shp / "CCAMLR_VulnerableMarineEcosystem.shp"), encodingErrors="replace").iterRecords()) if p["Latitude a"] and p["Longitud_2"]]
    write("ccamlr_vme", "Ecosistemas marinos vulnerables", vme, source="Registro VME de la CCRVMA, vía Quantarctica 4", reference="https://www.ccamlr.org/en/document/data/ccamlr-vme-registry")
    write("historic_sites_monuments", "Sitios y monumentos históricos", [point(p["Y"], p["X"], nombre=p["NAME"], numero=p["HSM Number"], propuesto_por=p["Proposing"], a_cargo_de=p["Managing C"], tipo=p["TYPE"], descripcion=p["DESCRIPTIO"]) for p in (r.as_dict() for r in shapefile.Reader(str(a.shp / "ATS_APA_HistoricSitesMonuments.shp"), encodingErrors="replace").iterRecords())], source="Secretaría del Tratado Antártico, dic 2024, vía Quantarctica 4", reference="https://www.ats.aq/devph/en/apa-database/search")
    # 4 · Presencia e inspecciones
    bases = json.loads((DATA / "bases_antarticas_olea.geojson").read_text(encoding="utf8"))["features"]; names = {b["properties"]["base"]: b for b in bases}
    presence, unknown = [], set()
    for b in bases:
        p = b["properties"]; lon, lat = b["geometry"]["coordinates"][:2]; who = [c.strip() for c in str(p["pais"]).replace(" y ", ",").replace("/", ",").split(",")]; bad = [c for c in who if c not in CONSULTATIVE + OTHERS]; unknown |= set(bad)
        presence.append(point(lon, lat, nombre=p["base"], pais=p["pais"], parte="Consultiva" if any(c in CONSULTATIVE for c in who) else "No consultiva", voto="Vota en las decisiones del Tratado" if any(c in CONSULTATIVE for c in who) else "Voz, sin voto", reclaman=" · ".join(claimants(lon)) or "Sin reclamación", temporada=p.get("temporada"), estado=p.get("estado")))
    print("países sin clasificar:", unknown or "ninguno"); assert not unknown
    write("treaty_presence", "Bases según el estatus de su país en el Tratado", presence, source="COMNAP (2017) y lista de Partes del Tratado Antártico (dic 2026)", reference=PARTIES)
    I = [("Dumont d’Urville", "2023-12", "Australia", AAD), ("Belgrano II", "1982", None, WP40), ("Fossil Bluff", "1992", None, WP40), ("Mirny", "1994", None, WP40), ("Orcadas", "1994", None, WP40), ("Signy", "1994", None, WP40), ("Bharati", "2012", "Estados Unidos y Rusia", WP40), ("Zhongshan", "2012", "Estados Unidos y Rusia", WP40), ("Cámara", "2014", "Reino Unido y Chequia", WP40), ("Syowa", "2010-01", "Australia", AAD), ("Vostok", "2011-01", "Australia", AAD), ("Amundsen-Scott South Pole", "2016-12", "Australia", AAD), ("Jang Bogo", "2020-01", "Australia", AAD), ("Gondwana", "2020-01", "Australia", AAD), ("Taishan", "2020-01", "Australia", AAD), ("Molodezhnaya", "2020-01", "Australia", AAD)]
    NEVER = ["Asuka", "Dome Fuji", "Guillermo Mann", "Kohnen", "Kunlun", "Law-Racovita-Negoita", "Machu Picchu", "Matienzo", "Melchior", "Mizuho", "Primavera", "Progress", "Ripamonti"]
    plain = lambda s: "".join(c for c in __import__("unicodedata").normalize("NFD", s.lower()) if c.isalpha()); index = {plain(n): n for n in names}
    find = lambda n: index.get(plain(n)) or next((v for k, v in index.items() if len(plain(n)) > 5 and (plain(n) in k or k in plain(n) and len(k) > 5)), None)
    ins, lost = [], []
    for n, when, who, url in I + [(n, None, None, WP40) for n in NEVER]:
        k = find(n)
        if not k: lost.append(n); continue
        lon, lat = names[k]["geometry"]["coordinates"][:2]; ins.append(point(lon, lat, nombre=k, pais=names[k]["properties"]["pais"], ultima_inspeccion=when or "ninguna hasta 2017", inspector=who, lectura="Última inspección que aparece en las fuentes leídas. Puede haber otra posterior.", source_url=url))
    print("sin ubicar:", lost)
    write("treaty_inspections", "Inspecciones del artículo VII", ins, source="ATCM XL, WP 40 (2017) y División Antártica Australiana", reference="https://www.ats.aq/devAS/Ats/InspectionsDatabase?lang=e", note="Lista incompleta: la base de datos de la Secretaría no se pudo leer. En enero de 2026 Estados Unidos inspeccionó estaciones de Australia, China, India y Rusia; el comunicado no dice cuáles.")
    # 5 · Zonas grises: rejilla de preguntas
    to_xy = Transformer.from_crs(4326, 3031, always_xy=True); radar = [(min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r), f["properties"]["weeks"] == 0) for f in json.loads((DATA / "science/radar_coverage_peninsula.geojson").read_text(encoding="utf8"))["features"] for r in [f["geometry"]["coordinates"][0]]]
    def evaluate(dlon, dlat, k=4):
        """Por celda: subárea que más la ocupa, si hay área protegida y fracción medida que quedó sin radar. Se prueban k × k puntos: una celda con costa no depende de su centro."""
        lons, lats = np.arange(-180 + dlon / 2, 180, dlon), np.arange(-90 + dlat / 2, -60, dlat); LO, LA = (v.ravel() for v in np.meshgrid(lons, lats)); off = (np.arange(k) + .5) / k - .5
        X, Y = (LO[:, None, None] + off[None, :, None] * dlon + np.zeros((1, 1, k))).reshape(-1), (LA[:, None, None] + off[None, None, :] * dlat + np.zeros((1, k, 1))).reshape(-1); xy = np.column_stack(to_xy.transform(X, Y)); fold = lambda m: m.reshape(len(LO), -1).sum(1)
        areas = {n: fold(m) for n, m in inside(xy, a.shp / "CCAMLR_StatisticalAreas.shp").items()}; names = sorted(areas); M = np.array([areas[n] for n in names]); best = np.where(M.max(0) > 0, M.argmax(0), -1); protected = fold(np.any(list(inside(xy, a.shp / "CCAMLR_MarineProtectedAreas.shp").values()), axis=0))
        seen, dark = np.zeros(len(LO)), np.zeros(len(LO))
        for x0, x1, y0, y1, never in radar:
            w = np.clip(np.minimum(x1, LO + dlon / 2) - np.maximum(x0, LO - dlon / 2), 0, None) * np.clip(np.minimum(y1, LA + dlat / 2) - np.maximum(y0, LA - dlat / 2), 0, None); seen += w; dark += w * never
        known = seen > .15 * dlon * dlat; return lons, LO, LA, names, best, protected > M.max(0) / 2, [float(dark[i] / seen[i]) if known[i] else None for i in range(len(LO))]
    _, LO, LA, codes, best, mpa, dark = evaluate(2.0, 1.0); cells = []
    for lon, lat, n, prot, blind in zip(LO, LA, best, mpa, dark):
        c, r, s = claimants(lon), sar_at(lon), codes[n] if n >= 0 else None
        q = {"quien_reclama": len(c) != 1, "quien_rescata": (len(r) > 1) if r else None, "quien_reparte_el_kril": False if prot else True if s in K else None, "quien_mira": blind > .5 if blind is not None else None}
        say = {True: "sin una sola respuesta", False: "una respuesta", None: "sin evaluar"}; n = sum(v is True for v in q.values())
        if n: cells.append(point(lon, lat, abiertas=n, evaluadas=sum(v is not None for v in q.values()), **{x: say[v] for x, v in q.items()}, reclaman=" · ".join(c) or "nadie", rescate_declarado=" · ".join(r) or None, subarea=s))
    lons, _, _, codes, best, mpa, dark = evaluate(1.0, .5); grid = [[int(n), int(p), None if d is None else round(d, 2)] for n, p, d in zip(best, mpa, dark)]
    write("grey_zones_open_questions", "Zonas grises: preguntas sin una sola respuesta", cells, source="Cálculo OLEA sobre reclamaciones, Global SAR Plan, CCRVMA y Sentinel-1", method="Suma de cuatro preguntas por celda de 2° × 1°: quién reclama, quién rescata, quién reparte el kril y quién mira (más de la mitad de la celda sin paso de radar en 2023-24). Lo que no se pudo evaluar no suma.", note="Mide ambigüedad jurídica y de observación. No señala actividad ilegal, militar ni hostil.")
    # 6 · Expediciones colombianas
    exp = json.loads((REPO / "art/splats4d/data/expeditions.json").read_text(encoding="utf8"))["expeditions"]; pac = []
    for e in exp:
        base = dict(expedicion=e["name"], temporada=e["season"], buque=e["ship"], proyectos=e["projects"], investigadores=e["researchers"], obra=e["id"])
        pac += [point(s["lon"], s["lat"], nombre=f"{e['name']} · estación {s['name']}", tipo="estación", fecha_local=s["time"] if s["time_known"] else s["time"][:10], profundidad_ibcso_m=s["depth_m"], **base, **({"correccion": "El informe trae latitud y longitud invertidas."} if s.get("columns_swapped") else {}), source_url=e["sources"][-1]) for s in e["stations"]]
        if not e["stations"]: pac += [point(p["lon"], p["lat"], nombre=f"{e['name']} · {p['name']}", tipo="lugar", posicion=p["position"], proyectos_aqui=p["projects"], **base, source_url=e["sources"][0]) for p in e["places"]]
    write("colombia_expeditions", "Expediciones Antárticas de Colombia", pac, source="Comisión Colombiana del Océano y CIOH/DIMAR", reference="https://pac.cco.gov.co/expediciones/", note="Estaciones con coordenada publicada (I y V) y lugares nombrados en las demás.")
    # 7 · Flora terrestre
    G = {"musgos": "Musgo", "liquenes": "Liquen", "hepaticas": "Hepática", "deschampsia": "Pasto antártico", "colobanthus": "Clavel antártico"}; flora, had = [], set()
    for f in sorted(glob.glob(str(a.gbif / "gbif_occ_*.json"))):
        kind = G[Path(f).name.split("_")[2]]
        for r in json.loads(Path(f).read_text(encoding="utf8"))["results"]:
            la, lo, sp, lic = r.get("decimalLatitude"), r.get("decimalLongitude"), r.get("species"), r.get("license") or ""
            if la is None or la > -60 or not sp or "creativecommons" not in lic: continue
            key = (sp, round(la, 2), round(lo, 2))
            if key in had: continue
            had.add(key); flora.append(point(lo, la, nombre=sp, grupo=kind, fecha=(r.get("eventDate") or "")[:10], licencia="CC0" if "zero" in lic else "CC BY-NC 4.0" if "by-nc" in lic else "CC BY 4.0", source_url=f"https://www.gbif.org/occurrence/{r['key']}"))
    write("terrestrial_flora_gbif", "Musgos, líquenes y plantas", flora, source="GBIF, consulta de dic 2026", license="CC0, CC BY o CC BY-NC, indicada en cada registro", note="Muestra de los registros más recientes por grupo, sin repetir especie y lugar. No es un censo.")
    # 8 · Ficha jurídica del punto y panorama
    facts = [
        dict(es="58 países son Parte del Tratado: 29 votan (consultivas) y 29 no.", en="58 countries are Party to the Treaty: 29 vote (consultative) and 29 do not.", url=PARTIES, source="Secretaría del Tratado Antártico"),
        dict(es="Colombia pidió ser Parte Consultiva: solicitud fechada el 10 oct 2025 y entregada el 18 dic 2025. Sigue como no consultiva.", en="Colombia asked to become a Consultative Party: request dated 10 Oct 2025, submitted 18 Dec 2025. It remains non-consultative.", url=ATCM, source="Informe final ATCM 48, párr. 23"),
        dict(es="En Hiroshima (mayo de 2026) no hubo consenso sobre las solicitudes de Canadá y Bielorrusia.", en="In Hiroshima (May 2026) there was no consensus on the requests of Canada and Belarus.", url=HOST, source="Comunicado del país anfitrión, ATCM 48"),
        dict(es="El reparto de la pesca de kril por subáreas venció en 2024. En 2026 la CCRVMA tampoco acordó salvaguardas ni nuevas áreas protegidas.", en="The split of the krill catch by subarea lapsed in 2024. In 2026 CCAMLR again agreed no safeguards and no new protected areas.", url=KRILL, source="SeafoodSource, nov 2026"),
        dict(es="Siguen sin aprobarse las áreas marinas protegidas del Dominio 1 (Península), la Antártida Oriental y el mar de Weddell.", en="Marine protected areas for Domain 1 (Peninsula), East Antarctica and the Weddell Sea remain unapproved.", url=MPA26, source="Africa Sustainability Matters, 2 nov 2026"),
        dict(es="Estados Unidos inspeccionó en enero de 2026 estaciones de Australia, China, India y Rusia.", en="In January 2026 the United States inspected stations of Australia, China, India and Russia.", url=HOST, source="Comunicado del país anfitrión, ATCM 48"),
    ]
    (DATA / "science/polar_governance.json").write_text(json.dumps({"kind": "referencia y cálculo", "retrieved": READ, "facts": facts, "consultative": CONSULTATIVE, "non_consultative": OTHERS, "claims": [[c[3], c[4], COUNTRY[c[2]]] for c in CLAIMS if c[2]], "sar": [[w, e, c] for c, w, e, *_ in SAR], "sar_source": GSARP, "krill": sorted(K), "krill_source": KRILL, "grid": {"lon0": -180, "lat0": -90, "dlon": 1, "dlat": .5, "cols": len(lons), "codes": codes, "cells": grid}}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    main()
