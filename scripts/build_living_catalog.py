"""Catálogo del Ojo Polar: qué hay en el repositorio, de dónde sale y cómo se dibuja.

Lee cada archivo real (no la documentación) y calcula de él registros, rango, bytes y SHA-256. Falla
si un GeoJSON de web/, science/, heatmaps/ o verified_layers/ no está declarado aquí: ningún dato
puede quedar oculto por olvido.

  pnpm assets:web && python3 scripts/build_living_catalog.py
"""
import hashlib, json, math, statistics
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "apps/web/public/data"
OUT = DATA / "science/living_catalog.json"
W, V, S, H = "web/geojson/", "verified_layers/", "science/", "heatmaps/"
OBS, ANA, MOD, CEN, REF, CAL = "observación", "análisis fijo", "modelo", "censo", "referencia", "cálculo"
QA = "Quantarctica 4 (NPI/SCAR)"

L = []
def add(id, group, es, en, file, kind, how, **k):
    L.append({"id": id, "group": group, "es": es, "en": en, "file": file, "kind": kind, "how": how, **k})

# --- En movimiento (el visor las dibuja con su propio motor)
add("currents", "live", "Corrientes", "Currents", S + "polar_smoc_currents.json", "trazador modelado", "tracer", source="NOAA CoastWatch (altimetría) y NOAA OISST; cerca del hielo, MeteoFrance SMOC vía Open-Meteo", license="Dominio público (NOAA) y CC BY 4.0", unit="m/s", resolution="25 km; 50 km cerca del hielo", dup=[S + "polar_fluid.bin", S + "polar_fluid.json"], note="La altimetría mide la corriente geostrófica: no incluye marea ni oleaje.")
add("wind", "live", "Viento, trazadores", "Wind, tracers", S + "olea_gfs_20261218T1200Z.json", "trazador modelado", "tracer", source="NOAA GFS 1°, archivado", time="2026-12-18T12:00:00Z", unit="m/s", resolution="1°")
add("wind_arrows", "live", "Viento, flechas", "Wind, arrows", S + "olea_gfs_20261218T1200Z.json", ANA, "arrow", source="NOAA GFS 1°, archivado", time="2026-12-18T12:00:00Z", unit="m/s", resolution="1°")
add("migrations", "live", "Migraciones, 17 especies", "Migrations, 17 species", S + "multispecies_migrations.json", OBS, "animals", color="#fb7185", source="RAATD (Ropert-Coudert et al. 2020)", reference="https://zenodo.org/records/3722948", note="Recorridos reales de varios años reunidos en un solo ciclo anual.")
add("satellites", "live", "Satélites", "Satellites", "live/satellites_tle.json", CAL, "satellites", glyph="satellite", color="#facc15", live=True, source="CelesTrak · SGP4", note="Posición calculada, no medida.")
add("vessels", "live", "Barcos (AIS, 24 h)", "Vessels (AIS, 24 h)", "", OBS, "vessels", glyph="ship", color="#ffffff", live=True, source="BarentsWatch · Kystverket (NLOD 2.0) y Open Waters (ODbL 1.0)", note="Últimas 24 horas. Muy pocos receptores al sur de 60° S: que no aparezca un barco no significa que no esté.")
add("aircraft", "live", "Aviones (ADS-B)", "Aircraft (ADS-B)", "", OBS, "vessels", glyph="plane", color="#67e8f9", live=True, source="Colector OLEA (adsb.lol y otros)", note="Muy pocos receptores al sur de 60° S: que no aparezca un avión no significa que no esté.")
add("photos", "live", "Fotos de personas", "People’s photos", S + "people_photos.geojson", OBS, "glyph", glyph="camera", color="#ff7ad9", source="iNaturalist/GBIF y Wikimedia Commons", license="abierta, indicada en cada foto", name="title")
add("radar", "human", "Sin paso de radar, verano 2023–24", "No radar pass, 2023–24 summer", S + "radar_coverage_peninsula.geojson", CAL, "area", color="#ef4444", source="Sentinel-1, vía Google Earth Engine", time="verano 2023-24", only={"weeks": 0})
# --- Océano y hielo
for day in ("20250801", "20250802", "20250804", "20250808"):
    add(f"osi438_{day}", "ice", f"Hielo marino OSI-438 · {int(day[6:])} ago 2025", f"Sea ice OSI-438 · {int(day[6:])} Aug 2025", S + f"polar_osi438_{day}.geojson", ANA, "field",
        value="value", unit="%", ramp="ice", lo=0, hi=100, skip0=True, time=f"{day[:4]}-{day[4:6]}-{day[6:]}T12:00Z", source="EUMETSAT OSI SAF OSI-438", license="CC BY 4.0")
