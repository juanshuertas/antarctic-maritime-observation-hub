# AGENT_SYNC_STATE — OLEA / AMOH

Estado compartido entre Claude Code (lee `CLAUDE.md`) y ChatGPT Codex (lee `AGENTS.md`).
Léelo **antes** de editar y actualízalo **al terminar** cada bloque (ver protocolo en `AGENTS.md`).
`scripts/sync_agents.ps1` refresca la sección «Estado automático».

## Rama activa

- Rama de trabajo: `feat/olea-mapa-integrado` (desde `f3353bae`). Reúne los PR #83, #84, #86 y #87, el rescate de
  datos verificados del PR #57 y el panel de oleaje, con sus choques resueltos. Al fusionarla con *merge commit*
  GitHub da por fusionados esos cuatro PR.
- Aparte: #72 (solicitud a Meta), #80 (LSTM), #82 (Livingston) y #85 (app móvil).
- Producción: https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/observatory/?z=1.63&c=-74.992%2C29.709
- `sync_quantarctica_online.py --check` falla con «coastline» solo si no se importaron antes los archivos de Pages:
  correr `git fetch origin pb124-pages && pnpm assets:web` y pasa (18 activos).

## Núcleo cuántico en IBM Quantum (31 dic 2026, rama `feat/ibm-quantum-kernel`)

- Código: `services/backend/app/ocean/quantum_kernel.py`, `scripts/run_quantum_kernel.py`, `requirements-quantum.txt`,
  `.github/workflows/ibm-quantum.yml` (solo manual; QPU real solo con `use_real_qpu`, y `dry_run` marcado por defecto) y
  `.github/workflows/quantum-tests.yml` (18 pruebas en simulador, sin secretos). Detalle en `docs/OLEA_QUANTUM_KERNEL.md`.
- Conjuntos reales: 106 alertas LSTM de Telemanom (4 qubits, 5.565 circuitos), estaciones WAP 2024 como puntos 4D y 5D
  (26 con densidad; 325 circuitos cada uno). Un solo trabajo Sampler V2 con los tres PUB: 6.215 circuitos × 237 disparos,
  estimado 538 s de QPU (presupuesto 540 s o lo que quede en la ventana de 28 días menos 45 s).
- Simulador: Telemanom exactitud balanceada RBF 0,791 / cuántico exacto 0,818 / FakeFez 0,84; field5d RMSE log10 0,370 /
  0,374 / ~0,35. Indicativo (n pequeño). El mapa sigue con su camino clásico.
- Sectores (31 dic): `seaice` (ERA5, navegación, 5 qubits, 60 pts), `krill` (KRILLBASE, pesca, 50), `fauna` (OBIS/GBIF,
  conservación, 50). Con todo y GFW: 12.205 circuitos × ~118 disparos. Conexión con IBM comprobada en CI (ibm_kingston,
  600 s). Secretos reales: `IBM_QUANTUM_API_KEY` y `OPEN_INSTANCE`; el ciclo de IBM cerraba el 31 dic 2026 UTC.
- Seguridad marítima: `--gfw` añade hasta 60 eventos GFW publicados en Pages (pausas AIS vs resto, 5D; 1.770 circuitos). Descriptivo, sin identidad en pausas; GFW es CC BY-NC (revisar antes de un informe pagado).
  El trabajo lleva `max_execution_time` = presupuesto.
- QPU real (31 dic 01:13–01:20 UTC): ibm_kingston, job dcqqobh8s8ec73d8ukcg, 12.205 circ × 118 disp, 407 s; quedan 193 s
  del ciclo que cierra el 31 dic UTC. Cuántico vs RBF: hielo 0,967/0,950, AIS 0,783/0,783, fauna 0,78/0,80, alertas
  0,696/0,791, field4d/5d y krill peor. Resultados en `research/quantum_kernel/*_qpu.*`. Modelo de tiempo recalibrado a 0,30 ms/disparo.
  Segunda corrida (etiqueta `ibm-quantum-run-ais`): ibm_fez, job dcqqtjfqvvas73aqfkn0, solo GFW, 1.770 × 253, 123 s;
  cuántico 0,800 vs RBF 0,783. Quedan 70 s. Resultados en `research/quantum_kernel/run_52878206279/`.
- Secretos: `IBM_QUANTUM_TOKEN` (lo guarda Sebastian) y variable `IBM_QUANTUM_INSTANCE` (CRN). Ningún agente los lee ni los
  escribe. La corrida en QPU real espera el sí de Sebastian.

## Lo que el ojo no ve (31 dic 2026, rama `feat/lo-que-el-ojo-no-ve`)

- `scripts/build_hidden_layers.py --lakes-kml <KML de Siegfried2021-GRL>` publica en `science/`: lagos subglaciales activos
  (131, Siegfried y Fricker 2018), lecho bajo el hielo (BedMachine v4.1, cada 40 km), candidatos de lagos por ML (4.140 celdas,
  percentil ≥ 99, AUC 0,878 por bloques de 250 km; sin velocidad del hielo, casi no marca Vostok), 10 sitios de patrimonio
  hallados con lidar/muones/radar/sonar (nivel de sitio, 0,01°) y naufragios HSM 93 y 95. Grupo nuevo `hidden` en
  `lib/living/catalog.ts`. Detalle y límites: `research/hidden_structures/README.md`.
- Pendiente: inventario de lagos por radar (figshare y npolar bloqueados en el entorno), pecios mundiales y el modelo global
  de «patrones de vida humana previa» (paso aparte).

## Anomalías LSTM de nivel del mar (9 dic 2026)

- Código: `services/backend/app/ocean/anomaly.py` (LSTM 2×80, dropout 0,3, EWMA, umbral no paramétrico, poda p=0,13),
  `sea_level_anomaly.py`, job `anomalies` en `scripts/run_ocean_forecasts.py` y `ocean-forecasts.yml` (cron 07:37 UTC,
  torch CPU, timeout del workflow 45→90 min). Productos `live/ocean/sea_level_anomalies.{json,geojson}` con SHA-256 en
  `index.json`. Pruebas `services/backend/tests/test_anomaly.py` (8; la del LSTM se omite sin torch).
- Validación: `scripts/benchmark_telemanom.py` + `.github/workflows/telemanom-benchmark.yml` (20 fragmentos, en PR y
  manual) sobre los 82 canales SMAP/MSL etiquetados por NASA JPL; espejo HF `appleparan/telemanom@2d22e106` con SHA-256
  LFS por archivo y longitudes contra `labeled_anomalies.csv@2e6c5b6c` (SHA-256 `057ce2d6…`). Run 48383418554
  (81 canales, 82 filas de etiquetas porque P-2 aparece dos veces): SMAP precisión 87,3 % / recall 79,7 % (artículo
  85,5/85,5); MSL 69,6/44,4 (artículo 92,6/69,4); total 82,6/67,6 (artículo 87,5/80,0). Resultado en
  `research/telemanom_benchmark/results.json`, SHA-256 `e8bf11cee5e1fb7c9304c7d3ede9ed9cd4ceed353ab0ea9a0b385b1919d8e363`.
  Pendiente: entender por qué MSL rinde menos que en el artículo.
- Primera corrida de nivel del mar (UHSLC hasta 2026-10-31; misma salida en dos corridas): Faraday 11 candidatos,
  Prat 4 (salto de 1,22 m el 2026-06-09), Ushuaia 4, Stanley 1, Deseado 15. LSTM supera a la persistencia a 1 h en
  Faraday (+3 %), Ushuaia (+20 %) y Deseado (+9 %); no en Prat (−33 %) ni Stanley (−9 %), y la ficha lo dice.
  Sin etiquetas expertas: candidatos para revisión. Detalle en `docs/OLEA_PRONOSTICO_OCEANICO_ML.md`.
- Mapa: `apps/web/src/lib/sea-level-anomaly-layer.ts` (Ambiente › Nivel del mar), ficha con jurisdicción real
  (la genérica ponía «Tratado Antártico» a Puerto Deseado). Comprobación `apps/web/scripts/check-sea-level-anomalies.mjs`.
- Hasta que el job corra en producción, la capa pedirá un archivo que aún no existe en Pages: lanzar
  `ocean-forecasts.yml` con `jobs=anomalies` tras fusionar.

## Física del agua en Spilhaus One Ocean (9 dic 2026)

- Antes: la capa «Corrientes» eran 93 muestras puntuales de una instantánea (2026-11-28) extrapoladas en línea recta
  24 h; a escala del mapa la deriva (~17 km) era invisible y se veían puntos fijos. No había campo ni advección.
- Ahora: `scripts/build_spilhaus_currents.py` pide a Open-Meteo Marine la corriente superficial total de MeteoFrance SMOC
  0,08° (euleriana + oleaje + marea) para UNA hora válida, en 4.987 puntos oceánicos (cada 2,5° al sur de 40° S, 3° hasta
  66° N, 3×6° en el Ártico), con ritmo ≤400 coordenadas/min. Interpola (IDW, 6 vecinos, ≤450 km) a una malla Spilhaus
  181×181 y calcula la velocidad proyectada midiendo el desplazamiento ESRI:54099 de un paso geodésico de 10 km.
  Producto: `spilhaus_currents.json` (metadatos + las 4.865 muestras crudas) y `spilhaus_currents.bin` (int16, planos
  vx, vy, u, v en mm/s), ambos en `scientific_products.json`. Hora válida 2026-12-09T15:00Z; 17.588 nodos con dato;
  rapidez mediana 0,22 m/s, p95 0,61, máx 1,58. Requiere pyproj ≥3.8 (PROJ ≥9.6 trae Spilhaus); caché cruda en
  `<OLEA_DATA>/ocean_cache/spilhaus_currents/<hora>/` (esta corrida quedó en la nube, no en `C:\AMOH\data`).
- Web: `apps/web/src/lib/ocean-current-field.ts` (interpolación bilineal con costa, RK2 punto medio con subpasos,
  partículas en arreglos planos que se renuevan al salir del agua o de la vista). `OneOceanCanvas.tsx`: 1.200–4.500
  trazadores con estela por desvanecimiento, color por rapidez real (6 tramos), escala declarada «1 s ≈ N días de deriva»
  (36 px/s para 0,3 m/s a cualquier zoom), líneas de corriente estáticas con `prefers-reduced-motion`, corriente al hacer
  clic, leyenda con fuente y límites (no es pronóstico; muestreo 2,5–3° no resuelve remolinos). Respaldo: si falta el
  campo vuelve a las 93 muestras.
