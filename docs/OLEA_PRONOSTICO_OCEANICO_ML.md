# OLEA · Pronóstico oceánico, ML y monitoreo (diciembre 2026)

Qué corre, con qué datos, qué tan bien funciona medido en datos que el modelo no vio, y qué falta
para que cada modelo aprenda más. Todo es CPU (GitHub Actions y el portátil, sin GPU NVIDIA).

## Qué corre y dónde

`scripts/run_ocean_forecasts.py` (código en `services/backend/app/ocean/`) lo ejecuta
`.github/workflows/ocean-forecasts.yml` y publica en `pb124-pages:olea/data/live/ocean/`, con un
`index.json` que lleva el SHA-256 de cada producto. La página `/pronostico` del observatorio los muestra.

| Trabajo | Frecuencia | Fuentes reales | Modelo | Producto |
|---|---|---|---|---|
| `sea_ice` | diario 05:17 UTC | NSIDC Sea Ice Index G02135 v4 (extensión diaria por sector, 1978–hoy) | persistencia amortiguada + gradient boosting que aprende su corrección; 1, 7, 14 y 30 días | `sea_ice_forecast.json` |
| `sea_level` | cada 6 h | UHSLC (horario, 2017–), ERA5 (Open-Meteo archive), IOC SLSMF (tiempo real), Open-Meteo forecast | marea armónica UTide + residuo meteorológico aprendido; 72 h | `sea_level_forecast.json` |
| `navigation` | cada 3 h | Open-Meteo Marine (ECMWF WAM / MFWAM / GFS-Wave) y forecast (viento) | salida de modelos físicos, sin ML; escalas Douglas (OMM) y Beaufort | `navigation_forecast.json`, `navigation_grid.json` |
| `cameras` | cada 3 h | webcams AAD (Casey, Davis, Mawson, RSV Nuyina) y USAP (Palmer, McMurdo, Polo Sur) | descriptores de imagen + candidatos de embarcación (Faster R-CNN COCO) | `cameras.json`, `cameras_history.json` |
| `media` | cada 6 h | iNaturalist y Wikimedia Commons (CC0/CC BY/CC BY-SA); Flickr si existe `FLICKR_API_KEY`; FieldFly (dron OLEA) | mismos descriptores y candidatos | `open_media.json`, `media/thumbs/` |
| `currents` | diario 10:07 UTC (Python 3.12) | Open-Meteo Marine: MeteoFrance SMOC 0,08° (corriente superficial total), ~4.990 puntos para una sola hora | sin ML; IDW a la malla Spilhaus 181×181 (ver «Corrientes en el mapa Spilhaus») | `spilhaus_currents.json`, `spilhaus_currents.bin` |

## Resultados medidos (9 dic 2026)

### Hielo marino (prueba 2017–2026, nunca vista en el entrenamiento 1989–2016)

Error medio absoluto en millones de km². El valor publicado usa el método ganador de cada fila.

| Sector | +1 día ML / mejor referencia | +7 días | +14 días | +30 días |
|---|---|---|---|---|
| Weddell | **0,012** / 0,016 (ML) | **0,089** / 0,092 (ML) | **0,143** / 0,148 (ML) | 0,225 / **0,224** |
| Bellingshausen-Amundsen | **0,010** / 0,014 (ML) | 0,078 / **0,076** | 0,116 / **0,110** | 0,163 / **0,156** |
| Ross | **0,012** / 0,016 (ML) | 0,093 / **0,090** | 0,155 / **0,140** | 0,221 / **0,206** |
| Pacífico | **0,007** / 0,010 (ML) | 0,052 / **0,050** | 0,075 / **0,071** | 0,097 / **0,093** |
| Índico | **0,009** / 0,011 (ML) | 0,061 / **0,057** | 0,093 / **0,085** | 0,145 / **0,131** |
| Total | **0,022** / 0,023 (ML) | 0,185 / **0,137** | 0,370 / **0,226** | 0,438 / **0,358** |

Lectura honesta: el ML gana a 1 día en todos los sectores (17–27 % menos error) y en Weddell hasta
14 días; a más plazo gana la persistencia amortiguada. Primera versión (aprender el nivel) perdía en
todo: los mínimos récord desde 2016 están fuera del rango de entrenamiento y los árboles no extrapolan;
por eso el modelo aprende la corrección. Cobertura de la banda del 80 % en 2021–2026: 0,67–0,83.

### Nivel del mar (prueba desde 2024-01-01; tiempo de ERA5 como pronóstico perfecto)