add("ice_edge", "ice", "Borde del hielo, Península", "Ice edge, Peninsula", W + "copernicus_sea_ice_edge.geojson", ANA, "line", color="#e0f2fe", time="2026-11-02", source="Copernicus Marine · OSI SAF", name="etiqueta")
add("ice_median", "ice", "Extensión mediana mensual del hielo", "Median monthly ice extent", W + "median_sea_ice_extents.geojson", REF, "line", color="#7dd3fc", source=QA, name="MONTH")
add("ice_shelves", "ice", "Plataformas de hielo", "Ice shelves", W + "ice_shelves.geojson", REF, "area", color="#bae6fd", source="Natural Earth 1:50m", license="Dominio público", dup=[W + "ice_shelf.geojson", "ne_antarctic_ice.json"], name="featurecla")
add("grounding", "ice", "Línea de apoyo del hielo", "Grounding line", W + "grounding_line.geojson", REF, "line", color="#38bdf8", source=QA)
P = dict(source="Copernicus Marine (CMEMS), análisis físico global", time="2026-11-03")
add("cm_currents", "ocean", "Corriente superficial, Península", "Surface current, Peninsula", W + "copernicus_currents_peninsula.geojson", ANA, "arrow", value="s", bearing="d", unit="m/s", ramp="speed", **P)
add("cm_sst", "ocean", "Temperatura del mar, Península", "Sea temperature, Peninsula", W + "copernicus_sst_peninsula.geojson", ANA, "field", value="t", unit="°C", ramp="thermal", **P)
add("cm_sss", "ocean", "Salinidad, Península", "Salinity, Peninsula", W + "copernicus_sss_peninsula.geojson", ANA, "field", value="p", unit="1e-3", ramp="haline", **P)
add("fronts", "ocean", "Frentes oceánicos", "Ocean fronts", W + "southern_ocean_fronts.geojson", REF, "line", color="#34d399", source=QA, name="NAME")
add("natgeo", "ocean", "Corrientes con nombre", "Named currents", W + "natgeo_ocean_surface_currents.geojson", REF, "line", color="#22d3ee", source="National Geographic MapMaker", name="name")
add("argo", "ocean", "Perfiles Argo 2002–2007", "Argo profiles 2002–2007", W + "argo_floats.geojson", OBS, "glyph", glyph="drop", color="#38bdf8", source="Argo GDAC", name="file", note="Archivo histórico: no es la flota Argo actual.")
add("sealevel", "ocean", "Mareógrafos: anomalía del nivel del mar", "Tide gauges: sea level anomaly", "live/ocean/sea_level_anomalies.geojson", OBS, "glyph", glyph="drop", color="#60a5fa", live=True, source="UHSLC, actualizado por el repositorio", name="name")
add("cameras", "human", "Cámaras de bases", "Station cameras", "live/ocean/cameras.json", OBS, "glyph", glyph="camera", color="#f0f9ff", live=True, source="Operadores de cada base; métricas OLEA", name="name")
add("recent_media", "life", "Fotos abiertas de los últimos días", "Open photos, last days", "live/ocean/open_media.json", OBS, "glyph", glyph="camera", color="#ff7ad9", live=True, source="iNaturalist y otras plataformas abiertas", name="title")
add("social", "life", "Actividad reciente en redes", "Recent social activity", "live/social_pulse.geojson", OBS, "heat", value="publicaciones", log=True, lo=1, hi=300, color="#ff5a1f", live=True, source="iNaturalist, Mastodon y Bluesky, solo conteos", name="lugar", note="Últimos 30 días, con 24 horas de retraso. No muestra personas ni perfiles. En Mastodon y Bluesky el lugar es el que nombra el texto, no la posición de quien escribe.")
add("weather", "air", "Tiempo en bases, modelo", "Weather at stations, model", "live/weather.json", MOD, "glyph", glyph="ring", color="#fef9c3", live=True, source="Open-Meteo", license="CC BY 4.0", name="station")
add("wap", "ocean", "Estaciones de fitoplancton 2023–24", "Phytoplankton stations 2023–24", W + "wap_2024_stations_verified_v3_1.geojson", OBS, "glyph", glyph="drop", color="#a3e635", time="2023-12 / 2024", source="doi 10.25268/bimc.invemar.2026.55.2.1419", name="station_id", dup=["field_observations_spilhaus.geojson"])
add("chla", "ocean", "Clorofila-a, octubre 2026", "Chlorophyll-a, October 2026", V + "phytoplankton_chlorophyll.geojson", OBS, "field", value="chlorophyll_a_mg_m3", unit="mg/m³", ramp="algae", log=True, dup=[W + "phytoplankton_chlorophyll.geojson"])
# --- Atmósfera
for v, es, en, u, r in (("t2m", "Temperatura del aire", "Air temperature", "°C", "thermal"), ("msl", "Presión a nivel del mar", "Sea-level pressure", "hPa", "haline"), ("wind10m", "Viento a 10 m", "10 m wind", "m/s", "speed"),
                        ("swh", "Altura de ola", "Wave height", "m", "speed"), ("sst", "Temperatura del mar", "Sea temperature", "°C", "thermal"), ("sic", "Hielo marino", "Sea ice", "%", "ice")):
    add(f"era5_{v}", "air", f"{es} · ERA5, 21 jun 2026", f"{en} · ERA5, 21 Jun 2026", S + f"polar_era5_{v}.geojson", ANA, "field", value="value", unit=u, ramp=r, skip0=v == "sic", source="ERA5 (Copernicus C3S), vía ARCO-ERA5")