- Visual: nombres de océanos y paso Drake, rótulos con halo encima de las capas animadas, costa más legible, viñeta en
  pantalla y relieve IBCSO al 85 %.
- Comprobación física: en el paso Drake (50–60° S, 70–55° O) el flujo medio de las muestras va al este (u = 0,19 m/s,
  Corriente Circumpolar); al clic en el Pacífico sur ecuatorial da 0,30 m/s hacia 278° (Corriente Ecuatorial del Sur).
- Rendimiento (Chromium headless sin GPU): 1280×800 sin corrientes 43 fps, con trazadores 25 fps; 390×844 con trazadores 52 fps.
- Refresco diario (13 dic 2026, rama `claude/project-thread-az0oac`): job `currents` en `ocean-forecasts.yml`
  (cron 10:07 UTC, Python 3.12 solo para ese job por pyproj ≥3.8) que publica `live/ocean/spilhaus_currents.{json,bin}`
  con SHA-256 en `index.json`. Lógica movida a `services/backend/app/ocean/spilhaus_currents.py`; el script queda como
  envoltorio para la copia estática. La web prefiere la copia diaria y cae a `data/science/` si falta o si el `.bin` no
  coincide con `bin_sha256`. Pendiente tras fusionar: lanzar el workflow con `jobs=currents` y comprobar en Pages que el
  canvas marca `data-current-field-source="live"`. Riesgo: ~5.000 llamadas diarias a Open-Meteo que se suman a
  `navigation` (cada 3 h) en el límite gratuito por IP; si falla con HTTP 429, queda el error en `index.json`.

## Piloto espacial de hielo

- Origen: Sentinel-1 EW GRD HH+HV (15 escenas de ASF) y OSI-438 (25 km, inicio 2025-08-01). Referencia de persistencia con 2.642 celdas por plazo y MAE de 3,98 / 5,80 / 6,73 puntos porcentuales a 1 / 3 / 7 días. El JSON local registra los SHA-256 de los insumos.
- Entornos de investigación externos al checkout y sin cambios en productos publicados.
- Validación: 28 productos científicos, 61 pruebas de backend, compilación web y nueve mapas de calor con hashes correctos. El chequeo de Quantarctica conserva el fallo de base asociado al archivo de costa ausente.

- Revisión sobre `81cbfd19`: instalación mínima, ejecución desde caché sin red y cruce por día UTC entre las fechas OSI-438 y los IDs de ASF. Corrida fresca y repetición offline con hashes y métricas idénticos. ASF devolvió 15 escenas en la ventana; 0 / 2 / 1 candidatas en las fechas de verificación a 1 / 3 / 7 días.
- Verificación de la revisión: 28 productos científicos, 61 pruebas backend, build web y nueve capas polares con hashes en Edge. Las 18 capas Quantarctica se verificaron con una copia temporal que combina los activos de Pages `241ba4b1` y las isóbatas versionadas del checkout.

## Pronóstico oceánico y monitoreo (9 dic 2026)

- Código: `services/backend/app/ocean/` (`sea_ice`, `sea_level`, `marine`, `cameras`, `open_media`, `vision`, `common`);
  ejecutable `scripts/run_ocean_forecasts.py`; workflow `.github/workflows/ocean-forecasts.yml` (cada 3 h navegación y
  cámaras, cada 6 h nivel del mar y medios, diario hielo) que publica en `pb124-pages:olea/data/live/ocean/` con
  `index.json` (SHA-256 por producto). Página `/pronostico` (`OceanForecastPage.tsx`), enlazada desde el menú.
- Documento: `docs/OLEA_PRONOSTICO_OCEANICO_ML.md` (resultados medidos, datos que faltan, repos).
- Hielo (NSIDC G02135 v4, prueba 2017–2026): ML (corrección sobre persistencia amortiguada) gana a +1 d en los 6
  sectores (17–27 %) y en Weddell hasta +14 d; en el resto gana la persistencia amortiguada y es la que se publica.
- Nivel del mar (UHSLC, ERA5, IOC, Open-Meteo): referencia y filtro de picos causales, con rezagos de viento
  alineados entre evaluación y operación. Las cifras anteriores se retiraron hasta verificar el recálculo.
  Base Prat sigue bloqueada por calidad.
- Cámaras: 4/4 detecciones COCO de «barco» en la primera muestra fueron falsos positivos (icebergs en Palmer, tanque en
  McMurdo) → se publican como candidatos sin validar y se marcan objetos fijos por persistencia. Nunca personas.
  Webcams sin licencia de republicación verificada: solo métricas, hora, SHA-256 y enlace.
- Medios: iNaturalist y Commons (CC0/CC BY/CC BY-SA); Flickr con secreto `FLICKR_API_KEY`. Bug corregido antes de
  publicar: el filtro dejaba pasar CC BY-NC. Instagram/Facebook/X/TikTok excluidos del catálogo público.
- `CameraWall.tsx` mostraba telemetría escrita a mano (temperatura, viento, hielo, profundidad) en 16 cámaras y
  valores de respaldo inventados: eliminados (ahora «—»). Sus licencias declaradas y `live_webcams.geojson` /
  `research_vessel_webcams.geojson` (activos de pb124-pages) siguen sin verificar: pendiente.
- Dependencias: `services/backend/requirements-ocean.txt` (numpy<2 por pandas 2.2.0); torch/torchvision CPU solo en el
  workflow. CI de backend instala requirements-ocean.

## Auditoría y física Mapped Earth (9 dic 2026)

- **Física Mapped Earth** (`fluid-migration-engine.ts`, `OneOceanCanvas.tsx`): reimplementación propia del modelo de
  https://mapped.earth/migrations sobre fijos reales RAATD. Reloj anual fraccional (2·velocidad días/s, paso ≤0,1 s,
  sincronizado con el control de día y detenido en pausa); cada individuo se mueve por las fechas de sus fijos
  (interpolación en el tiempo sobre la curva; velocidad constante entre fijos diarios, y los fijos del mismo día se
  reparten por distancia porque RAATD solo trae fecha); estela = 6 posiciones pasadas (longitud min(6 d, 0,75·días/s)),
  opacidad (1−v)^2,5·0,45, aclarado hasta v=0,3, cabeza al 70 %. Recorridos de años distintos se pliegan en un ciclo
  anual (explicado en el panel). Capa base de recorridos atenuada (0,13 / marcadores 0,3) para que lea el movimiento.
  Rendimiento en Chromium headless: 20→34 fps (1280×800) y 33→56 fps (390×844).
- Bugs corregidos en el motor: `catmullRomCurve` no llegaba al último fijo y duplicaba el primero; `rawFixes`
  mezclaba puntos de gran círculo con fechas copiadas (ahora `densified: true`, sin duplicar el destino).
- Prueba nueva `pnpm --filter @amoh/web test:engine` (en CI): 2.299 individuos, 63.616 fijos fechados reproducidos exactamente.
- **Pipeline KU versionado**: `run_ku_block_cv_2deg.py` importaba `app.services.geophysics_*` de `C:\AMOH\backend`
  (fuera del repo). Ahora viven en `services/backend/app/services/` con `run_khalifa_pipeline.py`,
  `run_ku_nasa_calibration.py`, `build_ku_derived_predictors.py`, `prithvi_antarctic_check.py`, `download_geophysics.py`
  y `scripts/EJECUTAR_KHALIFA_NASA.bat`. Datos crudos fuera del repo: variable `OLEA_DATA` (por defecto `C:/AMOH/data`).
  Veredicto: por debajo de la media de entrenamiento ya no dice «falla ambas compuertas» con habilidad positiva frente a
  k-NN. Pruebas con fixtures signal/nosignal (solo test, en tmp). CI instala `requirements-geophysics.txt`.
- `build_spilhaus_context.py` tenía texto con doble codificación UTF-8: el JSON publicado está bien, pero regenerarlo
  habría publicado mojibake. Corregido sin tocar datos públicos.
- `.gitignore`: ahora cubre `.env.*` (salvo `.env.example`), `.private/`, `*DO NOT SEND*`, `.mcp.json`,
  `.claude/settings.local.json` y los registros `khalifa_*run.log` (en `C:\AMOH` había archivos de credenciales sin ignorar).
- Repos externos candidatos: `docs/OLEA_REPOS_EXTERNOS_2026-12.md`.
- Carpeta local `C:\AMOH`: sigue en la rama vieja `pb124-meri-deploy-20261001-181027` con cambios sin commitear;
  no se tocó. Git allí deja `.lock` porque el puente no puede borrar archivos.
- Ningún archivo de `apps/web/public/data/` cambió en este bloque.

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

## Gemelo 3D polar en el Globo (4 dic 2026)