La referencia del mareógrafo usa las medianas de los días completos de los últimos 30 días.
El filtro de picos usa únicamente observaciones anteriores. La evaluación y la operación
usan las mismas horas de viento para el cálculo de los rezagos. Las cifras de error de la
versión anterior quedan retiradas hasta verificar el recálculo. ERA5 sigue siendo un
reanálisis. Base Prat permanece bloqueada por calidad (38 % de horas válidas y saltos de datum).

### Cámaras: lo que salió mal y cómo se corrigió

En la primera muestra las 4 detecciones de "barco" del detector COCO fueron falsos positivos: tres
icebergs en Palmer y el tanque de combustible de McMurdo (96 % de confianza). Por eso:
se publican como **candidatos sin validar**, se marcan como objeto fijo los que reaparecen en el mismo
lugar en ≥4 fotogramas distintos, y nunca se cuentan personas.

## Anomalías de nivel del mar con LSTM (telemanom, 9 dic 2026)

- **Detector** (`services/backend/app/ocean/anomaly.py`): reimplementación de Hundman et al. 2018 (KDD,
  doi:10.1145/3219819.3219845; código de referencia NASA JPL `khundman/telemanom`, BSD-3). Un LSTM de 2 capas
  (80 unidades, dropout 0,3) predice el valor siguiente de cada canal; el error se suaviza con EWMA y el umbral
  ε = μ + zσ se elige sin supuestos paramétricos (z de 2,5 a 11,5), también sobre el error invertido, con poda
  p = 0,13. Umbral y puntuación en numpy (probados sin torch); el LSTM necesita torch CPU.
- **Validación con etiquetas expertas** (`scripts/benchmark_telemanom.py`, workflow `telemanom-benchmark.yml`):
  82 canales SMAP y MSL (Curiosity) etiquetados por NASA JPL. El bucket S3 original responde 403, así que los
  `.npy` vienen del espejo Hugging Face `appleparan/telemanom` fijado en `2d22e106`; cada archivo se compara con el
  SHA-256 de su puntero Git LFS y cada serie de prueba con el `num_values` de `labeled_anomalies.csv`
  (commit `2e6c5b6c`, SHA-256 `057ce2d6…`). Corrida del workflow en el PR #77 (run 48383418554, 20 fragmentos,
  81 canales; P-2 figura dos veces en el archivo oficial y, como en el artículo, se puntúan las 82 filas):

  | Nave | Etiquetas | VP | FP | FN | Precisión | Recall | Artículo (Tabla 2) |
  |---|---|---|---|---|---|---|---|
  | SMAP | 69 | 55 | 8 | 14 | 87,3 % | 79,7 % | 85,5 % / 85,5 % |
  | MSL (Curiosity) | 36 | 16 | 7 | 20 | 69,6 % | 44,4 % | 92,6 % / 69,4 % |
  | Total | 105 | 71 | 15 | 34 | 82,6 % | 67,6 % | 87,5 % / 80,0 % |

  En SMAP el detector reproduce el artículo; en MSL queda por debajo (sobre todo en recall). Error medio a 1 paso
  normalizado por el rango de cada canal: 8,4 % (P-1: 5,8 %; el artículo informa 5,9 % de media, quizá con otra
  normalización). Resultado versionado en `research/telemanom_benchmark/` (`results.json` SHA-256 `e8bf11ce…`).
- **Aplicación** (`sea_level_anomaly.py`, job `anomalies`, diario 07:37 UTC): canal = residuo no mareal de los
  5 mareógrafos del pronóstico (UHSLC − mediana de 30 días − marea UTide); impulsores = presión ERA5 respecto a su
  media de 30 días y viento u, v (el papel de los comandos de la nave). Entrenamiento 2021–2022 (2017–2022 si
  faltan horas), evaluación desde 2023, lotes diarios contra 30 días, l_s = 72 h. Umbrales sobre valores
  estandarizados (como telemanom); los eventos se informan en metros. Productos `sea_level_anomalies.json` y
  `sea_level_anomalies.geojson` en `live/ocean/` con SHA-256 en `index.json`.