add("gistemp", "air", "Anomalía de temperatura, octubre 2026", "Temperature anomaly, October 2026", V + "climate_anomalies.geojson", ANA, "field", value="anomaly_c", unit="°C", ramp="diverging", lo=-4, hi=4, dup=[W + "climate_anomalies.geojson"])
add("ozone", "air", "Agujero de ozono, 1 dic 2026", "Ozone hole, 1 Dec 2026", V + "antarctic_ozone.geojson", OBS, "area", color="#c084fc", dup=[W + "antarctic_ozone.geojson"], name="name")
add("gpsjam", "air", "Precisión GPS de aeronaves", "Aircraft GPS accuracy", V + "gps_jamming.geojson", OBS, "glyph", glyph="cross", color="#fca5a5", dup=[W + "gps_jamming.geojson"], note="Todas las celdas tienen menos de 10 aeronaves: no permite concluir interferencia.")
# --- Vida
add("penguins", "life", "Colonias de pingüinos", "Penguin colonies", V + "fauna_penguins.geojson", CEN, "glyph", glyph="circle", color="#fde047", photo="scientific_name", name="common_name_es", dup=[W + "fauna_penguins.geojson", W + "penguin_colonies.geojson"])
add("emperor", "life", "Pingüino emperador, censo satelital", "Emperor penguin, satellite census", W + "emperor_penguin_colonies.geojson", CEN, "glyph", glyph="circle", color="#fb923c", size="population", unit="individuos", photo="=Aptenodytes forsteri", source=QA)
for k, es, en, c in (("cetaceans", "Cetáceos", "Cetaceans", "#818cf8"), ("whale_pods", "Grupos de ballenas (≥ 3)", "Whale groups (≥ 3)", "#6366f1"), ("pinnipeds", "Focas y lobos marinos", "Seals", "#f472b6"), ("seabirds", "Aves marinas", "Seabirds", "#e2e8f0"),
                     ("fish", "Peces", "Fish", "#2dd4bf"), ("schools_fish", "Peces en grupo (≥ 50)", "Fish groups (≥ 50)", "#14b8a6"), ("krill", "Krill", "Krill", "#fb7185"), ("krill_swarms", "Krill, densidad alta", "Krill, high density", "#e11d48"), ("benthos", "Fauna del fondo", "Benthos", "#d97706")):
    add(f"obis_{k}", "life", es, en, V + f"fauna_{k}.geojson", OBS, "glyph", glyph="circle", color=c, photo="scientific_name", name="common_name_es", dup=[W + f"fauna_{k}.geojson"] + ([W + "whales.geojson"] if k == "cetaceans" else []))
add("hexacorals", "life", "Corales duros y anémonas", "Hexacorals", W + "antarctic_hexacorals.geojson", OBS, "glyph", glyph="star", color="#ff7f50", photo="scientificName", name="scientificName", source="biodiversity.aq", license="CC BY 4.0")
add("stylasterids", "life", "Corales de encaje", "Lace corals", W + "antarctic_stylasteridae.geojson", OBS, "glyph", glyph="star", color="#f9a8d4", photo="scientificName", name="scientificName", source="biodiversity.aq")
add("seals_meop", "life", "Focas con sensor (MEOP)", "Instrumented seals (MEOP)", W + "seal_distribution.geojson", OBS, "line", color="#f0abfc", source="MEOP-CTD", name="metavar24")
add("icefree", "life", "Biodiversidad en tierra sin hielo", "Ice-free biodiversity records", W + "obis_icefree_antarctica_grid.geojson", OBS, "field", value="records", unit="registros", ramp="algae", log=True, source="ANTABIF / Terauds 2025", license="CC BY 4.0")
add("iba", "life", "Áreas importantes para las aves", "Important bird areas", W + "important_bird_areas.geojson", REF, "glyph", glyph="ring", color="#fef08a", source=QA, name="National N")
# --- Mapas de calor
for k, es, en, val, u in (("all_antarctic_species", "Registros de especies", "Species records", None, "registros"), ("cetaceans", "Ballena jorobada", "Humpback whale", "count", "posiciones/día"), ("krill_density", "Densidad de krill", "Krill density", "density", "ind/m²"),
                          ("microplastics_southern_ocean", "Microplásticos", "Microplastics", "concentration", "piezas/m³"), ("penguin_colonies", "Pingüino emperador", "Emperor penguin", "population", "individuos"),
                          ("seismic_concentration", "Sismos desde 2020", "Earthquakes since 2020", None, "sismos"), ("species_migration", "Migración por mes", "Migration by month", "count", "posiciones/día"),
                          ("polar_presence_pressure", "Presión de presencia humana", "Human presence pressure", "peak_population_250km", "personas a ≤ 250 km"), ("geopolitical_friction", "Superposición de reclamaciones y presencia", "Overlapping claims and presence", "weight", "reclamaciones + países")):
    calc = k in ("polar_presence_pressure", "geopolitical_friction")
    add(f"heat_{k}", "heat", es, en, H + f"{k}_heatmap.json", CAL if calc else OBS, "field" if calc else "heat", value=val, unit=u, ramp="heat", log=val is not None and k != "geopolitical_friction", **({"month": "month"} if k == "species_migration" else {}))