- Aplica al mapa la parte reproducible hoy de la arquitectura «OLEA Visión 3D» (ocupación volumétrica + render): `world-polar-twin.ts`, sección «Gemelo 3D polar» dentro de «Explorar la Tierra».
- Relieve IBCSO v2 (superficie de hielo y fondo marino, media de bloques 4×10 celdas, ≈0,106° × 0,043°) como `CustomHeightmapTerrainProvider` con exageración vertical ×1–×25. Al norte de 50° S el globo queda a nivel del mar mientras el modo está activo; el último grado antes del borde norte se suaviza solo como costura visual. Al desactivarlo se restaura el terreno base, incluido el proveedor Esri si terminó de validarse mientras IBCSO estaba activo.
- Sección de ocupación BedMachine v4.1: roca / agua / hielo apoyado / hielo flotante a lo largo de un corte trazado con dos clics o de 4 cortes predefinidos (Ross, Larsen C, Pine Island, Vostok; composición de clases verificada en los datos). 360 muestras equidistantes por corte con el intervalo real indicado en pantalla. Malla de 5 km, vecino más cercano, sin interpolación. El navegador comprueba el SHA-256 del payload antes de descomprimirlo.
- Nada inferido por red neuronal: las redes A (océano volumétrico desde satélite) y B (BEV de hielo desde cámara de buque) siguen bloqueadas por falta de GPU, licencia de OceanDepths sin confirmar y ausencia de video calibrado con NMEA.
- Móvil: el panel «Explorar la Tierra» quedaba tapado por la franja FLIR/NVG a 390×844 (`bottom:126px` frente a franja hasta 146 px); ahora `bottom:160px` y alto máximo `100dvh − 240px`.
- Comprobación local `apps/web/scripts/check-polar-twin.local.mjs`: corte Ross = 1.272 km (océano 326, flotante 776, apoyado 152 km; hielo máx. 1.032 m; mayor columna de agua bajo el hielo 514 m; lecho mín. −904 m) en 1280×800 y 390×844, sin errores de consola del módulo ni scroll horizontal.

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
| `science/multispecies_migrations.json` | 2.299 recorridos / 17 especies / 84.028 posiciones | `64126a3d7cdfe2320f2edfbf791e7ecf94ac51b3614141b56692a5317deb811d` | RAATD vía Quantarctica v4 · profundidad de IBCSO v2 bed · `scripts/build_multispecies_migrations.py` |
| `science/polar_twin_ibcso_surface.bin` (+ `.json`, `2194067024d0e5be28cda1b179ce3093729a2f412fdb22a39a12d5a3feb4174c`) | 3.381 × 939 celdas, −8.300 a 4.410 m | `ce021339a82783233fee2ddbc93acd3cc931236c765dc4b55ca14b7854aca7e5` | IBCSO v2 ice-surface WGS84 (doi:10.1594/PANGAEA.937574; entrada SHA-256 `c1520e5d…`) · `scripts/build_polar_twin.py --data C:\AMOH\data` |
| `science/polar_twin_bedmachine.bin` (+ `.json`, `10817d50f465a8efde8aa02b1b3335063cfdc63c49c8bc4718ce4ba19cd272b0`) | 1.333 × 1.333 columnas a 5 km (60.710 de hielo flotante, 479.922 apoyado) | `f59d796edeef8ba411a27516140fb57e140f2766388a21bcb4da920000012d3e` | BedMachine Antarctica v4.1, NSIDC-0756 (entrada SHA-256 `6bd08dbb…`) · ídem; salida reproducible byte a byte |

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
| Relieve IBCSO a 500 m en Cesium 3D | resuelto a ≈4,5 km con `CustomHeightmapTerrainProvider` (Gemelo 3D polar); falta resolución nativa | teselas quantized-mesh de IBCSO v2 (cesium-terrain-builder) |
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

- [Codex | 2026-12-09 03:45 | codex/antarctic-sea-ice-pilot | scripts de instalación y piloto espacial, docs/OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | comprobar preprocesamiento de las escenas ASF y comparar pronósticos Copernicus archivados contra OSI-438]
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

- [Codex | 2026-12-03 23:40 | feat/fluid-multispecies-migrations | generadores y productos RAATD, Spilhaus, Cesium, mapa base, rutas Pages, pruebas Playwright | integrar el PR en main tras CI y comprobar Pages en escritorio y móvil] Base main 3516c632. 1.804 recorridos de 9 especies, incluidos 750 despliegues de aves SCAR; SHA-256 de multispecies_migrations.json 24ef1a74d0c9d4475095ffbacf590d56c3e9bac9e718f4fe6737baf99e6ab0dd. Stock reproductivo con fuente independiente en 16 de 57 recorridos de jorobada (14 E1, 2 G); SHA-256 de spilhaus_fields.json 3842767a9d85f4d18626c86bd3c580f5901926684b5f4d69482dfedaec28bd44. Verificados 24 productos, 18 activos Quantarctica, 31 pruebas backend, builds web y Pages, y 9 capas de calor. Medición local final con corrientes y todos los recorridos: 59,3 FPS y p95 de 16,8 ms de cuadro tanto a 1280×800 como a 390×844 (Edge sin interfaz, 3 s por tamaño); objetivo de 60 FPS sostenidos pendiente. Consola local del globo con 502 del proxy de desarrollo y error MapLibre pendiente de reevaluar en Pages. Deriva pasiva de 24 horas a velocidad constante por muestra de Open-Meteo; animación animal independiente, sin pronóstico ni validación hidrodinámica.

- [Codex | 2026-12-03 23:51 | feat/fluid-multispecies-migrations | useMapLayers.ts, AGENT_SYNC_STATE.md | fusionar el ajuste y repetir la prueba estricta del globo en Pages] PR #58 integrado en main 3d0eefd4 y hashes de ambos productos verificados en Pages. Corredores activos en ambos tamaños, con 56,3 FPS en 1280×800 y 50 en 390×844. La consola inicial registró tres errores 404 de tráfico y una serialización de MapLibre. El ajuste usa únicamente datos GeoJSON recuperados o en caché y evita el reintento de una URL fallida desde el worker. Validados 24 productos, 18 activos Quantarctica, 31 pruebas backend y 9 capas de calor en Pages.

- [Codex | 2026-12-03 23:53 | feat/fluid-multispecies-migrations | cesium-sat-orbital-v16.ts, world-explorer.ts, world-explorer.css, AGENT_SYNC_STATE.md | verificar el modo Explorar la Tierra en Pages cuando la rama se integre en main] Base main 3d0eefd4. Exploración global sobre Cesium con salto por coordenadas, posición y altura elipsoidal de cámara, teclado y controles táctiles. Edge verificó coordenadas y movimiento en escritorio y móvil de 390 px, así como salida a Mercator. Build web aprobado, 31 pruebas backend, 24 productos SHA-256, 18 activos Quantarctica y 9 capas de calor aprobados. Sin cambios de productos científicos.

- [Codex | 2026-12-04 00:00 | feat/fluid-multispecies-migrations | cesium-sat-orbital-v16.ts, world-explorer.ts, AGENT_SYNC_STATE.md | verificar inicio, actualización y fin del seguimiento con posiciones recientes al restablecerse el tráfico polar] Base de trabajo 5880291a, main 3d0eefd4. Cámara de seguimiento para reportes AIS/ADS-B con fecha de la posición, caducidad de 15/5 min, liberación por navegación manual y sin extrapolación. Aprobados build web, 24 productos SHA-256, 18 activos Quantarctica, 31 pruebas backend y 9 capas de calor en Edge. El módulo cargó en Edge; Open Waters devolvió 0 buques elegibles y la captura ADS-B 0 posiciones. API ADS-B local indisponible. Recorrido con un blanco real pendiente. Sin cambios de productos científicos.

- [Codex | 2026-12-04 00:31 | feat/fluid-multispecies-migrations | cesium-sat-orbital-v16.ts, world-explorer.ts, world-explorer.css, AGENT_SYNC_STATE.md | verificar relieve y leyenda en Pages tras integrar la rama en main] Base de trabajo 1cfdb8c9 y main e56945aa. Relieve e imágenes multirresolución Esri, vista oblicua, luz solar y leyenda de cinco elementos. Edge verificó la atribución y teselas en 1280×800 (96 imágenes, 6 teselas de relieve) y 390×844 (91 imágenes, 6 teselas de relieve) sin errores JavaScript de página. Verificados 24 productos SHA-256, 18 activos Quantarctica, 31 pruebas backend y 9 mapas de calor. Sin cambios en productos científicos.
  TypeScript aprobado. Vite compiló en el reintento (45,72 s), con avisos de fuentes y tamaño de los paquetes.

- [Codex | 2026-12-04 00:54 | feat/fluid-multispecies-migrations | cesium-sat-orbital-v16.ts, tactical-vision.ts, world-explorer.ts, world-explorer.css, world-flight-heat.ts, AGENT_SYNC_STATE.md | verificar la vista dron en Pages después de integrar la rama] Base 92c36592 y main e56945aa. Cámara oblicua y cenital sobre el foco actual, filtros visuales FLIR/NVG y capas científicas bajo demanda con una textura compartida. Edge validó ambas cámaras, los filtros, la carga y la separación de paletas en 1280×800 y 390×844. KRILLBASE 1.673 celdas, RAATD 1.151 y NOAA NCEI 109. Validados 24 productos SHA-256, 18 activos Quantarctica, 31 pruebas backend y nueve capas con hashes públicos. Sin cambios en los archivos de datos. Build web aprobado (Vite 61 s).

- [Claude (Cowork) | 2026-12-04 03:40 | feat/fluid-multispecies-migrations | scripts/build_polar_twin.py (nuevo), apps/web/src/lib/world-polar-twin.ts (nuevo), world-explorer.ts, world-explorer.css, cesium-sat-orbital-v16.ts, apps/web/scripts/check-polar-twin.local.mjs (nuevo), science/polar_twin_{ibcso_surface,bedmachine}.{bin,json}, scientific_products.json, AGENT_SYNC_STATE.md | integrar la rama en main y verificar en Pages el Gemelo 3D polar (relieve IBCSO y corte Ross) en escritorio y 390×844] Base a4771be4. 28 entradas del manifiesto científico, 18 activos Quantarctica, pytest 25 ok / 6 skip (contenedor sin dependencias opcionales), build web aprobado, check-polar-heatmaps 9 capas y hashes públicos, check-polar-twin en ambos tamaños.

- [Codex | 2026-12-04 22:04 UTC | feat/fluid-multispecies-migrations | world-polar-twin.ts, world-flight-heat.ts, AGENT_SYNC_STATE.md | reconciliar los seis conflictos con origin/main 585d4957 antes de integrar y repetir los checks de navegador] Correcciones de PR #59 sobre 006113ac. Sin cambios a productos ni hashes. Aprobados 28 productos científicos, 18 activos Quantarctica, pytest 31/31 con Python 3.11, build web, 9 mapas de calor y gemelo polar con Edge en 1280×800 y 390×844. Ambos binarios originales se decodifican y se rechazan copias sin gzip o alteradas. La consola del servidor estático registró 404 de otros recursos. Cambios locales.
- [Codex | 2026-12-04 00:01 | codex/pages-globe-geojson | cinematic-orbit-gods-eye-v12.ts, AGENT_SYNC_STATE.md | integrar tras CI y ejecutar prueba estricta del globo en Pages] PR #60 integrado en 47973a86 y publicado. Se eliminaron los tres 404 de tráfico y la consola de escritorio pasó. En móvil quedaba una serialización intermitente: el modo orbital reenviaba instancias de querySourceFeatures al worker. Se exportan ahora objetos GeoJSON planos. Hashes científicos sin cambios.

[CODEX | 2026-12-04 00:07:12 UTC | codex/pages-globe-geojson | cinematic-orbit-gods-eye-v12.ts | Verificar en Pages la consola estricta del globo en escritorio y móvil con satélites sin ID.]

[CODEX | 2026-12-04 00:09:31 UTC | codex/pages-globe-geojson | cinematic-orbit-gods-eye-v12.ts | Verificar copia de propiedades de vector tile para el worker de MapLibre en Pages.]

