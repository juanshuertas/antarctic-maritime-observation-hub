# AGENT_SYNC_STATE — OLEA / AMOH

Estado compartido entre Claude Code (lee `CLAUDE.md`) y ChatGPT Codex (lee `AGENTS.md`).
Léelo **antes** de editar y actualízalo **al terminar** cada bloque (ver protocolo en `AGENTS.md`).
`scripts/sync_agents.ps1` refresca la sección «Estado automático».

## Rama activa

- Rama de trabajo: `chore/data-upgrade-v1` (auditoría y primer upgrade de datos, ver `docs/DATA_AUDIT_2026-12-03.md`)
- Base: `main` @ `3516c63` (Merge PR #56: vista mensual RAATD; incluye #55, tráfico polar y validación de Pages).
- Producción: https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/observatory/?z=1.63&c=-74.992%2C29.709
- Deploy de Pages restaurado por el PR #55 (CI ya no regenera el contexto Spilhaus con pyproj; verifica
  los hashes de lo comiteado). Esta rama conserva ese enfoque y añade: registro SHA-256 completo y
  verificación en CI de la cuarentena de capas bloqueadas.

## Revisión de tráfico y publicación (3 dic 2026)

- ADS-B: captura programada válida hasta 20 min, posiciones aceptadas hasta 5 min y cobertura visible por sector. Una respuesta directa inválida activa el respaldo; el backend consulta los tres sectores en paralelo.
- AIS: se usa la hora estimada del mensaje a partir de su edad en la tesela; posiciones comunitarias de hasta 15 min, incluso cuando la respuesta se comparte en memoria. La interfaz muestra la hora de la última posición y señala cobertura parcial.
- Fuente ADS-B: ejecución manual 47212483543, `olea-traffic` @ `c925e18b`, 3/3 sectores respondieron con 0 posiciones. En navegador se comprobó la lectura de esa captura. Open Waters AIS respondió en 8/8 teselas, con 0 posiciones elegibles. El historial de GitHub Actions evidencia demoras de hasta casi un día para la tarea programada. Pages admite una API HTTPS pública mediante la variable `OLEA_TRAFFIC_API_URL`; no hay URL configurada.
- Pages verifica los hashes de los productos científicos versionados y publica esa revisión. El generador de contexto Spilhaus queda disponible para regeneración deliberada. No se cambiaron archivos de datos públicos en este bloque.
- Pruebas: 31 backend aprobadas, build web y build:pages aprobados, nueve heatmaps y 24 entradas del manifiesto científico verificados, 18 capas Quantarctica verificadas y smoke Playwright en Edge aprobado. La prueba del atlas abre el HTML estático explícito para admitir Vite local y Pages.

## AIS directo Drake–Península