# --- Relieve y geofísica
add("isobaths", "earth", "Isóbatas IBCSO v2", "IBCSO v2 isobaths", S + "ibcso_isobaths_wgs84.geojson", REF, "line", color="#7dd3fc", name="depth_m", unit="m")
add("gravity", "earth", "Anomalía de gravedad", "Gravity anomaly", W + "antgg_gravity_anomaly.geojson", OBS, "field", value="gravity_anomaly_mgal", unit="mGal", ramp="diverging", lo=-150, hi=150, source="AntGG2021 (Scheinert et al.), PANGAEA.971238")
add("bouguer", "earth", "Anomalía de Bouguer", "Bouguer anomaly", W + "antgg_bouguer_anomaly.geojson", OBS, "field", value="bouguer_anomaly_mgal", unit="mGal", ramp="haline", source="AntGG2021 (Scheinert et al.), PANGAEA.971238")
add("magnetic_b", "earth", "Anomalía magnética ADMAP-2B", "Magnetic anomaly ADMAP-2B", W + "admap2b_magnetic_anomaly.geojson", OBS, "field", value="magnetic_anomaly_nt", unit="nT", ramp="diverging", lo=-300, hi=300, source="ADMAP-2, PANGAEA.892723")
add("magnetic_s", "earth", "Anomalía magnética ADMAP-2S", "Magnetic anomaly ADMAP-2S", W + "admap2s_magnetic_anomaly.geojson", OBS, "field", value="magnetic_anomaly_nt", unit="nT", ramp="diverging", lo=-300, hi=300, source="ADMAP-2, PANGAEA.892723")
add("sediment", "earth", "Espesor de sedimento, compilación", "Sediment thickness, compilation", W + "lindeque_sediment_reference.geojson", ANA, "field", value="thickness_m", unit="m", ramp="speed", source="Lindeque et al. 2016, PANGAEA.864906", license="CC BY 3.0")
add("sediment_ml", "earth", "Espesor de sedimento, modelo OLEA", "Sediment thickness, OLEA model", W + "khalifa_sediment_thickness.geojson", MOD, "field", value="predicted_m", unit="m", ramp="speed", source="OLEA · regresión ridge con validación por bloques")
add("sediment_rf", "earth", "Sedimento, modelo exploratorio", "Sediment, exploratory model", W + "khalifa_ml_exploratory_cpu.geojson", MOD, "field", value="predicted_m", unit="m", ramp="speed", source="OLEA · random forest", note="Exploratorio; intervalos muy anchos.")
add("quakes", "earth", "Sismos", "Earthquakes", W + "seismic_events.geojson", OBS, "glyph", glyph="cross", color="#f87171", size="mag", source="USGS", name="place")
add("names", "earth", "Nombres del fondo marino", "Undersea feature names", W + "gebco_undersea_features.geojson", REF, "glyph", glyph="triangle", color="#94a3b8", source="GEBCO Gazetteer (IHO-IOC)", name="name", label=True)
add("name_lines", "earth", "Contornos de rasgos submarinos", "Undersea feature outlines", W + "gebco_undersea_feature_outlines.geojson", REF, "line", color="#64748b", source="GEBCO Gazetteer (IHO-IOC)", name="name")
add("coast", "earth", "Línea de costa", "Coastline", W + "coastline.geojson", REF, "area", color="#f8fafc", source="SCAR ADD, vía " + QA)
add("rock", "earth", "Afloramientos de roca", "Rock outcrops", W + "rock_outcrops.geojson", REF, "area", color="#b45309", source="SCAR ADD, vía " + QA)
# --- Geología y minerales
add("minerals", "geology", "Minerales, nódulos y carbón (muestras)", "Minerals, nodules and coal (samples)", V + "mineral_samples_prr.geojson", OBS, "glyph", glyph="diamond", color="#facc15")
add("geochem", "geology", "Cobre en roca total", "Copper in whole rock", V + "rock_geochemistry_petrochron.geojson", OBS, "glyph", glyph="diamond", ramp="heat", value="cu_ppm", unit="ppm", log=True, color="#fb923c")
add("vents", "geology", "Fuentes hidrotermales", "Hydrothermal vents", V + "hydrothermal_vents_interridge.geojson", OBS, "glyph", glyph="star", color="#ef4444")
add("drilling", "geology", "Perforación científica", "Scientific drilling", V + "scientific_drilling_iodp.geojson", OBS, "glyph", glyph="drill", color="#a78bfa")
add("faults", "geology", "Fallas geológicas", "Geological faults", V + "geological_faults_geomap.geojson", REF, "line", color="#f97316")
add("plates", "geology", "Límites de placas", "Plate boundaries", V + "tectonic_plate_boundaries.geojson", REF, "line", color="#f43f5e")
# --- Infraestructura y presencia
add("bases", "human", "Bases antárticas y cámaras", "Antarctic stations and cameras", "bases_antarticas_olea.geojson", REF, "glyph", glyph="square", color="#fdba74", photo="@stations", source="COMNAP, lista maestra (2024), comparada con Wikidata; cámaras verificadas el 28 dic 2026", time="2024", name="base", dup=[W + "stations.geojson", W + "comnap_stations.geojson"], note="Posiciones calibradas el 28 dic 2026: 5 corregidas y 10 bases agregadas. Una base puede haber cambiado desde entonces.")
add("cables", "human", "Cables submarinos", "Submarine cables", V + "submarine_cables_polar.geojson", REF, "line", color="#2dd4bf", dup=["submarine-cables.json", W + "submarine_cables.geojson", W + "landing_points.geojson"])
add("platforms", "human", "Plataformas costa afuera", "Offshore platforms", V + "offshore_platforms_osm.geojson", REF, "glyph", glyph="rig", color="#fbbf24")
add("coverage", "human", "Sitios con cobertura visual", "Sites with visual coverage", S + "olea_visual_coverage.geojson", REF, "glyph", glyph="square", color="#fcd34d", name="name", source="OLEA · catálogo COMNAP e imágenes abiertas")
add("oldbases", "human", "Bases históricas", "Historic stations", W + "historic_stations.geojson", REF, "glyph", glyph="square", color="#a8a29e", source=QA, name="NAME")
add("routes", "human", "Rutas de exploración 1819–1959", "Exploration routes", W + "historic_routes.geojson", REF, "line", color="#d6d3d1", source=QA, name="Leader")
add("s1", "human", "Escenas Sentinel-1, agosto 2025", "Sentinel-1 scenes, August 2025", S + "polar_sentinel1_footprints.geojson", REF, "area", color="#fda4af", source="ASF DAAC · Copernicus Sentinel", name="name")
add("air_routes", "live", "Rutas aéreas cercanas", "Nearby air routes", V + "air_routes.geojson", REF, "line", color="#a5f3fc", name="name", world=True, source="Flightradar24 (abril de 2026), My Flight Routes y DROMLAN; fuente por ruta en su ficha", time="2026", note="La línea es el arco más corto entre los dos aeropuertos, no la trayectoria volada.")
add("visited", "human", "Sitios visitados por turistas", "Sites visited by tourists", V + "iaato_visited_sites.geojson", CEN, "glyph", glyph="circle", color="#ef7fae", name="nombre")
add("cruises", "human", "Escalas anunciadas de cruceros", "Announced cruise stops", V + "cruise_stops_planned.geojson", REF, "glyph", glyph="ring", color="#ff8a73", name="nombre", time="2026-09-16")
add("orbits", "human", "Trazas de satélites, 18 dic 2026", "Satellite tracks, 18 Dec 2026", S + "olea_orbits_archive_20261218.geojson", CAL, "line", color="#facc15", source="CelesTrak · SGP4", name="name")
# --- Tratado y protección
T = dict(source="CCAMLR GIS")
add("aspa", "law", "Zonas especialmente protegidas (ZAEP)", "Specially protected areas (ASPA)", W + "aspa.geojson", REF, "area", color="#4ade80", source="Secretaría del Tratado / ERA, vía " + QA, name="NAME")
add("asma", "law", "Zonas especialmente administradas (ZAEA)", "Specially managed areas (ASMA)", W + "asma.geojson", REF, "area", color="#86efac", source="ERA, vía " + QA, name="Name")
add("mpa", "law", "Áreas marinas protegidas CCRVMA", "CCAMLR marine protected areas", W + "ccamlr_mpa.geojson", REF, "area", color="#22c55e", name="Name", dup=[W + "ccamlr_mpas.geojson", W + "ccamlr_zones.geojson"], **T)
add("claims", "geo", "Reclamaciones (Art. IV, congeladas)", "Claims (Art. IV, frozen)", "quantarctica/treaty_claims_art_iv.geojson", REF, "area", color="#94a3b8", source="Instrumentos legales de cada país", name="name", dup=[W + "treaty_claims.geojson"], note="El artículo IV del Tratado Antártico las mantiene congeladas. Mostrarlas no implica reconocerlas.")
add("acbr", "law", "Regiones biogeográficas (ACBR)", "Biogeographic regions (ACBR)", W + "acbrs.geojson", REF, "area", color="#a3e635", source="Terauds y Lee 2016, vía " + QA, name="ACBR_Name")
# --- Geopolítica, oceanopolítica y zonas grises (scripts/build_geopolitics_layers.py)
add("grey_zones", "geo", "Zonas grises: preguntas abiertas", "Grey zones: open questions", V + "grey_zones_open_questions.geojson", CAL, "field", value="abiertas", unit="preguntas de 4", ramp="heat", lo=1, hi=4)
add("claims_overlap", "geo", "Reclamaciones superpuestas o ninguna", "Overlapping or no claims", V + "claims_overlap.geojson", CAL, "area", color="#fb923c", name="nombre")
add("sar_regions", "geo", "Búsqueda y rescate (OMI)", "Search and rescue (IMO)", V + "sar_regions_imo.geojson", REF, "area", color="#facc15", name="nombre")
add("treaty_presence", "geo", "Bases y voto en el Tratado", "Stations and Treaty vote", V + "treaty_presence.geojson", REF, "glyph", glyph="ring", color="#60a5fa", name="nombre")
add("treaty_inspections", "geo", "Inspecciones del artículo VII", "Article VII inspections", V + "treaty_inspections.geojson", REF, "glyph", glyph="diamond", color="#38bdf8", name="nombre")
add("ccamlr_areas", "geo", "Pesca: subáreas CCRVMA", "Fishing: CCAMLR subareas", V + "ccamlr_statistical_areas.geojson", REF, "area", color="#2dd4bf", name="nombre")
add("krill_units", "geo", "Pesca: unidades del kril", "Fishing: krill units", V + "ccamlr_krill_units.geojson", REF, "area", color="#fb7185", name="nombre")
add("krill_closures", "geo", "Pesca: cierres voluntarios", "Fishing: voluntary closures", V + "krill_voluntary_closures.geojson", REF, "area", color="#f472b6", name="nombre")
add("colombia", "geo", "Expediciones de Colombia", "Colombian expeditions", V + "colombia_expeditions.geojson", REF, "glyph", glyph="star", color="#fcd116", name="nombre")
add("vme", "law", "Ecosistemas marinos vulnerables", "Vulnerable marine ecosystems", V + "ccamlr_vme.geojson", REF, "glyph", glyph="diamond", color="#34d399", name="nombre")
add("hsm", "law", "Sitios y monumentos históricos", "Historic sites and monuments", V + "historic_sites_monuments.geojson", REF, "glyph", glyph="triangle", color="#e7c08a", name="nombre")
add("flora", "life", "Musgos, líquenes y plantas", "Mosses, lichens and plants", V + "terrestrial_flora_gbif.geojson", OBS, "glyph", glyph="circle", color="#4ade80", name="nombre")
# --- Ciencia
add("pangaea", "science", "Datos publicados en PANGAEA", "PANGAEA datasets", W + "pangaea_datasets.geojson", REF, "dots", color="#c4b5fd", source="PANGAEA", name="i", photo=None, link="https://doi.org/10.1594/PANGAEA.{i}")
add("pangaea_n", "science", "Densidad de datos PANGAEA", "PANGAEA data density", W + "pangaea_global_density.geojson", REF, "field", value="c", unit="conjuntos", ramp="algae", log=True, source="PANGAEA", cell_km=156)
add("eonet", "science", "Témpanos y eventos naturales", "Icebergs and natural events", W + "natural_events.geojson", OBS, "glyph", glyph="triangle", color="#bae6fd", source="NASA EONET", name="title", note="Copia de julio de 2026.")