- **Resultados de la primera corrida** (datos UHSLC hasta 2026-10-31, reproducibles con semilla fija):

  | Mareógrafo | Horas evaluadas | MAE LSTM 1 h | MAE persistencia | Candidatos desde 2023 | Últimos 365 d |
  |---|---|---|---|---|---|
  | Faraday / Vernadsky | 23.863 | 1,30 cm | 1,35 cm | 11 | 2 |
  | Base Prat | 9.752 | 12,0 cm | 9,1 cm | 4 | 1 |
  | Ushuaia | 6.864 | 1,85 cm | 2,32 cm | 4 | 2 |
  | Port Stanley | 1.651 | 2,67 cm | 2,46 cm | 1 | 0 |
  | Puerto Deseado | 24.023 | 3,53 cm | 3,89 cm | 15 | 3 |

  Coherencias: el 22-jul-2024 se marcan a la vez Faraday y Base Prat con la presión 43–45 hPa por debajo de su
  media de 30 días; en Base Prat el mayor candidato (2026-06-09, error 1,22 m durante 106 h) es del tipo de los
  saltos de datum ya documentados en esa estación. En Base Prat y Stanley el LSTM no supera a la persistencia: sus
  candidatos se marcan como menos fiables en la ficha del mapa.
- **Límites**: en estos mareógrafos no hay etiquetas expertas, así que la precisión aquí no se conoce; son
  candidatos para revisión (falla de sensor, salto de datum, seiche, efecto del hielo…), no eventos confirmados ni
  causas. UHSLC fast-delivery llega con 1–2 meses de retraso: no es alerta en tiempo real. Siguiente paso: correr
  el mismo detector sobre el último mes de IOC y sobre series geofísicas (magnetómetros INTERMAGNET de Vernadsky).
- **Mapa**: capa «Anomalías de nivel del mar · LSTM (mareógrafos)» en Ambiente › Nivel del mar
  (`apps/web/src/lib/sea-level-anomaly-layer.ts`); color = candidatos en los últimos 365 días del registro.
  Comprobación `apps/web/scripts/check-sea-level-anomalies.mjs` (SHA-256 contra `index.json`, 5 mareógrafos, ficha
  al hacer clic, 1280×800 y 390×844).

## Corrientes en el mapa Spilhaus (9 dic 2026)

- `scripts/build_spilhaus_currents.py --data <OLEA_DATA> [--refresh]`: corriente superficial total SMOC 0,08° (Open-Meteo
  Marine) en 4.987 puntos oceánicos para una sola hora, interpolada a la malla Spilhaus; publica
  `spilhaus_currents.json/.bin` con SHA-256. El mapa One Ocean integra ese campo congelado con trazadores (RK2): muestra
  líneas de corriente de esa hora, no un pronóstico de deriva. Muestreo cada 2,5–3°: no resuelve remolinos.
- Comprobación: flujo medio hacia el este en el paso Drake (Corriente Circumpolar), hacia el oeste en el Pacífico
  ecuatorial sur. Pruebas en `apps/web/scripts/test-ocean-current-field.mjs` (incluidas en `test:engine`).
- Refresco diario: el job `currents` de `ocean-forecasts.yml` (10:07 UTC) reconstruye el campo con la hora en curso
  usando `services/backend/app/ocean/spilhaus_currents.py` (la misma lógica que el script) y lo publica en
  `live/ocean/` con SHA-256 en `index.json`; si vuelve menos del 80 % de los puntos no publica y anota el error.
  La web pide primero `data/live/ocean/spilhaus_currents.{json,bin}` (sin caché, comprobando que el `.bin` coincide
  con el `bin_sha256` del JSON) y si falta o no cuadra usa la copia estática de `data/science/`. Necesita pyproj ≥3.8,
  que exige Python 3.12: el workflow sube a 3.12 solo cuando corre `currents`. Lanzar a mano con `jobs=currents`.
  Pruebas: `services/backend/tests/test_spilhaus_currents.py` (reproduce el campo publicado desde sus muestras y
  ejecuta el job sin red; se omiten donde pyproj no trae ESRI:54099, como el job de CI en 3.11).

## Qué datos faltan para que el ML aprenda