- [Codex | 2026-12-04 14:19 | codex/publish-world-flight | MapPage.tsx, cesium-sat-orbital-v16.ts, tactical-vision.ts, world-explorer.ts, world-explorer.css, world-flight-heat.ts, AGENT_SYNC_STATE.md | comprobar Mundo 3D y Vista dron en Pages tras el despliegue] Integración aislada sobre main e56945aa de la exploración, el seguimiento, el relieve y las capas de a4771be4. Entrada Mundo 3D en el selector del Observatorio. El gemelo polar de la rama de desarrollo queda en su PR independiente. Sin cambios de productos científicos.

- [Codex | 2026-12-04 15:17:31 UTC | codex/migration-particles | OneOceanCanvas.tsx, build_multispecies_migrations.py, check-fluid-migrations.local.mjs, multispecies_migrations.json, scientific_products.json | Verificar en Pages los 84.028 puntos, el filtro y las corrientes.]

  RAATD: 2.299 recorridos / 17 especies; 495 recorridos de ocho aves añadidos. SHA-256: 64126a3d7cdfe2320f2edfbf791e7ecf94ac51b3614141b56692a5317deb811d. Verificados 24 productos, 18 capas Quantarctica y 9 mapas de calor. Foca de Ross (PANGAEA.929949): descarga de series individuales bloqueada por HTTP 429/503; sin publicación. Rama aislada desde main para evitar conflictos del globo con la rama compartida.

- [Codex | 2026-12-04 21:37 UTC | codex/olea-release-readiness | apps/web/src/index.css, world-explorer.ts, world-flight-heat.ts, AGENT_SYNC_STATE.md | Base main 67b94ff4. Corregidos controles de teclado, repintado de calor y rutas de fuentes. Backend 31/31; manifiesto 24; Quantarctica 18; mapa local 9 capas y SHA-256; dron 3 productos a 1280 y 390 px. Validar el artefacto de Pages y verificar publicación en la URL del Observatorio.]

- [Codex | 2026-12-04 21:49:38 UTC | codex/map-motion | OneOceanCanvas.tsx, useMapLayers.ts, world-explorer.ts, AGENT_SYNC_STATE.md | Base main ff57e9ee, rama de publicación aislada de la integración polar. Backend 31 pruebas, manifiesto 24 productos, Quantarctica 18 capas, mapa polar 9 capas con SHA-256, escritorio 2.299 trayectorias a 54 FPS en prueba local. Sin cambios científicos en los datos. Completar build y revisión móvil, verificar CI y el despliegue en Pages.]

- [Codex | 2026-12-04 22:01 UTC | codex/one-ocean-motion-fixes | apps/web/src/components/OneOceanCanvas.tsx, AGENT_SYNC_STATE.md | revisión local sobre main@585d4957: fundido premultiplicado y reloj a FPS bajos corregidos; Chromium (fundido, interrupción, 10 FPS y regreso de pestaña), build web, datos públicos (24 productos), heatmaps (9 capas) y backend (25 pasan, 6 omitidas) verificados. Quantarctica --check señala coastline ausente o cambiado en el checkout. Siguiente: resolver la discrepancia del recurso coastline por separado y publicar la rama si se autoriza.]

- [Codex | 2026-12-04 21:56:35 UTC | codex/repository-audit | docs/OLEA_REPOSITORY_AUDIT.md, AGENT_SYNC_STATE.md | Base 585d4957. Backend 31, build y lint correctos, 24 productos, 18 activos Quantarctica, nueve capas y 2.299 trayectorias; Pages fa7d55fe verificado. Solicitar revisión en GitHub y dar seguimiento a los hallazgos.]

- [Codex | 2026-12-04 22:03:47 UTC | codex/repository-audit | docs/OLEA_REPOSITORY_AUDIT.md, docs/OLEA_CONTINUOUS_IMPROVEMENT.md, AGENT_SYNC_STATE.md | Base 585d4957. Inventario 479 archivos, 22 operaciones FastAPI y 18 con llamadas directas en pruebas. Backend 31, build correcto, 24 productos, 18 activos Quantarctica y 9 capas polares públicas verificadas. Incorporadas dos observaciones Copilot Lite del PR 68. Confirmar exposición del backend y abrir el bloque de autorización y privacidad.]