# --- Ciencia publicada: resultados de IBM Quantum (scripts/build_quantum_map_layers.py, corridas del 31 dic 2026)
Q = dict(source="IBM Quantum (ibm_kingston, ibm_fez) sobre ERA5, Global Fishing Watch, OBIS/GBIF, KRILLBASE y estaciones WAP 2024",
         license="Datos de origen con sus licencias; GFW CC BY-NC 4.0", reference="docs/OLEA_QUANTUM_KERNEL.md", time="2026-12-31", name="nombre", world=True,
         method="SVM y kernel ridge con núcleo cuántico de fidelidad ZZ frente a RBF clásico, validación cruzada",
         note="Experimento con 118 a 253 disparos por circuito. Empata con el clásico en hielo marino, pausas AIS y fauna; pierde en krill y estaciones 4D/5D.")
for qid, es, en, glyph, color, who in (
        ("quantum_only", "Cuántico: acierta solo el cuántico", "Quantum: only the quantum model is right", "star", "#34d399", "solo_cuantico"),
        ("quantum_classical_only", "Cuántico: acierta solo el clásico", "Quantum: only the classical model is right", "triangle", "#fb923c", "solo_clasico"),
        ("quantum_both", "Cuántico: aciertan los dos", "Quantum: both models are right", "circle", "#60a5fa", "ambos"),
        ("quantum_none", "Cuántico: no acierta ninguno", "Quantum: neither model is right", "cross", "#94a3b8", "ninguno")):
    add(qid, "science", es, en, S + "quantum_kernel_layers.geojson", "modelo", "glyph", glyph=glyph, color=color, only={"acierta": who}, **Q)