- Sobre `b017b9dd`, el mapa del Observatorio combina teselas australes y Open Waters WebSocket v1. El área anónima elegida es 64–54° S, 68–58° O (100 grados cuadrados). Valida la procedencia comunitaria y los mensajes de posición no reconstruidos, conserva el reporte más reciente por MMSI y aplica 15 min de vigencia. Muestra por separado el estado de teselas y conexión directa.
- Referencias: [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) usa AISStream para marítimo; OLEA conserva Open Waters según [la API oficial](https://openwaters.io/api/ais/). El repositorio externo también lista ADS-B, CelesTrak, USGS y otras capas; este bloque integra el stream marítimo.
- Comprobación real: 7 mensajes elegibles en una escucha de diez segundos; prueba del módulo con un MMSI único y conexión WebSocket recibida en Edge. Verificación de 24 productos y nueve heatmaps, 18 activos Quantarctica, 31 pruebas backend y build web completos. Sin cambios en productos de datos.

## Verificación en producción (3 dic 2026)

- PR #55 fusionado en `main` @ `f26444af`, con tres controles de GitHub aprobados. Flujo de publicación 47221048261 y despliegue de Pages 47221285385 exitosos; rama de Pages @ `e01a56b4`.
- Edge confirmó en el Observatorio público el WebSocket de Open Waters, las teselas australes y un buque visible con última posición a las 22:55 UTC. Pasaron los nueve mapas de calor y la comprobación de sus hashes públicos.
- ADS-B: captura pública `dbf5fae` de las 22:50 UTC, flujo 47221514204, 3/3 sectores consultados y cero posiciones recientes. La caché de GitHub Raw sirvió temporalmente la captura anterior; Edge verificó la nueva captura una vez propagada.

## Productos publicados (SHA-256 completo)

| Producto | Registros | SHA-256 | Fuente / generador |
|---|---|---|---|
| `heatmaps/geopolitical_friction_heatmap.json` (10/11) | 3.161 celdas 1° | `fb7d2a71598ab05cf32ee3bee45dafb2d36265cec825d765169afb81ee95b9a0` | COMNAP (108) + meridianos Art. IV · `scripts/build_governance_heatmaps.py` |
| `heatmaps/polar_presence_pressure_heatmap.json` (11/11) | 3.161 celdas 1° | `bba6a07b847b86fcc825e826a2683f8877565796a0ded87cf14021af8258cce0` | COMNAP población pico ≤250 km · ídem |
| `quantarctica/treaty_claims_art_iv.geojson` (Quantarctica 18/19) | 9 sectores | `6265d8dac22c5f2cd6554128887c948e11dea8ec27712a1e94ee9e7e3be79f6e` | instrumentos legales · `scripts/antarctic_claims.py` |
| `science/ku_validation.json` | 1.054 celdas | `0925767d39ecf02a8254828f9a9319eec6da06362f1e86acda0a54607868130b` | corrida `khalifa-ml-cpu-2deg` · `scripts/run_ku_block_cv_2deg.py` + `scripts/publish_ku_validation.py` |
| `science/raatd_corridor_fixes.json` | 57 recorridos / 3.956 fijos | `d6107ea291344b62d21f12cb299422ca1fbfc11b791a56cd5899ef12e4504f9b` | RAATD Zenodo 3722948 · `scripts/build_spilhaus_context.py` |
| `science/raatd_unassigned.json` | 4 hipótesis E/F baja confianza | `f8cdffb0f40f39584e88fe7dc3b6009d9024ec9ad4465ca4eaa053d1d8efe98b` | ídem |
| `science/mapped_earth_migrations.json` | 5 rutas | `7937a73b12d96981413ebddcc834bb117037d2602fedcfd786f870cb22864acc` | ídem |
| `science/multispecies_migrations.json` | 1.054 individuos (57 ballena jorobada, 437 elefante marino del sur, 313 lobo fino antártico, 90 foca cangrejera, 157 foca de Weddell) / 45.578 fijos simplificados (RDP 12 km, de 145.684 crudos) | `600c42624c05b05aa1494f46b88f88e5ac2ad0bd145cd72b1657843b17282b9a` | RAATD (Ropert-Coudert) vía Quantarctica v4, Biology/MarineMammals · profundidad de IBCSO v2 bed · `scripts/build_multispecies_migrations.py` |

Los 7 mapas de calor previos (krill, cetáceos, migración, sísmica, pingüinos, microplásticos, GBIF) no cambian; sus hashes están en `apps/web/public/data/heatmaps/index.json`.

## Fases 2-4: motor de fluidos, filtros UI y Cesium 3D (multiespecie)

Sobre el producto de Fase 1 (`multispecies_migrations.json`), sin ningún dato sintético adicional:

- **Fase 2** — `apps/web/src/lib/fluid-migration-engine.ts` (nuevo): motor puro (sin DOM/Cesium) que construye,
  por individuo, una curva continua Catmull-Rom centrípeta (alpha=0,5, evita bucles/cúspides con el espaciado
  desigual de RDP+gran círculo) sobre los fijos reales ya simplificados; cierre de huecos >150 km por gran
  círculo (slerp esférico) y corte explícito de huecos ≥1.000 km (no se conecta); profundidad interpolada por
  punto de la curva (`curveDepthM`, en lockstep con la curva, nunca una reconstrucción de índices); partículas
  de tren con estela por decaimiento exponencial y easing cúbico sobre el control de velocidad/tiempo ya
  existente; micro-ondulación laminar leída del campo de corrientes real ya cargado en `OneOceanCanvas.tsx`
  (`nearestCurrent`, vector unitario real `(ex-cx,ey-cy)/len`, no inventado). Proyección a Spilhaus ESRI:54099
  del lado del cliente (ver nota técnica de pyproj arriba): se construye un índice espacial 3°×3° sobre la
  malla de navegación real (`buildNavIndex`/`projectIndexed`) que reduce la proyección de los 45.578 puntos
  simplificados de ~6-8 s (fuerza bruta) a <1 s, validado bit-idéntico (0,00 m de diferencia máxima) contra el
  algoritmo original.
- **Fase 3** — `OneOceanCanvas.tsx`: nuevo panel de ajustes con selector de especie/gremio (conteos en vivo),
  leyenda de color real por especie (`data-testid="multispecies-legend"`) y alternancia "Vista Corredor
  Completo (Ruta + Flujo)" / "Vista Fenológica Mensual". `live-spatial-feeds.ts` extiende el detector de
  proximidad buque-fauna AIS (antes solo ballenas, ≤50 km) a las 5 especies RAATD
  (`detectFaunaVesselRisk`/`assessLiveFaunaVesselRisk`); `OceanPointCard.tsx` añade una sección
  `data-testid="fauna-vessel-risk"` con especie, distancia exacta y nivel de exposición a ≤250 km del punto
  pulsado.
- **Fase 4** — `apps/web/src/lib/multispecies-cesium-layer.ts` (nuevo): proyecta las 1.054 trayectorias como
  arcos geodésicos (`Cesium.ArcType.GEODESIC`, Cesium interpola el gran círculo real entre los fijos, nada
  densificado a mano) elevados por gremio (separación solo visual, documentada como tal, nunca altitud real),
  con material GLSL de pulso animado — un `Cesium.Material` por arco con su color real como uniform (se
  detectó y corrigió un bug previo al envío: un único material compartido habría dejado todos los arcos con el
  mismo color). Queda automáticamente cubierto por los post-proceso FLIR/NVG de `tactical-vision.ts` al ser una
  primitiva más de la escena. Se descubrió y corrigió además un bug preexistente de stacking-context en
  `cesium-sat-orbital-v16.ts`: el contenedor `overlay` de Cesium fija `zIndex:'8'`, lo que tapaba en móvil
  cualquier panel hijo pese a su propio z-index (confirmado con `document.elementFromPoint()` en Playwright a
  390×844); solución aplicada tanto al nuevo panel multiespecie como al panel existente de `tactical-vision.ts`
  (ambos ahora se anclan a `document.body` con `position:fixed` y un `MutationObserver` que sincroniza su
  visibilidad con el estado de `overlay`), verificado con clic real en ambos: checkbox del panel multiespecie y
  botón FLIR de `tactical-vision.ts` responden correctamente en 390×844.

## Validación KU (espesor de sedimento, metros)

Bloques **2° × 2°** geográficos, buffer 50 km, 5 folds, n = 2.108, 572 bloques. `10.1594/PANGAEA.869912` no aparece en el catálogo (guarda explícita en el script). Etiqueta: Lindeque et al. 2016, `10.1594/PANGAEA.864906`.

| Modelo | MAE | RMSE | Sesgo | R² | (150 km: MAE / RMSE / sesgo) |
|---|---|---|---|---|---|
| random forest | 594,7 | 933,9 | +12,4 | 0,41 | 607,6 / 960,1 / −2,6 |
| hist. gradient boosting | 602,4 | 930,6 | −1,9 | 0,42 | 621,4 / 966,9 / −6,4 |
| ridge | 789,6 | 1.122,0 | −7,7 | 0,15 | 802,9 / 1.157,5 / −19,3 |
| media (baseline) | 920,9 | 1.224,4 | −22,5 | −0,01 | 925,4 / 1.226,6 / −9,0 |
| **k-NN espacial (baseline)** | **329,1** | **658,0** | +10,8 | 0,71 | 326,4 / 637,9 / +4,6 |

Veredicto: ningún modelo supera la interpolación espacial. Los testigos PANGAEA miden metros de penetración, no kilómetros de espesor hasta basamento: no son control independiente.

## Nota técnica: proyección Spilhaus (ESRI:54099) no construible en pyproj del sandbox Linux

Al generar `multispecies_migrations.json` se intentó preproyectar cada punto a ESRI:54099 (Spilhaus)
en el servidor, igual que hace `scripts/build_one_ocean_canvas.py` para los corredores de ballena ya
publicados. En el entorno pip (`pyproj` 3.7.1 / PROJ 9.5.1 del sandbox Linux del puente de dispositivo)
`pyproj.Transformer.from_crs(..., "ESRI:54099", ...)` falla con `ProjError: Input is not a transformation`
incluso reproduciendo exactamente el par de CRS de ese script (EPSG:3031 → ESRI:54099): la CRS se
resuelve (`CRS.from_user_input('ESRI:54099')` y el registro en `proj.db` existen, método
`Adams_Square_II`, operador nativo PROJ `adams_ws2` disponible), pero PROJ no tiene registrado un
proj4/pipeline de exportación para ese método ESRI concreto en esta build (`to_proj4()` también falla).
Decisión: `multispecies_migrations.json` solo lleva lon/lat WGS84 (igual que el resto de capas de
ciencia); la proyección a Spilhaus para el render se hace en cliente, una vez por pista al cargar,
en `apps/web/src/lib/fluid-migration-engine.ts`, reutilizando el `project()` basado en malla ya
probado en `OneOceanCanvas.tsx`. No es necesario resolver este problema de pyproj para continuar.

## Bloqueado por rigor científico (no publicar)

| Elemento | Motivo | Qué falta |
|---|---|---|
| GFW (8/11) | `C:\AMOH\data\maritime\gfw_*` son datos de muestra: un buque con dos IMO, MMSI redondo 257400000 | exportación real con token GFW |
| Nuclear (9/11) | MARIS sin muestras ≤50° S; `nuclear_monitoring/*` son capas Natural Earth renombradas | serie radiológica austral abierta |
| SAR/MRCC (19/19) | `sar_regions.geojson` con Inmarsat-C de relleno (470123456, 460123456) | límites SRR oficiales OMI (GISIS) |
| 16 unidades CIOH/DIMAR | no hay polígonos locales (solo ZEE Marine Regions) | geometrías del Bol. Cient. CIOH 42(1) 2023 |
| PFI / buffers SIGINT / fricción oceanopolítica | índices y afirmaciones sin fuente | — (motor eliminado) |
| `ai_datacenters`, `influencer_tourism_footprint`, `krill` (bundle) | inventada / sin fuente / mal etiquetada (en cuarentena) | estadísticas IAATO por sitio para la huella turística |
| Relieve IBCSO/BedMachine en Cesium 3D | no hay proveedor de terreno (quantized-mesh) generado | teselar IBCSO v2 + BedMachine v4 |
| Reconciliación con sesión de ChatGPT Codex (2 dic 2026) | volcado de Codex cotejado contra esta rama | capa de geofísica marina (GlobSed/AntGG/ADMAP/IBCSO/Lindeque) ya estaba en `main`@`d0f23d6c`; publicación directa de FieldFly por Codex nunca se comiteó (corte por límite de uso), reemplazada por la propia de esta rama; `colombia_eez_dimar_cioh.geojson` confirmado como ZEE Marine Regions, no unidades CIOH/DIMAR; AISStream/gods-eye-view es un proyecto externo sin relación con AMOH — nada que fusionar |

## ORCID del pasaporte (corregido)

El ORCID fijo `0009-0004-8842-1820` (dígito de control inválido, 404 en pub.orcid.org) se reemplazó por un campo editable: `passport-data.ts` inicia `orcid: ''` y `IdentityBinding.tsx` mantiene el valor en estado local (`orcidInput`), mostrando **"Pendiente de vinculación real"** en vez de "Falló" mientras está vacío. Al escribir un ORCID se valida en vivo (dígito de control ISO 7064 MOD 11-2 + consulta a `pub.orcid.org`) exactamente como antes. Verificado con Playwright: panel vacío → sin "Falló"; ORCID inválido escrito → "Falló · dígito de control inválido".

## Estado de pruebas (3 dic 2026, rama `chore/data-upgrade-v1` sobre `main`@`3516c63`, contenedor Linux)

- `validate_public_data.py` (9 heatmaps + registro de 52 archivos) y `sync_quantarctica_online.py --check` (18 capas): ok
- `pytest services/backend/tests`: 25 ok, 6 omitidas (dependen del entorno)
- `pnpm --filter @amoh/web build` y `build:pages`: ok; en `dist-pages-olea` 11 cuarentenas vacías y 20 reemplazos idénticos byte a byte (mismas verificaciones que `deploy-pages.yml`)
- `check-polar-heatmaps.mjs` (`OLEA_URL=http://localhost:4173/`, Playwright preinstalado): 9 capas + hashes públicos ok
- Smoke Playwright `observatory/` (servidor Vite) en 1280×800 y 390×844 activando las capas reemplazadas vía `WorkspaceStore`: 0 errores de página, sin scroll horizontal, todos los GeoJSON 200; ozono real visible sin elipses sintéticas

## Estado de pruebas (2 dic 2026, contenedor Linux)

- `pytest services/backend/tests`: 25 ok, 6 skip
- `pnpm --filter '@amoh/web' build` (typecheck + vite) y `build:pages`: ok
- `validate_public_data.py`, `sync_quantarctica_online.py --check` (18 capas): ok
- `check-polar-heatmaps.mjs` (`OLEA_URL=http://localhost:4173/`): 9 capas + hashes públicos ok, incluida la nueva sección de riesgo fauna-buque en `OceanPointCard.tsx`
- `check-fieldfly.mjs`: 1280×800 y 390×844 ok
- `apps/web/scripts/*.local.mjs` (verificación ad hoc de esta misión, no forman parte del checklist comiteado en `AGENTS.md`): `check-fluid-migrations.local.mjs` (Spilhaus: 1.054 individuos, 8 opciones de filtro, alternancia de vistas, sin scroll horizontal) y `check-globe-multispecies.local.mjs` (Globo 3D: panel multiespecie con 1.054 individuos, panel FLIR/NVG presente, sin scroll horizontal) — **ALL CHECKS PASSED** en 1280×800 y 390×844
- Bug de stacking-context en móvil (overlay Cesium `zIndex:8`) descubierto y corregido en el panel multiespecie y en `tactical-vision.ts` (ver sección Fases 2-4); verificado con clic real en ambos paneles a 390×844
- Smoke Playwright: Spilhaus 57 corredores / 4 de baja confianza, FLIR y NVG en Globo 3D, roster ≤250 km, pasaporte (ORCID editable, sin "Falló" por defecto); sin scroll horizontal en ambos tamaños
- Error de consola "Pn" (hallado en una pasada anterior sobre el bundle minificado): reproducido en esta sesión y correlacionado con fallos de red del sandbox (502 de `/api/*` y CORS de CelesTrak) que hacen que MapLibre no pueda decodificar una imagen de una respuesta rota — trazado a `vendor-maplibre-*.js`, no a ningún archivo tocado por esta misión ni por ninguna sesión anterior. Sigue sin ser un bloqueante de esta misión.
- Pendiente: subir la rama, abrir PR a `main`, fusionar y verificar producción

## Upgrade de datos v1 (3 dic 2026, rama `chore/data-upgrade-v1`)

- Registro SHA-256 completo: **52** archivos públicos en `scientific_products.json` (35 previos + 17 de
  `verified_layers/`); `validate_public_data.py` exige registro completo y sin entradas sobrantes.
  `download_all_local_sources.py::index_products()` ahora fusiona en vez de reemplazar el registro.
- Cuarentena (colección vacía + motivo) de 11 capas del commit fijado `cb55bb4f`: GFW ×4, `sar_regions`,
  `polar_friction_sectors`, `grey_zones_buffers`, `grey_zones_defense`, `krill` (mal etiquetada),
  `ai_datacenters` (inexistente), `influencer_tourism_footprint` (sin fuente).
- **Reemplazos verificados** (`scripts/build_verified_replacements.py --data C:\AMOH\data [--download]`,
  lista en `apps/web/scripts/replaced-pages-assets.json`, 17 archivos → 20 destinos):

| Capa | Fuente | Registros |
|---|---|---|
| `fauna_whale_pods` | OBIS Cetacea `individualCount ≥ 3`, 2015–2026, sur de 50° S | 1.205 |
| `fauna_schools_fish` | OBIS 3 peces pelágicos `individualCount ≥ 50` | 360 |
| `fauna_krill_swarms` | KRILLBASE, lances ≥ p95 (94,9 ind/m²) | 544 |
| `phytoplankton_chlorophyll` | NOAA VIIRS SNPP mensual oct 2026 (campo en rejilla) | 4.840 |
| `climate_anomalies` | NASA GISTEMP v4 oct 2026 vs 1951–1980 (campo en rejilla) | 3.387 |
| `antarctic_ozone` | NASA Ozone Watch OMPS NOAA-20, 1 dic 2026 (< 220 DU, límite, mínimo 196 DU, 5,28 M km²) | 4 |
| `gps_jamming` | GPSJam, 30 nov – 2 dic (13 celdas, todas < 10 aeronaves) | 13 |
| `conflict_zones` | UCDP GED 26.1 + candidatos: 0 eventos al sur de 50° S (vacío verificado) | 0 |
| `fauna_*` (+`whales`, `penguin_colonies`), `antarctic_fauna` (+`_all`, CSV) | OBIS reconsultado por ID (775/799) + MAPPPD completo | 1.688 |

- `apps/web/src/lib/ozone-data.ts` (generador de elipses sintéticas de ozono) **eliminado**; el mapa
  (`WodMapPanel.tsx`) lee el archivo real. Clorofila y anomalías se dibujan como campo plano
  (`DENSE_FIELD_LAYERS`). Nombres y atribuciones actualizados en `layer-registry.ts`,
  `layer-semantics.ts` y `AutoLegend.tsx`.
- Insumos crudos en `C:\AMOH\data\verified_replacements\raw\` (`SHA256SUMS.txt`).
- Pendiente de decisión del autor: ~17 capas descriptivas sin fuente citada y 8 pares de duplicados
  exactos (detalle en `docs/DATA_AUDIT_2026-12-03.md`).
- Local: `C:\AMOH\data\bathymetry\quantarctica4` (2,38 GB, copia exacta) y 5 WAL recuperados de DuckDB
  movidos a `C:\AMOH\data\_to_delete\`; bundle/.bat obsoletos a `C:\AMOH\_to_delete\`.

## Estado automático

<!-- sync_agents.ps1:start -->
(sin ejecutar todavía)
<!-- sync_agents.ps1:end -->

## HANDOFF LOG

Formato: `[AGENTE | FECHA/HORA UTC | RAMA | ARCHIVOS MODIFICADOS | SIGUIENTE PASO EXACTO]`

- [Claude (Cowork) | 2026-12-01 22:10 | codex/one-ocean-verified-closure | heatmaps 10–11, claims Art. IV, KU 150 km, RAATD, live-spatial-feeds, FieldFly | subir rama (sin credenciales en la sesión)]
- [Claude (Cowork) | 2026-12-02 01:30 | codex/one-ocean-verified-closure | KU 2°×2°, corredores RAATD en Spilhaus, alertas AIS, Sentinel-2 STAC, FLIR/NVG + roster 250 km, World ID↔ORCID↔NFC, AGENTS.md/CLAUDE.md/AGENT_SYNC_STATE.md, scripts/sync_agents.ps1 | push de la rama, PR a main, merge, vigilar deploy-pages.yml y verificar producción]
- [Claude (Cowork) | 2026-12-02 03:40 | codex/one-ocean-verified-closure | reconciliación con sesión de Codex (sin cambios de código: ya cubierto por `main` o nunca comiteado), ORCID editable en passport-data.ts/IdentityBinding.tsx, limpieza de basura sin trackear en la raíz del repo del usuario | rama ya subida a origin; abrir PR a main, fusionar y vigilar deploy-pages.yml]
- [Claude (Cowork) | 2026-12-02 06:50 | feat/fluid-multispecies-migrations | scripts/build_multispecies_migrations.py (nuevo), apps/web/public/data/science/multispecies_migrations.json (nuevo), scientific_products.json | Fase 1 completa: 1.054 individuos reales de 5 especies RAATD (Quantarctica v4) con profundidad IBCSO v2, simplificación RDP 12 km, penguin/albatros excluidos y documentados por falta de trayectorias reales locales. Siguiente: Fase 2, apps/web/src/lib/fluid-migration-engine.ts (motor de partículas/streamlines + proyección Spilhaus en cliente)]
- [Claude (Cowork) | 2026-12-02 09:20 | feat/fluid-multispecies-migrations | apps/web/src/lib/fluid-migration-engine.ts (nuevo), apps/web/src/lib/multispecies-cesium-layer.ts (nuevo), apps/web/src/lib/live-spatial-feeds.ts, apps/web/src/lib/tactical-vision.ts, apps/web/src/lib/cesium-sat-orbital-v16.ts, apps/web/src/components/OneOceanCanvas.tsx, apps/web/src/components/OceanPointCard.tsx, apps/web/scripts/check-fluid-migrations.local.mjs (nuevo, verificación local), apps/web/scripts/check-globe-multispecies.local.mjs (nuevo, verificación local) | Fases 2-5 completas: motor de corredores de fluidos (curva Catmull-Rom centrípeta + gran círculo + proyección Spilhaus en cliente con índice espacial), filtros de especie/gremio y alternancia de vistas en el panel Spilhaus, detector AIS≤50km extendido a las 5 especies + tarjeta de riesgo fauna-buque ≤250km, arcos geodésicos multiespecie en Globo 3D compatibles con FLIR/NVG, y corrección de un bug de stacking-context en móvil (overlay Cesium) descubierto en el panel multiespecie y también presente en tactical-vision.ts. pytest, build, build:pages, check-polar-heatmaps.mjs y las verificaciones Playwright locales de esta misión pasan en 1280×800 y 390×844. Siguiente: subir esta rama a origin (sin credenciales de push en esta sesión/contenedor), abrir PR a main, fusionar y verificar producción]
- [Codex | 2026-12-03 22:03 | feat/fluid-multispecies-migrations | tráfico AIS/ADS-B, API ADS-B, deploy-pages.yml, validación pública, smoke polar, AGENT_SYNC_STATE.md | cotejar el próximo despliegue de Pages tras integrar la rama en main y verificar el tráfico en producción]
- [Codex | 2026-12-03 22:44 | feat/fluid-multispecies-migrations | open-vessel-feed.ts, WodMapPanel.tsx, AGENT_SYNC_STATE.md | integrar en main, verificar Pages y comprobar que el indicador AIS directo conecte en producción]
- [Codex | 2026-12-03 22:55 | feat/fluid-multispecies-migrations | AGENT_SYNC_STATE.md | integración y producción verificadas; en la siguiente sesión comprobar la cadencia de capturas ADS-B programadas]
- [Codex | 2026-12-03 23:09 | feat/fluid-multispecies-migrations | OneOceanCanvas.tsx, AGENT_SYNC_STATE.md | integrar en main y repetir la prueba de huella mensual en Pages] Vista mensual con fondo RAATD completo (opacidad relativa 28%). Sin cambios en los hashes científicos. Verificados 24 productos, 18 activos Quantarctica, 31 pruebas backend, build web, 9 heatmaps y huella mensual con control temporal en 1280×800 y 390×844.
- [Claude (Cowork) | 2026-12-03 22:30 | chore/data-upgrade-v1 | .github/workflows/deploy-pages.yml, scripts/requirements.txt (nuevo), scripts/validate_public_data.py, scripts/build_spilhaus_science.py, apps/web/scripts/import-pages-assets.mjs, apps/web/scripts/quarantined-pages-assets.json (nuevo), apps/web/public/sat-atlas/index.html, apps/web/public/data/science/scientific_products.json, apps/web/public/data/field_observations_spilhaus.geojson, docs/DATA_AUDIT_2026-12-03.md (nuevo) | Auditoría de datos: arreglo del deploy roto desde #53 (pyproj/Python 3.12), registro SHA-256 completo, cuarentena de 8 capas bloqueadas, instantánea GFS etiquetada; local: 2,38 GB duplicados movidos a _to_delete. Siguiente: revisar y fusionar el PR a main, vigilar deploy-pages.yml y verificar multispecies_migrations.json en producción; luego decidir las capas sin fuente de la sección 4 del informe]
- [Claude (Cowork) | 2026-12-03 23:25 | chore/data-upgrade-v1 | rebase sobre main@f26444af (PR #55; deploy-pages.yml conserva su enfoque + verificación de cuarentena/reemplazos), scripts/build_verified_replacements.py (nuevo), apps/web/public/data/verified_layers/* (17 nuevos), scientific_products.json (52), apps/web/scripts/replaced-pages-assets.json (nuevo), quarantined-pages-assets.json (+3), import-pages-assets.mjs, WodMapPanel.tsx, wod-map-engine.ts, layer-registry.ts, layer-semantics.ts, AutoLegend.tsx, FaunaStrip.tsx, useMapLayers.ts, ozone-data.ts (eliminado), download_all_local_sources.py, docs/DATA_AUDIT_2026-12-03.md | capas inventadas reemplazadas por OBIS/KRILLBASE/MAPPPD/VIIRS/GISTEMP/OMPS/GPSJam/UCDP; checklist completo ok. Siguiente: fusionar el PR a main, vigilar deploy-pages.yml y verificar en producción /olea/data/science/multispecies_migrations.json y /olea/data/web/geojson/fauna_whale_pods.geojson (debe tener "source":"OBIS…"); luego decidir las capas descriptivas sin fuente]
