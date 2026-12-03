# Auditoría de datos OLEA / AMOH — 3 dic 2026

Primer upgrade de datos: qué sirve, qué está duplicado y qué está desactualizado, en GitHub
(`main` @ `7e262fed`), en producción (GitHub Pages `/olea/`) y en `C:\AMOH`.
Rama: `chore/data-upgrade-v1`. Regla aplicada: no se inventa ni se rellena nada; lo dudoso se
documenta y se bloquea, no se reescribe.

## 1. Producción llevaba 4 días congelada (corregido en `main` por el PR #55)

`Deploy Frontend to GitHub Pages` falla desde el PR #53 (1 dic) y volvió a fallar con el #54.
Producción quedó en `d0f23d6c` (29 nov): no tenía `multispecies_migrations.json` (404), ni los mapas
de calor de fricción geopolítica y presión de presencia, ni la validación KU 2°×2°, ni el ORCID editable.

- Causa: el #53 añadió `from pyproj import …` a `scripts/build_spilhaus_context.py`, que corre en CI
  antes de instalar dependencias Python. Además, pyproj 3.7.x (lo máximo para Python 3.11) no
  resuelve ESRI:54099 ("Input is not a transformation"); pyproj ≥ 3.8 sí, pero exige Python ≥ 3.12.