# --- Lo que el ojo no ve: láser, radar, muones y sonar (scripts/build_hidden_layers.py, 31 dic 2026)
add("subglacial_lakes", "hidden", "Lagos bajo el hielo, vistos desde el espacio", "Lakes under the ice, seen from space", S + "subglacial_active_lakes.geojson", OBS, "area", color="#22d3ee", name="nombre")
add("under_ice_bed", "hidden", "Relieve escondido bajo el hielo", "Bedrock hidden under the ice", S + "under_ice_bed.geojson", ANA, "field", value="value", unit="m", ramp="diverging", lo=-2000, hi=2000)
add("lake_candidates", "hidden", "Posibles lagos bajo el hielo · ML, sin confirmar", "Possible lakes under the ice · ML, unconfirmed", S + "subglacial_lake_candidates_ml.geojson", MOD, "field", value="value", unit="percentil", ramp="heat", lo=99, hi=100)
add("hidden_heritage", "hidden", "Ciudades y pirámides halladas con lidar, muones y radar", "Cities and pyramids found with lidar, muons and radar", S + "hidden_heritage_remote_sensing.geojson", OBS, "glyph", glyph="star", color="#fbbf24", name="nombre", world=True)
add("pyramid_like", "hidden", "Figuras parecidas a una pirámide (naturales)", "Pyramid-like shapes (natural)", S + "pyramid_like_peaks.geojson", CAL, "glyph", glyph="triangle", color="#ffc30c", name="donde")
add("wrecks", "hidden", "Naufragios protegidos: Endurance y San Telmo", "Protected wrecks: Endurance and San Telmo", S + "antarctic_wrecks_hsm.geojson", REF, "glyph", glyph="ship", color="#e2e8f0", name="nombre")