- [Codex | 2026-12-04 22:09 UTC | codex/repository-audit | AGENT_SYNC_STATE.md | Verificar los checks de GitHub del PR #68.] Integración de main 7659bbfb en eb85a69c. Resuelto el conflicto del historial conservando ambas aportaciones. Verificados 24 productos científicos y 18 activos Quantarctica. El diff del PR sigue siendo documental.

- [Codex | 2026-12-04 22:14 UTC | feat/fluid-multispecies-migrations | AGENT_SYNC_STATE.md, scientific_products.json, cesium-sat-orbital-v16.ts, world-explorer.css, world-explorer.ts, world-flight-heat.ts, check-polar-twin.local.mjs | comprobar los checks del PR #59 en GitHub.] Integración de main acb59f23 sobre 23025ab5. Conservados los controles y el fundido de main, el gemelo polar y los hashes de ambos productos binarios y sus metadatos. Validados 28 productos, 18 activos Quantarctica, 31 pruebas backend, build web, 9 mapas de calor y gemelo polar en Edge a 1280×800 y 390×844. El servidor estático local registró 404 de otros recursos.

- [Codex | 2026-12-04 22:20 UTC | feat/fluid-multispecies-migrations | world-polar-twin.ts, world-explorer.ts, cesium-sat-orbital-v16.ts, build_polar_twin.py, check-polar-twin.local.mjs, AGENT_SYNC_STATE.md | comprobar el PR #59 en GitHub y verificar el gemelo polar en Pages tras la integración.] Correcciones sobre 0e00261a. Se conserva Esri cuando termina de validar con IBCSO activo y se indica el intervalo real de cada sección (Ross: 3,54 km, malla de 5 km). Regenerados ambos binarios y ambos JSON desde los datos crudos en Windows con los cuatro SHA-256 idénticos. Aprobados 28 productos, 18 activos Quantarctica, 31 pruebas backend, build web, 9 mapas de calor y gemelo polar en Edge a 1280×800 y 390×844. El servidor estático registró 404 de otros recursos.

- [Claude Code | 2026-12-09 01:18 UTC | fix/olea-audit-mapped-earth-physics | fluid-migration-engine.ts, OneOceanCanvas.tsx, test-fluid-migration-engine.mjs, services/backend/app/services/*, services/backend/tests/{test_geophysics_ml.py,make_geophysics_fixtures.py}, scripts/{run_khalifa_pipeline,run_ku_nasa_calibration,build_ku_derived_predictors,prithvi_antarctic_check,download_geophysics,run_ku_block_cv_2deg,build_spilhaus_context}.py, scripts/EJECUTAR_KHALIFA_NASA.bat, ci.yml, .gitignore, .gitattributes, docs/OLEA_REPOS_EXTERNOS_2026-12.md | revisar checks del PR, fusionar y verificar la animación en producción; después, decidir si republicar science/ku_validation.json con A2 (registro SHA).] Base 8d854f0c. 35 pruebas backend, typecheck, lint sin errores, build y build:pages, 28 productos, 18 activos Quantarctica, 9 capas polares + hashes, check-fluid-migrations y check-globe-multispecies en 1280×800 y 390×844.

- [Codex | 2026-12-09 03:27 UTC | codex/meta-research-access | OLEA_SOLICITUD_ACCESO_META.md, AGENT_SYNC_STATE.md | revisar la propuesta y presentar la solicitud formal por el canal de Meta.] Base ace63036. Cambio documental sin código ni datos nuevos.

- [Codex | 2026-12-09 03:54:58 UTC | codex/meta-research-access | docs/OLEA_SOLICITUD_ACCESO_META.md, AGENT_SYNC_STATE.md | revisar con la institución el periodo y área de estudio, presentar la solicitud y ejecutar el piloto cuando se autorice el acceso.] Sobre 1248c518. Adaptación documental del protocolo de Nascimento y Noernberg. Sin cambios de código ni de productos o hashes. Validados 28 productos científicos, build web, 9 mapas polares con SHA-256 y 35 casos backend. Quantarctica --check señala el recurso de Pages coastline ausente o cambiado.

- [Codex | 2026-12-09 23:39 UTC | codex/meta-research-access | AGENT_SYNC_STATE.md | verificar los checks del PR #72 y revisar la solicitud con la institución.] Integración de main 555fdd70 en 36b17d49. Conservadas las entradas de ambas ramas. Verificados 41 productos, 9 mapas polares y sus SHA-256 en Pages, compilación web y backend en Python 3.11 (68 aprobadas, 1 omitida). Quantarctica sigue señalando el activo coastline de Pages. Sin cambios en código ni datos del PR.

- [Claude Code | 2026-12-09 | feat/ocean-forecast-ml-cameras | services/backend/app/ocean/*, scripts/run_ocean_forecasts.py, .github/workflows/ocean-forecasts.yml, ci.yml, requirements-ocean.txt, tests/test_ocean.py, OceanForecastPage.tsx, App.tsx, MenuSheet.tsx, CameraWall.tsx, check-ocean-forecast.local.mjs, docs/OLEA_PRONOSTICO_OCEANICO_ML.md | tras fusionar #70 y este PR, lanzar ocean-forecasts.yml manualmente (workflow_dispatch) para la primera publicación y revisar /pronostico en producción; luego etiquetado de candidatos de cámaras y validar licencias de CameraWall.]

- [Codex | 2026-12-09 03:25 UTC | feat/ocean-forecast-ml-cameras | ocean-forecasts.yml, OceanForecastPage.tsx, common.py, marine.py, sea_level.py, test_ocean.py, OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | verificar CI del PR #71 y recalcular nivel del mar con cobertura ERA5 completa.] Correcciones sobre head 47b946db y base del PR cff768cd. Verificados 61 tests backend, build web, 28 productos, 9 mapas polares en navegador y 18 capas Quantarctica con los activos de Pages. Sin cambios a datos públicos. Análisis de Instagram pendiente de una sesión autorizada en el entorno seguro de Meta.

- [Codex | 2026-12-09 03:57:30 UTC | codex/antarctic-sea-ice-pilot | scripts/run_sea_ice_spatial_pilot.py, scripts/setup_sea_ice_research.py, docs/OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | Verificar los checks de GitHub del PR #74 sobre el nuevo commit.]

- [Codex | 2026-12-09 14:52:23 UTC | codex/antarctic-sea-ice-pilot | build_polar_research_layers.py, polar_research_products, biblioteca del Observatorio, 11 GeoJSON, scientific_products.json, check-polar-research.mjs, OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | Tras integrar el PR, verificar las 11 capas en Pages y conseguir pronósticos CryoCast para las fechas OSI-438 del piloto. ] Base 240ea2e9; SHA-256 del manifiesto 4a6dcf4b4f14cc063d320ce6b22ef2f9673b8283c77545bdf1f8e8e7ce2e3c48. Regeneración reproducible; 39 productos, 18 activos de Quantarctica con el árbol de Pages, 61 pruebas backend, build web, 9 mapas polares, 11 capas de investigación y 7 enlaces fijados verificados en Edge.

- [Codex | 2026-12-09 17:17:37 UTC | codex/antarctic-sea-ice-pilot | scripts/{run_sea_ice_spatial_pilot,build_polar_research_layers}.py, apps/web/{src/hooks/useMapLayers.ts,src/lib/polar-research-layers.ts,scripts/check-polar-research.mjs}, docs/OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | comprobar las 11 capas en Pages tras la integración del PR #74.] Correcciones sobre a68d3a83. Piloto offline con 2.642 pares por plazo y MAE de 3,98/5,80/6,73 pp. Manifiesto SHA-256 4a6dcf4b4f14cc063d320ce6b22ef2f9673b8283c77545bdf1f8e8e7ce2e3c48. Regeneración idéntica y conservación de los hashes al simular fallo de ASF o bloqueo durante el reemplazo. Backend 61 tests, build web, 39 productos, 9 mapas de calor, 11 capas de investigación y 7 enlaces verificados en Edge. Quantarctica 18 activos con el árbol de Pages, costa ausente en el checkout.

- [Claude Code | 2026-12-09 15:40 UTC | feat/spilhaus-water-physics | scripts/build_spilhaus_currents.py, apps/web/src/lib/ocean-current-field.ts, apps/web/scripts/test-ocean-current-field.mjs, OneOceanCanvas.tsx, one-ocean.css, apps/web/package.json, ci.yml, public/data/science/{spilhaus_currents.json,spilhaus_currents.bin,scientific_products.json}, AGENT_SYNC_STATE.md, docs/OLEA_PRONOSTICO_OCEANICO_ML.md | revisar y fusionar el PR; luego añadir el refresco diario del campo SMOC a ocean-forecasts.yml.] Verificados validate_public_data (30 productos), Quantarctica (18), 61 tests backend, test:engine (+ corrientes), build web y check-polar-heatmaps local (9 capas).

- [Codex | 2026-12-09 17:31:50 UTC | feat/spilhaus-water-physics | ocean-current-field.ts, OneOceanCanvas.tsx, test-ocean-current-field.mjs, AGENT_SYNC_STATE.md | revisar los checks del PR #75 antes de integrar.] Correcciones sobre c90dc34f (base del PR 2e41c252): RK2 rechaza extremos sin cobertura y la animación integra el tiempo visible con subpasos adicionales en fotogramas lentos. Regresiones de costa y avance a 10 FPS aprobadas. Verificados test:engine, 61 pruebas backend, build web, 30 productos científicos, 18 activos Quantarctica y 9 capas de calor con hashes en Edge local. Sin cambios a los datos ni a sus hashes.

- [Codex | 2026-12-09 17:52:41 UTC | feat/spilhaus-water-physics | AGENT_SYNC_STATE.md, scientific_products.json | comprobar los checks de GitHub del PR #75 antes de integrar.] Merge de main 235434e9 sobre 2babb1d2. Conservados el piloto de hielo y el campo SMOC. Manifiesto SHA-256 2bda51b830a4cc8aad794d49b4d49d09f7c657592c1d5d9f7313362bbb18ea9f. Verificados 41 productos, 18 activos Quantarctica, 61 pruebas backend, test:engine, build web, 9 mapas polares y 11 capas de investigación en Edge local.

- [Codex | 2026-12-09 | codex/olea-map-cleanup | MapPage.tsx, AutoLegend.tsx, LayerPanel.tsx (retirado), map-url-state.ts, test-map-url-state.mjs, apps/web/package.json | revisar y fusionar tras CI; verificar el enlace compartido en Pages] Base main 0e2105fc. Eliminado el panel sin referencias y retirados dos montajes inactivos del mapa; ambos paneles de análisis siguen disponibles en el Centro de Control. La leyenda emite una fila por ID semántico y el mapa conserva parámetros de enlaces al actualizar la cámara. Sin cambios de datos. Verificados build, lint sin errores, test:engine (incluye 4 regresiones de URL), 41 productos científicos, 18 activos Quantarctica, 9 mapas de calor y transición Spilhaus a Mercator en Chromium a 1280 y 390 px. Backend local no ejecutado: no se pudo instalar DuckDB 0.9.2 bajo Python 3.12; queda el job de CI con Python 3.11.

- [Claude Code | 2026-12-09 19:20 UTC | feat/telemetry-anomaly-lstm | services/backend/app/ocean/{anomaly,sea_level_anomaly}.py, services/backend/tests/test_anomaly.py, scripts/{benchmark_telemanom,run_ocean_forecasts}.py, .github/workflows/{ocean-forecasts,telemanom-benchmark}.yml, apps/web/src/lib/{sea-level-anomaly-layer,olea-research-layer-registry,olea-canonical-layer-tree}.ts, apps/web/src/hooks/useMapLayers.ts, apps/web/scripts/check-sea-level-anomalies.mjs, docs/OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | fusionar el PR #77; lanzar ocean-forecasts.yml con jobs=anomalies y correr check-sea-level-anomalies.mjs contra Pages.] Verificados validate_public_data (41 productos), pytest 63 ok / 6 skip, typecheck + build web, test:engine, check-polar-heatmaps (9 capas + hashes) y check-sea-level-anomalies en 1280×800 y 390×844 con los productos generados localmente. Quantarctica --check conserva el fallo previo de la costa ausente en el checkout. Ningún archivo de apps/web/public/data/ cambió.

- [Codex | 2026-12-09 21:16:27 UTC | codex/olea-map-cleanup | AGENT_SYNC_STATE.md | comprobar CI del PR #76 y verificar el enlace compartido en Pages tras integrarlo.] Merge de main acef8744 sobre 4c073e55. Conservadas ambas entradas del historial. Sin cambios en los datos del PR. Manifiesto SHA-256 2bda51b830a4cc8aad794d49b4d49d09f7c657592c1d5d9f7313362bbb18ea9f. Verificados 41 productos científicos, 18 activos Quantarctica tras importar Pages, 9 capas polares y sus hashes en Edge, build web, lint sin errores, test:engine y backend en Python 3.11 (68 aprobadas, 1 omitida).

- [Codex | 2026-12-09 23:20:05 UTC | feat/telemetry-anomaly-lstm | .agents/skills/olea-visual-ml, docs/olea-visual-ml, scripts/build_olea_visual_coverage.py, capa y ficha del mapa, manifiesto científico | revisar el PR y continuar la revisión por medio cuando se pueda abrir el contenido original y documentar el uso para ML.] Base c4275b11. GeoJSON SHA-256 66e328cd9269c8a3a71678f06041fe39fbc6e3e4a8600efd15e653acaf27bf1d. 117 puntos, 13 referencias logísticas, 4 medios previamente inspeccionados, 7 referencias adicionales sin inspección visual y 0 medios exportables para ML. Validados 42 productos científicos, 9 mapas polares y flujo de activación y ficha en Edge (1280 y 390 px). Backend 42 aprobadas y 2 omitidas. Quantarctica conserva el fallo del activo coastline ausente.

- [Codex | 2026-12-10 00:54 UTC | feat/telemetry-anomaly-lstm | AGENT_SYNC_STATE.md | comprobar los checks de GitHub del PR #78.] Merge de main 555fdd70 sobre 8313406a. Conservadas las entradas de ambas ramas y los hashes de datos. Verificados 42 productos científicos, 3 pruebas de cobertura visual, 4 pruebas de URL, 68 pruebas backend (1 omitida), build web y 9 capas polares con sus hashes en Edge local. Quantarctica sigue informando que falta el activo coastline.

- [Codex | 2026-12-10 UTC | feat/telemetry-anomaly-lstm | MapPage, PolarObservationAtlas, olea-observation-atlas, olea-visual-coverage, pruebas web | comprobar el Atlas polar en Pages después de integrar el PR existente.] Base 26b19eb1. Atlas dentro del Observatorio con búsqueda, fichas, favoritos locales, centrado y acceso a cuatro webcams institucionales. Reutiliza el catálogo existente de 118 puntos, no atribuye las coordenadas a las cámaras y no retransmite medios ni declara un feed vivo. Referencia UX: https://argosatlas.com/map/. Typecheck, build, test:engine y 42 entradas de datos públicos verificados, además del flujo de navegador a 1280 y 390 px (cámara, favoritos, búsqueda y centrado real). Sin cambios a datos, hashes o producción. Quantarctica informa falta de coastline en el checkout y pytest no está instalado en este ejecutor.

- [Claude Code | 2026-12-13 17:45 UTC | feat/olea-visual-review | AGENT_SYNC_STATE.md | revisar y fusionar el PR nuevo de revisión visual; confirmar antes que los enlaces de Instagram (incluido el espejo imginn.com) y la revisión con sesión iniciada encajan con las condiciones de Meta.] Trabajo del PR #78 movido de `feat/telemetry-anomaly-lstm` (fusionada en el PR #77) a `feat/olea-visual-review` desde `72d63a78`, sin cambios de código ni datos. El GeoJSON vigente es `olea_visual_coverage.geojson` SHA-256 1ecd9f47baf01eaf6389614ffd8f2f0af7811128c1e0b84cdbe979cb35f5eedc (68.524 bytes, 118 puntos); el hash 66e328cd… del traspaso de Codex del 2026-12-09 23:20 quedó desactualizado. Verificados 42 productos científicos, 3 pruebas de cobertura visual, pytest 32 aprobadas / 9 omitidas (Python 3.13, sin torch), build web, test:engine (7) y check-polar-heatmaps (9 capas y hashes) contra vite preview local con Chromium. Quantarctica --check conserva el fallo del activo coastline ausente.

- [Codex | 2026-12-13 20:19 UTC | feat/olea-visual-review | export_ml.py, extraer.py, MapPage.tsx, docs/olea-visual-ml/README.md, test_olea_visual_integrity.py, AGENT_SYNC_STATE.md | verificar CI del PR #79 y repetir la extracción completa desde Zenodo.] Sobre 7594165d. Bloqueo de revisiones contradictorias, 55 referencias SHA-256 de solo lectura, paneles excluyentes y recuento de Instagram conciliado. GeoJSON sin cambios (118 puntos, 1ecd9f47baf01eaf6389614ffd8f2f0af7811128c1e0b84cdbe979cb35f5eedc). Pasaron 5 pruebas visuales Python, 3 de Atlas, 42 backend (2 omitidas), 42 productos, build, 9 capas y hashes, GeoJSON y alternancia en Edge a 390 y 1280 px sin API local. Quantarctica sigue sin coastline.

- [Claude Code | 2026-12-13 UTC | claude/project-thread-az0oac | .github/workflows/ocean-forecasts.yml, scripts/{run_ocean_forecasts,build_spilhaus_currents}.py, services/backend/app/ocean/spilhaus_currents.py, services/backend/tests/test_spilhaus_currents.py, services/backend/requirements-ocean.txt, apps/web/src/lib/ocean-current-field.ts, apps/web/src/components/OneOceanCanvas.tsx, docs/OLEA_PRONOSTICO_OCEANICO_ML.md, AGENT_SYNC_STATE.md | fusionar el PR; lanzar ocean-forecasts.yml con jobs=currents y comprobar en Pages data-current-field-source="live".] Base main 555fdd70. Verificados validate_public_data (41 productos), pytest en 3.11 (68 ok / 2 skip) y en 3.12 con pyproj 3.8 (test_spilhaus_currents 5 ok + test_ocean), build web, test:engine, check-polar-heatmaps local (9 capas + hashes) y en Chromium: sin copia diaria usa science (4.865 muestras), con copia diaria usa live, con bin_sha256 distinto vuelve a science. Quantarctica --check conserva el fallo previo de la costa ausente. Ningún archivo de apps/web/public/data/ cambió; manifiesto SHA-256 2bda51b830a4cc8aad794d49b4d49d09f7c657592c1d5d9f7313362bbb18ea9f.

- [Codex | 2026-12-13 20:24 UTC | feat/olea-visual-review | AGENT_SYNC_STATE.md | comprobar la integración del PR #79 en GitHub.] Integrado main 0d3f592d sobre 3c89912f. Conservados ambos historiales. Cinco pruebas de cobertura e integridad visual aprobadas y git diff --check limpio.

- [Claude Code | 2026-12-17 22:14 UTC | feat/olea-inmersion-antartica | apps/web/scenes/abyssal-garden-antartida/** (nuevo), apps/web/public/inmersion/{index.html,LICENSE.txt} (nuevos, add -f), apps/web/src/components/MenuSheet.tsx, apps/web/src/layout/AppNav.tsx, apps/web/.oxlintrc.json, apps/web/.oxlintignore, AGENT_SYNC_STATE.md | esperar CI del PR y el sí de Sebastian antes de fusionar (fusionar publica en Pages).] Base main f3353ba. Escena decorativa /olea/inmersion/: versión modificada de Abyssal Garden (MIT, Noniv, a596354e) con banquisa, kril, pingüinos y ballenas; no muestra datos y no toca apps/web/public/data/. Reconstruir con node apps/web/scenes/abyssal-garden-antartida/build.mjs (sin dependencias). index.html sha256 d62ae8dd5f9a069fa4564cab5f5957e991fcf7d5bb3ce56858850b6fdc3fd6b4. WGSL validado con naga 31 (detalle bajo y alto), node --check del JS. No se ejecutó pnpm (typecheck/lint/build quedan para CI) ni prueba visual (sin GPU en el contenedor).

- [Claude Code | 2026-12-17 23:20 UTC | feat/olea-inmersion-antartica | apps/web/public/inmersion/index.html (reescrito, add -f), apps/web/scenes/abyssal-garden-antartida/** y apps/web/public/inmersion/LICENSE.txt (eliminados), apps/web/src/components/MenuSheet.tsx, apps/web/src/layout/AppNav.tsx, apps/web/.oxlintrc.json y .oxlintignore (vueltos a main) | El usuario rechazó la versión Abyssal Garden. Nueva página: descenso ilustrado en Canvas 2D (sin WebGPU) desde la banquisa hasta 1.450 m, con hielo marino, plataforma de hielo, iceberg y 39 especies antárticas; las 17 de RAATD toman nombre, color y recuentos de la cabecera de data/science/multispecies_migrations.json sin descargar los recorridos. No toca MapPage ni OneOceanCanvas. SIGUIENTE PASO: que el usuario apruebe fusionar el PR #83; propuesta para el hilo del mapa: un parámetro ?especie=CODE que abra el mapa con «Corredores de fluidos multiespecie» activo y la especie filtrada.]

- [Claude Code | 2026-12-17 23:10 UTC | feat/olea-cobertura-rust | Cargo.toml, Cargo.lock, rust-toolchain.toml, .gitignore, crates/olea-cobertura/**, scripts/build_olea_cobertura_wasm.sh, apps/web/src/wasm/olea-cobertura/**, apps/web/src/pages/CoberturaAisRadarPage.tsx, apps/web/src/App.tsx, apps/web/src/components/MenuSheet.tsx, apps/web/.oxlintignore, apps/web/package.json, apps/web/scripts/test-olea-cobertura-wasm.mjs, .github/workflows/ci.yml, docs/OLEA_MIGRACION_RUST.md, AGENT_SYNC_STATE.md | revisar y fusionar el PR; luego paso 2 del plan (validador de datos públicos en Rust).] Base main f3353bae. Núcleo Rust del cuaderno AIS vs radar (Livingston) con CLI y WebAssembly; página /cobertura-ais-radar que solo usa el panel que el usuario carga (sin datos de ejemplo). cargo fmt/clippy limpios; cargo test 12+7 ok (paridad con las funciones del cuaderno sobre panel sintético de prueba); test:engine con 4 pruebas wasm ok; typecheck, lint y build web ok; validate_public_data 42 productos ok; pytest 32 ok / 10 skip. Quantarctica --check conserva el fallo previo de la costa ausente (igual en main). check-polar-heatmaps no se pudo correr: este entorno no descarga Chromium. Ningún archivo de apps/web/public/data/ cambió.

- [Claude Code | 2026-12-27 16:45 UTC | feat/olea-mapa-integrado | CircumpolarFlowCanvas.tsx, polar-smoc-field.ts, people-photos-layer.ts, radar-coverage-layer.ts, FluidWavePanel.tsx, fluids/**, olea-canonical-layer-tree.ts, olea-research-layer-registry.ts, useMapLayers.ts, ObjectDetailCard.tsx, scripts/{build_polar_smoc_grid,build_radar_coverage_layer,fetch_people_photos,build_people_photos_layer}.py, public/data/science/{polar_smoc_currents.json,people_photos.geojson,radar_coverage_peninsula.geojson,scientific_products.json}, pruebas web | esperar CI, fusionar con merge commit y revisar en Pages las capas nuevas y el visor 3D.]

  Corrientes: se eliminó `getFastOcean`, una fórmula que dibujaba corrientes inventadas donde no había derivadores (también sobre el continente); ahora se usa SMOC con la interpolación de la celda 9.1 del cuaderno y máscara IBCSO, y sin dato no se dibuja. Las partículas torcían el rumbo por escalar distinto este y norte; corregido. Corrientes y viento se pueden encender desde la biblioteca de capas. Capas nuevas: 4.604 fotos con licencia abierta (4.203 iNaturalist/GBIF, 401 Commons) y semanas con paso de Sentinel-1 (18.643 celdas, 13.230 sin ningún paso; entrada SHA-256 281368675fc051b84a77c40e858f23af315b19cb04adb55c0765420a8817d531). Panel de oleaje: solo estima Hs/Tp (sin superficie FFT, espuma ni acople al ROV); se añadió el límite de mar plenamente desarrollado, sin el cual Hs salía cerca de 1,6 veces de más, y se corrigió la cita de Horvath (DigiPro 2015). Verificado: 75 productos, typecheck, lint, test:engine, build, pytest (66 ok, 8 omitidas), cargo test, despliegue de Pages reproducido localmente (18 activos Quantarctica) y navegador Chromium a 1280 px sin errores de página. No verificado: viento de Open-Meteo y miniaturas de Commons dentro del navegador (el entorno recibe HTTP 429). `feat/rov-core11-viewer` no se incluye: 23 MB, modelo anterior del ROV y secciones de negocio.

- [Claude Code | 2026-12-27 18:00 UTC | feat/olea-mapa-integrado | components/LivingMap.tsx (nuevo), one-ocean.css, MapPage.tsx, polar-smoc-field.ts, AutoLegend.tsx, CircumpolarFlowCanvas.tsx, public/data/science/{spilhaus_currents.*,polar_smoc_currents.json,scientific_products.json}, test-polar-smoc-field.mjs, AGENT_SYNC_STATE.md | fusionar el PR #88 con merge commit; en Pages comprobar satélites (TLE) y barcos (AIS) del Ojo Polar. Pendiente: capa GFW 2023-24 cuando llegue olea_gfw_presencia_antartida.json.]

  «Ojo Polar» es la vista inicial del observatorio: un solo mapa EPSG:3031 en Canvas 2D (sin WebGL) con relieve IBCSO, corrientes SMOC, viento GFS archivado, migraciones RAATD, satélites SGP4, barcos AIS, fotos, huecos de radar y bases. Las vistas anteriores siguen en el selector. Corrientes al 2026-12-27 16:00 UTC (producto diario publicado, bin con SHA-256). Verificado en Chromium a 1440 y 390 px sin errores de página; los satélites se probaron con elementos orbitales de prueba que no se publican, porque el entorno no alcanza CelesTrak.

- [Claude Code | 2026-12-27 19:15 UTC | feat/ojo-polar-todos-los-datos | components/{LivingMap,LivingPanel,LivingCard,LivingData,LivingFeed,LivingNearby,OceanWaves}.tsx, lib/living/*, lib/fluids/ocean-fft.ts, lib/open-vessel-feed.ts, scripts/{build_living_catalog,build_infrastructure_layers,fetch_object_photos,collect_tracks,collect_optional_media}.py, .github/workflows/{collect-tracks,deploy-pages}.yml, public/data/{bases_antarticas_olea.geojson,science/living_catalog.json,science/object_photos.json,verified_layers/*} | fusionar; ejecutar una vez «OLEA aircraft and vessels» (workflow_dispatch); después, centro de reportes e informes semanales en su propia rama.]

  El catálogo `living_catalog.json` se calcula de los archivos: 98 capas con dato y 43 archivos que no se dibujan, cada uno con su motivo. Falla si aparece un GeoJSON sin declarar. `offshore_wells`, `deepsea_mining` y `critical_minerals` se reemplazan por OSM, InterRidge, IODP, Polar Rock Repository y PetroChron. Barcos: Open Waters cambió el formato de `source` y el filtro del sitio dejó de reconocerlo (por eso siempre daba 0); ahora entran BarentsWatch/Kystverket (NLOD 2.0) y receptores voluntarios (ODbL). AISHub queda fuera: no permite redistribuir. AISstream no se integra: cierra el 31 dic 2026. Sin probar: GFW, OpenSky con credenciales, Windy, YouTube y Mapillary (no hay claves).

- [Claude Code | 2026-12-27 19:20 UTC | feat/ojo-polar-todos-los-datos | components/ReportCenter.tsx, lib/reports/{build,geodesy}.ts, scripts/{generate_weekly_report,test_weekly_report}.py, scripts/test-reports.mjs, .github/workflows/{weekly-report,deploy-pages}.yml, public/reports/ | fusionar y lanzar «OLEA weekly report» una vez a mano; los informes viven en `olea/reports/` de la rama pb124-pages y el despliegue los conserva.]

  Cliente en red cerrada: `python scripts/generate_weekly_report.py --offline --live CARPETA --out SALIDA --institution "Nombre"`. El primer informe (2026-W52) no compara: no hay semana anterior.

- [Claude Code | 2026-12-27 19:27 UTC | feat/studio-splats4d | art/splats4d/, apps/web/public/studio/ | fusionar después del PR de Ojo Polar; al desplegar queda en /olea/studio/. Para rehacer: bake.py → test.mjs → build.mjs → export.mjs; las exportaciones no van al repositorio. No toca observatory ni reports]

- [Claude Code | 2026-12-28 00:51 UTC | feat/studio-expediciones | art/splats4d/, apps/web/public/studio/ | las 12 expediciones colombianas en OLEA Studio y programa de un solo archivo. Al publicar la CCO coordenadas nuevas: añadirlas en scripts/expeditions.py, luego test.mjs y build.mjs. No usar C:\AMOH\data\expeditions\colombia_pac_expeditions.geojson: sus rutas y mediciones no tienen fuente]

- [Claude Code | 2026-12-28 01:51 UTC | feat/geopolitica-todo-en-uno | components/{LivingLaw,LivingCard,LivingPanel,LivingMap}.tsx, lib/living/{governance,catalog}.ts, scripts/build_geopolitics_layers.py, verified_layers/ | geopolítica, oceanopolítica y zonas grises dentro del Ojo Polar, más expediciones colombianas y Obras 4D sobre el mapa. Falta: SRR de Nueva Zelanda y Sudáfrica (Global SAR Plan) e inspecciones de la base del ATS. No reponer grey_zones_defense ni polar_friction_sectors: están bloqueadas por no tener fuente]

- [Claude Code | 2026-12-28 02:37 UTC | feat/spilhaus-camaras-pasaporte | pages/{Observatory,PassportPage}.tsx, components/{LivingAtlas,LivingCameras,LivingMap}.tsx, lib/living/{frame,camera4d}.ts, lib/passport.ts, services/backend/app/ocean/camera_4d.py, notebooks/OLEA_camaras_4D.ipynb | un solo motor en dos planos (polar y Spilhaus), cámaras 4D, pasaporte de una página y 19 rutas antiguas que llevan al mapa. Sus páginas siguen en src/pages sin ruta (traían datos de ejemplo): no volver a enlazarlas sin datos con fuente. Cámaras 4D solo de usap.gov; AAD exige copias sin alterar. Siguiente: comprobar que «OLEA ocean forecasts and monitors» publica live/ocean/4d/*/scene.json]

- [Claude Code | 2026-12-28 04:07 UTC | feat/recupera-funciones | components/{LivingGlobe,LivingGallery,LivingGoals,GalleryHall,PassportArt}.tsx, lib/{credential,phone-link}.ts, lib/reports/{magazine,splats}.ts, lib/living/{painting,events}.ts, pages/{Core11,Expeditions,Phone,Verify,Credits,DeviceTest,Opportunities}Page.tsx, art/render/, notebooks/OLEA_obras_y_renders.ipynb | funciones de vuelta en el menú, reportes como revista con ORCID, código y splats, sala de arte con eventos, ROV, teléfono cifrado; auditoría corrigió ODS cruzados, Tierra 3D sin estilos y sensores inventados | SIGUIENTE: detección en cámaras y Observar, vista de puente, puente NFC en Swift y Kotlin]

- [Claude Code | 2026-12-28 04:41 UTC | feat/deteccion-puente-nfc | services/backend/app/ocean/{vision,cameras,camera_4d}.py, scripts/collect_social_pulse.py, components/{BridgeView,AutoLabels,LivingCameras,ObservationModal,RightToolRail}.tsx, lib/{detect,photo-check,brand}.ts, pages/BrandPage.tsx, brand/build.py, apps/mobile/ | detección abierta en cámaras, vista de puente, etiquetas en el teléfono, sello del registro, mapa de calor de redes, cámaras de barcos y YouTube, marca nueva, NFC nativo; se vaciaron flotas y cámaras escritas a mano | SIGUIENTE: función world-id en Supabase cuando exista la app en developer.world.org]

- [Claude Code | 2026-12-28 05:46 UTC | feat/manual-marca | styles/marca.css, pages/{BrandPage,LibraryPage,GoalsPage,PassportPage}.tsx, components/{ObservationModal,LivingCameras,SeabedView,PassportUltra,GoalToast}.tsx, lib/reports/{trends,scar,magazine}.ts, lib/{achievements,postcard,photo-place}.ts, brand/, scripts/build_seabed.py, data/bases_antarticas_olea.geojson | manual único en todo el sitio, OLEA TV, Observar nuevo, pasaporte con UV, revistas por sector y tema SCAR 2026, logros, fondo marino 3D, bases calibradas con COMNAP 2024 | SIGUIENTE: volver a correr scripts/build_seabed.py cuando PANGAEA entregue el resto de fotos]
- [Claude Code | 2026-12-28 09:37 UTC | feat/tarjeta-reportes-vivo | art/splats4d (paleta noche), components/{NightWalk,SplatPainting,LivingSatellite,LivingCameras}.tsx, lib/{night,detect}.ts, lib/living/{satellites,more-cameras}.ts, pages/{ArtPage,GivingPage,ShopPage}.tsx, brand/merch.py, ocean/{vision,cameras,camera_4d}.py, docs/carta-permiso-camaras-360.md | Fusionar PR #99; comprobar /tienda /laminas /viva /aportes y ?ver=satelital en vivo; correr el flujo de cámaras para releer con el vocabulario 2 ]

[CLAUDE | 2026-12-28 17:10 UTC | feat/obra-hielo-reportes | apps/web/src/lib/living/fluid.ts, apps/web/src/lib/reports/*, apps/web/src/components/{PhotoAntarctica,DigitBlock,TvEye,ReportCenter,IceDive,OilPainting}.tsx, apps/web/src/pages/TendersPage.tsx, art/noche/*, brand/merch.py, scripts/build_polar_fluid.py, .github/workflows/olea-traffic.yml | Tras fusionar: lanzar olea-traffic.yml (queda corriendo 4 h) y ocean-forecasts.yml con jobs=cameras y jobs=sea_level]
[CLAUDE | 2026-12-28 18:59 UTC | feat/escaner-nacar-pasaporte | FieldScan, Passport*, TitlePage, GivingPage, shop, LivingMap, reports, brand/merch.py | Fusionar; siguen aviones, radio, reels y precios de la tienda]
[CLAUDE | 2026-12-28 17:41 UTC | fix/mapa-blanco | apps/web/src/lib/living/fluid.ts, LivingMap.tsx | Fusionar y comprobar en vivo que el mapa no queda blanco; sigue feat/escaner-nacar-pasaporte]
[CLAUDE | 2026-12-28 21:14 UTC | fix/aviones-legibles | apps/web/src/components/LivingMap.tsx, apps/web/src/lib/living/{planes,catalog}.ts, apps/web/scripts/test-living-map.mjs | Fusionar y comprobar en vivo que ningún avión sale del disco polar]
[CLAUDE | 2026-12-28 21:45 UTC | feat/antartida-4d-capas | apps/web/src/components/{PhotoAntarctica.tsx,photo-antarctica.css}, apps/web/src/lib/living/{antarctica4d,shaders4d}.ts, apps/web/src/lib/world-polar-twin.ts | Incluye el PR #107. Fusionar y mirar ?ver=fotos4d en un equipo con tarjeta gráfica real]
[CLAUDE | 2026-12-28 21:32 UTC | feat/lote-5 | OjoMenu, Nacar, shine, GivingPage, ReelStudio, ActionsPage, TvRadio, aviones, brand/* | Fusionar; siguen revistas por tema y OLEA Cable]
[CLAUDE | 2026-12-29 02:07 UTC | feat/lote-6 | revistas por tema, /cable, reels con voz y cierre, App, OjoMenu | Fusionar; la tienda espera las imágenes de Sebastian (rama agente/tienda2)]
[CLAUDE | 2026-12-29 04:44 UTC | feat/estudio-presentadores | lib/reels/host.ts, voices.ts, ReelStudio, public/studio/voz | Fusionar y comprobar /reels en vivo; la tienda sigue esperando imágenes]
[CLAUDE | 2026-12-29 05:29 UTC | feat/estudio-mi-rostro | lib/reels/face.ts, director.ts, export.ts, ReelStudio | Fusionar y comprobar «Mi rostro» en vivo; la tienda sigue esperando imágenes]
[CLAUDE | 2026-12-29 07:04 UTC | fix/voz-de-entrada | ReelStudio, stories.ts, public/studio/voz | Fusionar y comprobar que /reels abre con la voz puesta]
[CLAUDE | 2026-12-29 17:37 UTC | fix/enlaces-directos | deploy-pages.yml, scripts/listar_rutas.mjs, Credits.tsx, dos audios | Publicar desde el computador de Sebastian (bundle pr119), fusionar y abrir /rov, /sala, /forecast y /reports]
[CLAUDE | 2026-12-30 12:28 UTC | fix/centro-de-reportes | lib/reports/trends.ts, ExpeditionsLayout.tsx, test-reports.mjs | Fusionar y abrir /reports en vivo con cada tema]
[CLAUDE | 2026-12-30 13:03 UTC | feat/aviationstack | collect_flight_board.py, collect-tracks.yml, LivingFeed.tsx | Sebastian guarda AVIATIONSTACK_KEY en Secrets de Actions; lanzar collect-tracks y comprobar flight_board.json]
[CLAUDE | 2026-12-30 13:23 UTC | fix/tablero-honesto | LivingFeed.tsx | Fusionar; Aviationstack ya trae datos]
[CLAUDE | 2026-12-30 14:12 UTC | feat/ojo-en-vivo | live-planes.ts, LivingMap, LivingView, LivingAround, CockpitView, services/edge/aviones-en-vivo (Supabase), olea-traffic.yml | Fusionar y comprobar aviones en vivo, cabina y enlaces compartidos]
[CLAUDE | 2026-12-30 14:54 UTC | feat/flota-3d | fleet.ts, track.ts, TrackView, FeedTag, passes, sensor-looks, frame-gate, stations, LivingMap, LivingGlobe, PhotoAntarctica, collect_open_polar_data.py | Fusionar, lanzar update-open-data y comprobar Sentinel/NOAA, vista cercana y ?ver=fotos4d]
[CLAUDE | 2026-12-30 15:48 UTC | fix/equipos-reales | device.ts, depth.ts, PhoneCheck, DeviceTestPage, shine, FieldScan, ReelStudio, face.ts, detect, LapView, magazine | Sebastian abre /field/device-test en su celular y pega el resultado]
[CLAUDE | 2026-12-30 16:42 UTC | feat/mapa-unido | hub.ts, MapBar, SceneHud, layers3d, presets, LivingMap, LivingGlobe, PhotoAntarctica, Observatory, edition-more, ReportCenter | Fusionar y comprobar 4D arriba, barra igual en los cuatro mapas y PDF del SCAR]
[CLAUDE | 2026-12-30 18:05 UTC | feat/ojo-calibrado | detect.ts, vision.py, calibrate_polar_eye.py, ojo_polar_calibracion.json | Fusionar; repetir con cuadros de cámara fija etiquetados a mano]
[CLAUDE | 2026-12-30 18:40 UTC | feat/tienda-codex | Tienda: 102 imágenes de ChatGPT/Codex en apps/web/src/assets/tienda y el visor con varias vistas (tienda.patch de Codex). Sin -base ni colab-*. | Esperar el sí de Sebastian para unir y publicar.]
[CLAUDE | 2026-12-31 01:10 UTC | feat/ibm-quantum-kernel | quantum_kernel.py, run_quantum_kernel.py, requirements-quantum.txt, test_quantum_kernel.py, ibm-quantum.yml, quantum-tests.yml, docs/OLEA_QUANTUM_KERNEL.md | Sebastian guarda IBM_QUANTUM_TOKEN y IBM_QUANTUM_INSTANCE; correr ibm-quantum.yml en dry_run y luego en QPU real con su sí]
[CLAUDE | 2026-12-31 01:25 UTC | feat/ibm-quantum-kernel | quantum_kernel.py (predicciones por punto, --retrieve), run_quantum_kernel.py (capas GeoJSON, núcleos .npz, resumen), ibm-quantum.yml (etiqueta ibm-quantum-run, sube resultados al PR) | Sebastian pidió correr en la QPU real: etiqueta ibm-quantum-run en el PR 131; si el workflow vence en cola, reconstruir con retrieve_job]
[CLAUDE | 2026-12-31 01:50 UTC | feat/ibm-quantum-kernel | build_quantum_map_layers.py, science/quantum_kernel_layers.geojson (+scientific_products.json), lib/quantum-kernel-layer.ts, lib/living/quantum.ts, hub.ts, olea-canonical-layer-tree.ts, olea-research-layer-registry.ts, useMapLayers.ts | Sebastian revisa el PR 131 y lo une; comprobar las capas cuánticas en vivo en el observatorio y en /living]
[CLAUDE | 2026-12-31 02:05 UTC | fix/publicar-capas-cuanticas | build_living_catalog.py (capas cuánticas declaradas), living_catalog.json (+SHA), hub.ts, quitado lib/living/quantum.ts | La publicación falló tras #131 porque el catálogo vivo no declaraba quantum_kernel_layers.geojson; fusionar este arreglo y comprobar Pages]
[CLAUDE | 2026-12-29 02:10 UTC | claude/olea-360-vistas | apps/web/src/lib/{panorama,detect,photo-check}.ts, apps/web/scripts/test-panorama.mjs, apps/web/package.json (test:engine), services/backend/app/ocean/vision.py, services/backend/tests/test_ocean.py, research/olea_360_benchmark/ | Fotos 360 en vistas derechas: el servidor mandaba la 2:1 entera (corte 2,2) y a 1280 px, la web no leía bajo ~40°. Ahora 8 vistas en el horizonte + 12 a 45° abajo, igual en web y servidor (paridad exacta comprobada). Medido con CenterNet (OWLv2 no descargable en la sesión): 149/204 contra 96 (web) y 0 (servidor). 82 pruebas backend, test:engine, typecheck y build pasan. SIGUIENTE: repetir la medición con OWLv2 y fotos 360 reales etiquetadas; fusionar si Sebastian dice sí]
[CLAUDE | 2026-12-31 03:40 UTC | perf/mapas-fluidos | lib/polar-smoc-field.ts (fromPolar en forma cerrada), lib/living/frame.ts (índice de nodos Spilhaus, inversa sin asignaciones, Frame.inside), components/LivingMap.tsx (relieve por partes con margen, paso mínimo 1,5 km, calidad por tiempo), lib/living/resolution.ts + LivingGlobe/PhotoAntarctica (resolución adaptativa), scripts/test-proyecciones.mjs | Fusionar y probar en vivo los cuatro mapas en un equipo con tarjeta gráfica y en un celular. Medición en Chromium sin GPU: trabajo del hilo principal polar 347→51 ms/s, Un océano 541→38 ms/s; forward Spilhaus 12,7× y fromPolar 3× con el mismo resultado. No hay mapa 5D en el sitio (el 5D vive en el PR 131). Cesium no entra al 3D en este PR: el globo es three.js con capas propias y Cesium sumaría ~1,35 MB comprimidos; el token de Cesium que Sebastian guardó queda para una prueba aparte.]
[CLAUDE | 2026-12-31 03:40 UTC | feat/lo-que-el-ojo-no-ve | scripts/build_hidden_layers.py, build_living_catalog.py, lib/living/catalog.ts, science/{subglacial_active_lakes,under_ice_bed,subglacial_lake_candidates_ml,hidden_heritage_remote_sensing,antarctic_wrecks_hsm}.geojson, living_catalog.json, scientific_products.json, research/hidden_structures/ | Sebastian revisa el PR; tras su sí, fusionar y comprobar el grupo «Lo que el ojo no ve» en /living y ?ver=fotos4d]
[CLAUDE | 2027-01-01 01:40 UTC | feat/revista-oceanopolitica | scripts/build_ocean_geopolitics.py, science/ocean_geopolitics.json (+scientific_products.json), lib/reports/edition-topics.ts (tema geopolitica; «geopol|oceanopol» pasan de tratado al tema nuevo), edition-jokes.ts, revista/fotos/index.json (3 fotos existentes con tema geopolitica), LibraryPage (trece temas) | Oceanopolítica y geopolítica como tema 13 del quiosco y de Reportes, con la misma línea de los demás: mapa de rescate, zonas grises y cables, pasos del petróleo (EIA), Tratado de Alta Mar, ISA, Colombia y La Haya, agenda 2027. Cifras de referencia con fuente en ocean_geopolitics.json; corregirlas ahí y volver a correr el script | SIGUIENTE: fusionar con el sí de Sebastian]
[CLAUDE | 2027-01-01 01:05 UTC | feat/figuras-parecidas | build_hidden_layers.py (formas de pirámide), build_living_catalog.py, science/pyramid_like_peaks.geojson, living_catalog.json, scientific_products.json, research/hidden_structures/README.md | Sebastian revisa y une; comprobar la capa «Figuras parecidas a una pirámide» en ?ver=fotos4d]
[CLAUDE | 2027-01-01 00:40 UTC | feat/revista-hallazgos | lib/reports/{edition-topics,edition-jokes,edition-photos,trends}.ts | Revista «Hallazgos» (tema 13) con las capas de #134; Sebastian revisa y une, y se comprueba en la biblioteca de revistas]
[CLAUDE | 2026-12-28 18:40 UTC | feat/olea-validador-rust | Cargo.toml, Cargo.lock, crates/olea-datos/**, .github/workflows/ci.yml, docs/OLEA_MIGRACION_RUST.md, AGENT_SYNC_STATE.md | Paso 2 del plan Rust: validador de datos públicos olea-validar con la misma salida y el mismo registro byte a byte que scripts/validate_public_data.py (9 pruebas de paridad con datos sintéticos de prueba; CI compara los dos sobre los datos reales). ≈2,4× más rápido en main @ 43991fd. Python sigue siendo el que usa deploy-pages. Siguiente: fusionar; tras unas semanas con CI igual, cambiar deploy-pages a olea-validar y retirar el script.]
[CLAUDE | 2027-01-01 01:40 UTC | perf/relieve-blood-rust | blood/olea-relieve/ (núcleo en Blood 0.0.29 → wasm32), crates/olea-relieve/ (gemelo en Rust → wasm32, misma ABI), apps/web/src/lib/living/{relief-kernel,relief-engine,relief-worker}.ts, apps/web/src/wasm/olea-relieve/*.wasm, components/LivingMap.tsx (relieve en un worker: Blood → Rust → TS), lib/living/frame.ts (loadEtopoGrid, loadSpilhausNav), lib/world-polar-twin.ts (loadIbcsoGrid), scripts/build_olea_relieve_wasm.sh, scripts/test-relieve.mjs, ci.yml (job blood) | Fusionar; en vivo, el atributo data-relieve de <html> dice qué motor pintó (blood esperado). Blood es previo a alfa: si una versión nueva rompe, el mapa cae solo a Rust y luego a TypeScript. Para recompilar: bash scripts/build_olea_relieve_wasm.sh --instalar-blood y luego test-relieve.mjs.]