| Modelo | Le falta | Cómo conseguirlo | Efecto esperado |
|---|---|---|---|
| Cámaras (buques) | **Etiquetas**: fotogramas marcados como buque / iceberg / estructura | Revisión humana de candidatos en el observatorio; etiquetado débil cruzando candidatos con AIS (Open Waters) a <5 km de la estación en la misma hora | Con ~300–500 cajas, ajustar RF-DETR (Apache-2.0) a escenas polares |
| Nivel del mar | Pronósticos meteorológicos archivados (no ERA5) para entrenar como se usa | Open-Meteo Historical Forecast API (2021–) | Errores de prueba realistas; corrige el sesgo del pronóstico |
| Nivel del mar | Datum común IOC ↔ UHSLC y más estaciones con serie larga | Referencias de nivelación PSMSL/GLOSS; IOC histórico (King Edward Point, O'Higgins, Puerto Williams) | Quitar el supuesto de residuo medio nulo en 30 días |
| Navegación | Observaciones de oleaje para corregir el modelo de olas | Boyas SOFS (IMOS), boyas Spotter de expediciones, reportes VOS de buques | Corrección ML del sesgo de Hs en el Drake |
| Navegación | Hielo y témpanos en la ruta | AMSR2 3,125 km (Univ. Bremen), posiciones de témpanos USNIC/BYU | Ventanas de cruce con riesgo de hielo |
| Hielo marino | Campos (no solo extensión por sector) y forzantes | NSIDC-0081/0803 concentración diaria + ERA5 viento/temperatura | Pronóstico espacial del borde (estilo IceNet, ver abajo) |
| Geofísica KU | Espesor de sedimento independiente de las líneas sísmicas ya usadas | SDLS (Antarctic Seismic Data Library System), perfiles nuevos de campañas | La compuerta 2 (ganarle a la interpolación espacial) sigue sin pasar |
| Modelos NASA (Prithvi WxC, Earth-2) | GPU NVIDIA con ≥40 GB y datos MERRA-2 (cuenta Earthdata) | GPU en la nube cuando se decida | Reducción de escala de viento/olas en el Drake |

## Repositorios útiles (GitHub, diciembre 2026)

| Repositorio | Licencia | Para qué |
|---|---|---|
| [icenet-ai/icenet](https://github.com/icenet-ai/icenet) | MIT | Pronóstico de hielo marino con deep learning (BAS/Turing); siguiente paso para el borde del hielo |
| [wesleybowman/UTide](https://github.com/wesleybowman/UTide) | MIT | Análisis armónico de marea (ya integrado) |
| [pyTMD/pyTMD](https://github.com/pyTMD/pyTMD) | MIT | Marea de modelos globales (CATS2008 antártico) donde no hay mareógrafo |
| [NASA-IMPACT/Prithvi-WxC](https://github.com/NASA-IMPACT/Prithvi-WxC) | MIT | Modelo fundacional de tiempo de NASA/IBM (requiere GPU) |
| [NVIDIA/earth2studio](https://github.com/NVIDIA/earth2studio) | Apache-2.0 | Pronóstico con modelos de IA (FourCastNet, etc.; requiere GPU) |
| [google-research/timesfm](https://github.com/google-research/timesfm) · [amazon-science/chronos-forecasting](https://github.com/amazon-science/chronos-forecasting) | Apache-2.0 | Modelos fundacionales de series de tiempo; candidatos a comparar contra el ML de hielo y residuo |
| [roboflow/rf-detr](https://github.com/roboflow/rf-detr) | Apache-2.0 | Detector a ajustar con etiquetas polares (evitar YOLO de Ultralytics: AGPL) |
| [mlfoundations/open_clip](https://github.com/mlfoundations/open_clip) | ver repo | Clasificación sin entrenamiento (niebla, hielo, mar abierto) como señal adicional |

## Límites y reglas

- La navegación es salida de modelos públicos; no sustituye METAREA VI ni los partes oficiales.
- Las webcams verificadas no publican licencia de republicación: OLEA guarda métricas, hora, SHA-256 y enlace, no la imagen.
- Solo fotos CC0 / dominio público / CC BY / CC BY-SA, con su atribución. El catálogo público excluye Instagram, Facebook, X y TikTok.
- Cualquier análisis de imágenes de Instagram para ML se realiza dentro del entorno seguro autorizado
  de Meta. Solo se exportan resultados agregados aprobados, como conteos, tablas y figuras.
- Nunca se detectan ni cuentan personas.

## Piloto espacial de Bellingshausen

El pronóstico de extensión por sector que entró en el PR #73 se complementa con una referencia por celda de 25 km. El piloto cubre un dominio acotado dentro de la región de Bellingshausen y usa concentración OSI-438 por celda. El pronóstico sectorial usa extensión NSIDC agregada para Bellingshausen–Amundsen. Sus métricas tienen escalas y unidades distintas. Para reproducir el piloto, instalar sus dependencias con uv en un directorio externo.

```powershell
uv run --no-project --python 3.12 python scripts/setup_sea_ice_research.py --tools-dir C:/AMOH.worktrees/sea-ice-tools --pilot-only
& C:/AMOH.worktrees/sea-ice-tools/venv-pilot/Scripts/python.exe scripts/run_sea_ice_spatial_pilot.py --data C:/AMOH/data --date 2025-08-01
```

Con Git 2.49+ se puede omitir `--pilot-only` para instalar las herramientas de investigación. El instalador fija las revisiones de siete repositorios externos. Instala HyP3 SDK y Copernicus Marine Toolbox en el entorno del piloto, y OceanBench en otro entorno por su versión de Copernicus. Agregar `--install-models` para instalar CryoCast, Earth2Studio, Aurora, TerraTorch e icepyx en entornos individuales. SeaIceExtent queda disponible como código de referencia y la instalación de TerraTorch cubre la biblioteca, con los pesos de Prithvi-EO por descargar al ejecutar el modelo elegido. En Linux el intérprete de cada entorno está en `bin/python`.

En este equipo, CryoCast y Earth2Studio se instalaron mediante Ubuntu en WSL. CryoCast depende de una versión de eccodeslib sin rueda para Windows, y Earth2Studio requiere compilar pygrib en ese sistema. Para instalarlos en WSL usando las revisiones obtenidas arriba:

```bash
for name in cryocast earth2studio; do
  uv venv --python 3.12 "$HOME/olea-sea-ice-tools/venv-$name" &&
  uv pip install --torch-backend cpu \
    --python "$HOME/olea-sea-ice-tools/venv-$name/bin/python" \
    "/mnt/c/AMOH.worktrees/sea-ice-tools/$name"
done
```

El piloto conserva los NetCDF originales en `--data/sea_ice_pilot` y escribe a stdout un JSON con las huellas SAR, fechas, URL y hashes SHA-256. ASF devolvió 15 escenas GRD de Sentinel-1 en modo EW con HH+HV para el dominio 90–55° O y 73–61° S. La evaluación reutiliza la concentración inicial OSI-438 del 1 de agosto de 2025 como pronóstico y compara con las observaciones posteriores en las celdas válidas comunes. Se excluyen tierra, lagos, temperatura alta e interpolación espacial o temporal. El IoU mide el solapamiento de hielo al aplicar un umbral de concentración del 15 %. El informe asocia los IDs de Sentinel-1 a la observación inicial y a cada fecha de verificación por día UTC. Son escenas candidatas para validación, con cobertura espacial y coincidencia horaria por verificar. Usar `--baseline-only` para calcular la referencia sin consultar ASF, o `--offline` para hacerlo sin red con los cuatro NetCDF en caché.

| Plazo | Celdas | MAE (puntos porcentuales) | IoU |
| --- | ---: | ---: | ---: |
| +1 día | 2.642 | 3,98 | 0,911 |
| +3 días | 2.642 | 5,80 | 0,872 |
| +7 días | 2.642 | 6,73 | 0,867 |

La concentración procede de [OSI SAF OSI-438](https://osi-saf.eumetsat.int/products/osi-438), copyright 2025 EUMETSAT. Las escenas proceden del [catálogo ASF](https://docs.asf.alaska.edu/api/keywords/). El resultado corresponde a una fecha inicial y sirve como referencia retrospectiva. Para comparar Copernicus y CryoCast, se requieren pronósticos archivados de las mismas fechas de emisión, más fechas de inicio y una rejilla de evaluación común. El catálogo SAR aporta candidatas para comprobar productos preprocesados y evaluar la segmentación de SeaIceExtent. La evaluación de viento y oleaje con Earth2Studio o Aurora y los flujos con Prithvi-EO e ICESat-2 quedan pendientes.

### Capas en el Observatorio

En la biblioteca de capas del mapa, el dominio Ambiente incluye las revisiones fijas de los siete repositorios de investigación y el resultado de la referencia retrospectiva OSI-438. La búsqueda por nombre lleva al enlace de GitHub y al estado de cada integración.

- **OSI-438** presenta cuatro capas fechadas de concentración para Bellingshausen como centros de celda de 25 km. Las mismas máscaras de calidad del piloto se aplican al exportar cada capa.
- **Sentinel-1** presenta las huellas de 15 escenas candidatas de ASF para el mismo período. Su geometría cubre el área de adquisición.
- **ERA5 vía Earth2Studio** presenta un corte del 21 de junio de 2026 a las 12:00 UTC para temperatura a 2 m, temperatura del mar, concentración de hielo, rapidez del viento a 10 m, presión a nivel medio del mar y altura significativa del oleaje. El mapa carga cada variable bajo demanda con submuestreo de la rejilla original entre 85° S y 50° S.

Con el entorno del piloto, ejecutar `python scripts/build_polar_research_layers.py --data C:/AMOH/data`. La exportación registra los hashes de los archivos de entrada y salida y reutiliza la captura ASF versionada. Pasar `--refresh-sar` para repetir la consulta histórica a ASF. La exportación prepara todas las capas y sus hashes antes de reemplazar los archivos publicados. Si falla la consulta a ASF o falta un insumo, se conserva la exportación anterior.