- Arreglo (PR #55, integrado aquí): CI ya no regenera el contexto Spilhaus; publica lo comiteado y
  `validate_public_data.py` verifica sus hashes. Para regenerarlo en local: `scripts/requirements.txt`
  (pyproj ≥ 3.8) con Python 3.12. Comprobado: con pyproj 3.8 la salida es byte a byte igual a lo
  comiteado (ningún producto cambia de hash).

## 2. Registro SHA-256 incompleto (corregido)

`science/scientific_products.json` tenía 24 entradas; había 11 archivos públicos sin registrar
(`field_observations_spilhaus.geojson`, `quantarctica_catalog.json`, `treaty_claims_art_iv.geojson`,
`ibcso_isobaths_wgs84.geojson`, `one_ocean_canvas.json`, `one_ocean_isobaths*.json`,
`one_ocean_land.png`, `one_ocean_nav.bin`, `one_ocean_relief.png`, `spilhaus_fields.bin`).
Ahora están los 35 y `scripts/validate_public_data.py` falla en CI si un archivo público queda sin
registrar, si sobra una entrada o si un hash no coincide (`--register` reescribe el registro tras
regenerar un producto con su script).

Pendiente: `scripts/download_all_local_sources.py::index_products()` reescribe el registro con solo
sus 9 productos + heatmaps (así se perdieron entradas). El validador ya lo detecta; conviene que
haga *merge* en vez de reemplazar (archivo con finales CRLF, se deja para un commit desde Windows).

## 3. Capas bloqueadas que seguían publicadas (cuarentena aplicada)

`apps/web/scripts/import-pages-assets.mjs` copia en cada build 107 archivos de `data/web/geojson`
desde el commit fijado `cb55bb4f` de `pb124-pages` (21 nov). Ocho de ellos estaban declarados
bloqueados en `AGENT_SYNC_STATE.md` pero se seguían sirviendo. Ahora se publican como colecciones
vacías con `blocked: true` y el motivo (lista en `apps/web/scripts/quarantined-pages-assets.json`;
`deploy-pages.yml` verifica que estén vacías en el bundle):

| Archivo | Motivo |
|---|---|
| `gfw_encounters`, `gfw_fishing_effort`, `gfw_sar_detections`, `gfw_vessel_presence` | GFW de muestra (MMSI redondo 257400000, IDs secuenciales), sin exportación real |
| `sar_regions` | contactos Inmarsat-C de relleno (470123456, 460123456) |
| `polar_friction_sectors` | Índice de Fricción Polar sin fuente; la capa verificada es `polar_presence_pressure_heatmap` |
| `grey_zones_buffers`, `grey_zones_defense` | niveles de "tensión" SIGINT/dual-use sin fuente; la capa verificada es `geopolitical_friction_heatmap` |

Verificado: build, `check-polar-heatmaps.mjs` (9 capas + hashes) y carga de `observatory/`,
`one-ocean/` y `sat-atlas/` en 1280×800 y 390×844 sin errores de página ni scroll horizontal.

## 4. Capas sin fuente: reemplazadas por datos verificables o en cuarentena

Decisión del autor (3 dic): reemplazar cada capa inventada por sus datos verdaderos. Hecho con
`scripts/build_verified_replacements.py`; las salidas están en `apps/web/public/data/verified_layers/`
(17 archivos, registrados con SHA-256) y `import-pages-assets.mjs` las copia sobre sus 20 destinos del
bundle fijado (`apps/web/scripts/replaced-pages-assets.json`), así la interfaz conserva sus URL. Cada
archivo lleva `source`, `reference`, `method`, el SHA-256 de cada insumo crudo y `records`. Los insumos
crudos quedan en `C:\AMOH\data\verified_replacements\raw\` (con `SHA256SUMS.txt`).

| Capa (destinos) | Antes | Ahora | Registros |
|---|---|---|---|
| `fauna_whale_pods` | 25 "manadas" inventadas ("IWC SOWER") | OBIS: avistamientos de Cetacea con `individualCount ≥ 3`, sur de 50° S, 2015–2026 (de 52.426) | 1.205 |
| `fauna_schools_fish` | 22 "cardúmenes EK80" inventados | OBIS: *Pleuragramma*, *Champsocephalus gunnari*, *Electrona antarctica* con `individualCount ≥ 50` (de 42.482) | 360 |
| `fauna_krill_swarms` | 22 "súper-enjambres" inventados | KRILLBASE: lances con densidad estandarizada ≥ percentil 95 (94,9 ind/m²) | 544 |
| `phytoplankton_chlorophyll` | 28 "floraciones" inventadas | NOAA VIIRS SNPP, compuesto mensual oct 2026 (último publicado), ~0,9°, campo en rejilla | 4.840 |
| `climate_anomalies` | 4 puntos con cifras sin fuente | NASA GISTEMP v4, oct 2026 vs 1951–1980, 2°, campo en rejilla | 3.387 |
| `antarctic_ozone` | anillos de DU sin fecha + generador sintético `ozone-data.ts` en el mapa | NASA Ozone Watch, OMPS NOAA-20, 1 dic 2026: celdas < 220 DU, límite de 220 DU y mínimo (196 DU); agujero de 5,28 M km² | 4 |
| `gps_jamming` | 1 punto "AMOH Space-Weather Auditor" | GPSJam (ADS-B Exchange, NACp), celdas H3 sur de 50° S, 30 nov – 2 dic | 13 (todas con < 10 aeronaves: sin nivel asignado) |
| `conflict_zones` | 2 "sectores de fricción" | UCDP GED 26.1 + candidatos 26.0.10: **0 eventos** al sur de 50° S en 420.386 revisados | 0 (vacío verificado) |
| `fauna_cetaceans` (+`whales`), `fauna_fish`, `fauna_krill`, `fauna_benthos`, `fauna_pinnipeds`, `fauna_seabirds` | OBIS real + anclas "AMOH Verified Reference" + `depth_m = 25` de relleno | mismos registros OBIS reconsultados por ID (775 de 799 siguen en OBIS), solo campos de OBIS | 39 / 85 / 77 / 5 / 329 / 159 |
| `fauna_penguins` (+`penguin_colonies`) | 203 de MAPPPD + 9 anclas | MAPPPD completo (Che-Castaldo et al. 2023): último censo por colonia y especie + OBIS | 994 |
| `antarctic_fauna` (+`antarctic_marine_monitoring_all`, CSV) | 1.136 con 134 inventados | unión de lo anterior | 1.688 (158 retirados) |

En cuarentena (sin equivalente real publicable): `krill.geojson` (mal etiquetada; el krill verificado
es el mapa de calor KRILLBASE), `ai_datacenters` (instalación inexistente) e
`influencer_tourism_footprint` (sustituto real pendiente: estadísticas de visitantes por sitio de IAATO).

Siguen sin fuente y **no se tocaron** (describen cosas reales, falta citar la fuente):
`antarctic_luxury_camps`, `antarctic_heavy_traverses`, `expedition_submersibles`,
`polar_autonomous_and_yachts`, `iaato_*`, `deepsea_mining`, `offshore_wells`, `critical_minerals`,
`military_bases`, `subsurface_and_nuclear_patrols`, `runways`, `strategic_waterways`,
`tourism_vessels`, `vegetation`, `glacier_velocity`/`glaciers`, `live_webcams`, `treaty_claims`
(sustituida en la interfaz por `quantarctica/treaty_claims_art_iv.geojson`).

## 5. Duplicados en el bundle fijado

Idénticos byte a byte: `aviation` = `polar_aircraft`; `ccamlr_mpa` = `ccamlr_zones`;
`comnap_stations` = `stations`; `glaciers` = `glacier_velocity`; `iaato_routes` =
`iaato_tourism_routes`; `ice_shelf` = `ice_shelves`; `maritime_vessels` = `vessels`;
`spaceports` = `wildfires` (ambos vacíos). Casi idénticos: `antarctic_fauna` ≈
`antarctic_marine_monitoring_all`, `fauna_penguins` ≈ `penguin_colonies`, `fauna_cetaceans` ≈
`whales`, `ccamlr_mpas` ≈ `ccamlr_mpa`. Vacíos: `spaceports`, `wildfires`,
`maris_antarctic_measurements`. Se mantienen: el código (incluidos los `*.generated.ts`) referencia
ambos nombres; unificarlos exige reescribir esas referencias en un PR propio (~1,6 MB de ahorro).

Duplicación de producto (no de bytes): las 57 trayectorias de ballena jorobada RAATD existen en
`one_ocean_canvas.json` (Spilhaus), `raatd_corridor_fixes.json` (lon/lat, alertas AIS) y
`multispecies_migrations.json` (simplificadas). Las tres se usan; consolidar en
`multispecies_migrations.json` es el siguiente paso natural.

## 6. Instantáneas desactualizadas

| Dato | Fecha | Estado |
|---|---|---|
| `science/gfs_wind_currents.json` (atlas satelital) | pronóstico del 27 nov | etiquetado "instantánea, no es tiempo actual"; el tiempo diario real está en `data/live/weather.json` |
| `spilhaus_fields.bin` (CMEMS thetao/so/uo/vo) | 4 oct – 3 nov | requiere nueva descarga CMEMS con credenciales locales |
| `copernicus_sea_ice_edge` | 2 nov | ídem |
| `seismic_events` (bundle) | 20 jun – 21 sep | el mapa de calor sísmico se genera aparte, con su propia consulta USGS |
| `polar_aircraft` / `maritime_vessels` (bundle) | 23 sep, estáticos | el tráfico vivo llega por `data/live/` (workflow diario) |
| `argo_floats` (bundle) | perfiles de 2002–2007 | no representa la flota Argo actual |
| `natural_events` (EONET) | jul 2026 | — |

## 7. Datos locales `C:\AMOH\data`

29.832 archivos, 37,4 GB (25,8 GB Quantarctica, 7,0 GB batimetría, 3,2 GB fuentes externas).
404 grupos de duplicados exactos (SHA-256), 1.783 copias redundantes, 2,53 GB.

- **Movido** (no borrado) a `data\_to_delete\`: `bathymetry\quantarctica4\` — 324 archivos, 2,38 GB,
  copia exacta archivo por archivo de `quantarctica\v4\raw\Quantarctica4\{Geology,TerrainModels}`.
  `build_spilhaus_science.py` ahora lee `quantarctica/v4` (con respaldo a la ruta antigua).
- Ya marcado para borrar: `data\bathymetry\_to_delete\` (1,2 GB de descargas parciales `.seg`).
- Duplicados menores que se dejan (derivados de publicación o copias pequeñas): OBIS/GBIF en
  `antarctica\` y `biodiversity\` (63 MB), `quantarctica\converted` ↔ `web\geojson` (49 MB),
  medios PB124 en dos carpetas (7 MB), `external_sources\mapped_earth` ↔ `migrations_mapped_earth`.
- Restos: 5 `antarctic.duckdb.wal.recovered_*` (movidos a `data\_to_delete\duckdb_wal_recuperados\`), `_archive_backups\` (4 copias de duckdb, 28 KB, se dejan).
- `data\data_manifest.json` está desactualizado (26 nov, 16.808 archivos; hoy hay 29.832):
  regenerar con `scripts/organize_amoh_data.py`.
- Raíz `C:\AMOH`: movidos a `_to_delete\` tres archivos idénticos de ayuda de `less` creados por
  comandos PowerShell mal pegados, tres archivos de 0 bytes y un `.swp`.
- `C:\AMOH\_upgrade_datos_v1\`: el `.bundle` y el `.bat` de subida quedaron obsoletos (la rama se subió
  directamente) y se movieron a `_to_delete\upgrade_v1_bundle_obsoleto\`.
- Copias locales de las capas inventadas (origen del bundle): `data\industry\AMOH_Fauna_y_Monitoreo_Marino_2026\`
  y `data\web\geojson\` conservan los archivos antiguos; no se publican desde ahí.
- Git local: la carpeta raíz está en la rama vieja `pb124-meri-deploy-20261001-181027` con los
  archivos de `main` sin seguimiento, y hay 19 *worktrees* registrados que ya no existen
  (`git worktree prune` los limpia). Recomendado: trabajar desde un clon limpio de `main`.