NOT_DRAWN = {  # archivo: (estado, motivo)
    "antarctic_fauna": ("duplicado", "Unión de las capas de fauna que ya se dibujan por separado."),
    "antarctic_marine_monitoring_all": ("duplicado", "Unión de las capas de fauna que ya se dibujan por separado."),
    "offshore_wells": ("reemplazado", "Mezclaba plataformas reales con atributos de relleno. Ahora: plataformas OSM y perforación IODP."),
    "deepsea_mining": ("reemplazado", "Repetía los mismos minerales en cada fuente hidrotermal. Ahora: InterRidge, muestras PRR y geoquímica PetroChron."),
    "critical_minerals": ("sin fuente", "Cuatro puntos sin referencia. Ahora: muestras reales del Polar Rock Repository."),
    "maritime_vessels": ("sin fuente", "Posiciones escritas a mano, sin mensaje AIS verificable. Los barcos reales llegan por AIS abierto."),
    "vessels": ("duplicado", "Igual a maritime_vessels."), "research_vessel_webcams": ("sin fuente", "Posición de un solo buque sin mensaje AIS verificable."),
    "polar_aircraft": ("sin fuente", "Copia fija sin mensaje ADS-B verificable. Las aeronaves requieren AVIATIONSTACK_KEY."), "aviation": ("duplicado", "Igual a polar_aircraft."),
    "maris_antarctic_measurements": ("sin datos cargados", "La descarga de IAEA MARIS está vacía."), "spaceports": ("sin datos cargados", "Archivo vacío."), "wildfires": ("sin datos cargados", "Archivo vacío."),
    "conflict_zones": ("sin eventos", "UCDP: 0 eventos al sur de 50° S en 420.386 revisados. El vacío es el resultado."),
    "glaciers": ("duplicado", "Igual a glacier_velocity."),
    **{k: ("sin fuente", "Describe algo real, pero el archivo no cita de dónde salen sus valores.") for k in (
        "antarctic_luxury_camps", "antarctic_heavy_traverses", "expedition_submersibles", "polar_autonomous_and_yachts", "iaato_deep_field_camps", "iaato_landing_sites", "iaato_routes",
        "military_bases", "subsurface_and_nuclear_patrols", "runways", "strategic_waterways", "tourism_vessels", "vegetation", "glacier_velocity", "live_webcams")},
    "iaato_tourism_routes": ("duplicado", "Igual a iaato_routes."),
    "nuclear_sites": ("sin conectar", "Un solo registro (reactor PM-3A de McMurdo) con enlace a un trabajo de curso, no a una fuente primaria."),
}
KEYED = {"gfw_encounters": "TOKEN_GFW", "gfw_fishing_effort": "TOKEN_GFW", "gfw_sar_detections": "TOKEN_GFW", "gfw_vessel_presence": "TOKEN_GFW"}
SOUTH = -50


def coords(g):
    if not g:
        return
    if g["type"] == "GeometryCollection":
        for x in g["geometries"]:
            yield from coords(x)
        return
    stack = [g["coordinates"]]
    while stack:
        c = stack.pop()
        if c and isinstance(c[0], (int, float)):
            yield c
        else:
            stack.extend(c)


def cell(points):
    """Tamaño de celda medido en los propios puntos: [dlon, dlat] si la rejilla es geográfica, o km si es polar."""
    lats = sorted({round(p[1], 3) for p in points})
    if len(lats) < 260 and len(points) > 4 * len(lats):
        rows = {}
        for x, y in ((p[0], p[1]) for p in points):
            rows.setdefault(round(y, 3), []).append(x)
        dx = statistics.median(b - a for r in rows.values() for a, b in zip(sorted(r), sorted(r)[1:]) if b > a)
        dy = statistics.median(b - a for a, b in zip(lats, lats[1:]))
        return {"cell_deg": [round(dx, 4), round(dy, 4)]}
    xy = [(6371 * 2 * math.tan(math.radians(90 + p[1]) / 2) * math.sin(math.radians(p[0])), 6371 * 2 * math.tan(math.radians(90 + p[1]) / 2) * math.cos(math.radians(p[0]))) for p in points]
    probe = xy[:: max(1, len(xy) // 150)]
    near = Nearest(xy)
    return {"cell_km": round(statistics.median(near.distance(a) for a in probe), 1)}


class Nearest:
    """Distancia al vecino más cercano distinto de a: el mismo min(math.dist(a, b) for b in xy if b != a),
    pero buscando por anillos en una rejilla en vez de recorrer todos los puntos (antes era la mitad del tiempo
    del script). El resultado es idéntico: se revisan todos los puntos que podrían estar más cerca."""

    def __init__(self, xy):
        xs, ys = [p[0] for p in xy], [p[1] for p in xy]
        self.x0, self.y0 = min(xs), min(ys)
        span = max(max(xs) - self.x0, max(ys) - self.y0)
        self.step = span / max(1.0, math.sqrt(len(xy))) or 1.0
        self.reach = int(span / self.step) + 2
        self.grid = {}
        for p in xy:
            self.grid.setdefault(self.key(p), []).append(p)

    def key(self, p):
        return math.floor((p[0] - self.x0) / self.step), math.floor((p[1] - self.y0) / self.step)

    def distance(self, a):
        ia, ja = self.key(a)
        best = math.inf
        for k in range(self.reach + 1):
            ring = [(i, j) for i in range(ia - k, ia + k + 1) for j in (ja - k, ja + k)]
            ring += [(i, j) for i in (ia - k, ia + k) for j in range(ja - k + 1, ja + k)]
            for c in set(ring):
                for b in self.grid.get(c, ()):
                    if b != a:
                        d = math.dist(a, b)
                        if d < best:
                            best = d
            # Los puntos de anillos más lejanos están a más de k celdas: no pueden mejorar best.
            if best < k * self.step * (1 - 1e-9):
                return best
        if best == math.inf:
            raise ValueError("min() iterable argument is empty")
        return best


def fitness(e):
    """Para qué escala sirve cada capa y si es en vivo o una copia con fecha. Lo usan los reportes."""
    km = e.get("cell_km") or (max(e["cell_deg"]) * 111 if "cell_deg" in e else {"currents": 278, "wind": 111, "wind_arrows": 111}.get(e["id"]))
    how = e["how"]
    if km:
        scale = f"{'regional' if km <= 30 else 'global'} · celda de {round(km)} km"
    elif "Natural Earth" in str(e.get("source")):
        scale = "global · 1:50m"
    elif how in ("glyph", "dots", "heat", "animals", "vessels", "satellites"):
        scale = "posiciones individuales"
    else:
        scale = "regional · cartografía de referencia"
    return {"scale": scale, "feed": "en vivo" if e.get("live") else "copia con fecha"}


def main():
    entries, seen = [], set()
    for e in L:
        e = {k: v for k, v in e.items() if v not in (None, False)}
        path = DATA / e["file"]
        seen.update([e["file"], *e.pop("dup", [])])
        if e.get("live"):
            entries.append({**e, "status": "disponible"}); continue
        payload = path.read_bytes()
        doc = json.loads(payload)
        if "features" not in doc:
            entries.append({**e, "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(), "status": "disponible", "time": e.get("time") or doc.get("valid_time_utc"),
                            **({"records": len(doc["individuals"])} if "individuals" in doc else {})}); continue
        for k, keys in (("source", ("source",)), ("license", ("license",)), ("reference", ("reference", "source_url", "dataset_uuid")), ("time", ("date", "month", "retrieved")), ("note", ("note",)), ("method", ("method",))):
            value = next((doc[q] for q in keys if isinstance(doc.get(q), str)), None)
            if value and k not in e:
                e[k] = value
        prov = doc.get("provenance") or doc.get("metadata") or doc.get("properties") or {}
        if isinstance(prov, dict):
            e.setdefault("time", prov.get("date_utc") or prov.get("fecha") or prov.get("harvested") or prov.get("fetched"))
            if prov.get("source_url") or prov.get("url") or prov.get("doi"):
                e.setdefault("reference", prov.get("source_url") or prov.get("url") or "https://doi.org/" + prov["doi"])
        e.setdefault("source", QA if (doc["features"] and "_layer_id" in doc["features"][0]["properties"]) else None)
        feats = [f for f in doc["features"] if all(f["properties"].get(k) == v for k, v in e.get("only", {}).items())]
        south = [f for f in feats if any(p[1] < SOUTH for p in coords(f["geometry"]))]
        fields = list(dict.fromkeys(k for f in feats[:400] for k in f["properties"]))
        if e.get("value"):
            vals = [f["properties"][e["value"]] for f in south if isinstance(f["properties"].get(e["value"]), (int, float))]
            e["min"], e["max"] = min(vals), max(vals)
            ordered = sorted(vals)
            e.setdefault("lo", ordered[int(len(ordered) * .02)] if not e.get("log") else next((v for v in ordered if v > 0), 0))
            e.setdefault("hi", ordered[int(len(ordered) * .98)])
            if e["lo"] == e["hi"]:
                e["lo"], e["hi"] = e["min"], e["max"]
        if e["how"] in ("field",) and "cell_km" not in e:
            e.update(cell([f["geometry"]["coordinates"] for f in south]))
        if e["file"].startswith("web/") and str(e.get("source", "")).startswith("C:"):
            e["source"] = None
        entries.append({k: v for k, v in {**e, "records": len(feats), "south": len(south), "fields": fields, "bytes": len(payload),
                        "sha256": hashlib.sha256(payload).hexdigest(), "status": "disponible"}.items() if v is not None})

    for e in entries:
        e.update(fitness(e))
    hidden = []
    for k, (state, why) in NOT_DRAWN.items():
        path = DATA / W / f"{k}.geojson"; payload = path.read_bytes(); seen.add(W + f"{k}.geojson")
        hidden.append({"id": k, "file": W + f"{k}.geojson", "status": state, "why": why, "records": len(json.loads(payload)["features"]), "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()})
    for path in sorted((DATA / W).glob("*.geojson")):
        rel = W + path.name
        doc = json.loads(path.read_bytes()) if path.stat().st_size < 4000 else {}
        if doc.get("blocked"):
            seen.add(rel)
            key = KEYED.get(path.stem)
            hidden.append({"id": path.stem, "file": rel, "status": "requiere clave en entorno" if key else "bloqueado", "why": (f"Necesita {key} en el entorno. " if key else "") + "La copia anterior: " + doc["reason"], "records": 0})
    drawn_elsewhere = {V + "antarctic_fauna.geojson", V + "conflict_zones.geojson"}
    missing = [p for d in (W, S, V, H) for p in (d + f.name for f in (DATA / d).glob("*.geojson")) if p not in seen | drawn_elsewhere]
    missing += [H + f.name for f in (DATA / H).glob("*_heatmap.json") if H + f.name not in seen]
    if missing:
        raise SystemExit("Sin declarar en el catálogo: " + ", ".join(missing))
    OUT.write_text(json.dumps({"kind": "catálogo calculado de los archivos publicados", "script": "scripts/build_living_catalog.py", "south_of": SOUTH, "layers": entries, "not_drawn": hidden}, ensure_ascii=False, indent=1), encoding="utf8")
    print(len(entries), "capas,", len(hidden), "archivos explicados sin dibujar")
    for e in entries:
        if not e.get("source") or e["how"] == "field":
            print(e["id"], e.get("source"), e.get("time"), {k: e.get(k) for k in ("min", "max", "lo", "hi", "cell_deg", "cell_km") if k in e})


if __name__ == "__main__":
    main()
