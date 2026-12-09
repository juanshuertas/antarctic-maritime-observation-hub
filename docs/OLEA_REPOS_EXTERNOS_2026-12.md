# Repositorios externos candidatos (revisión 8 dic 2026)

Búsqueda en GitHub de proyectos activos en 2026 que encajan con piezas concretas de OLEA.
Ninguno está integrado todavía; cada fila dice para qué serviría y qué hay que comprobar antes.
Regla de siempre: nada entra como dato publicado sin fuente verificable y SHA-256.

| Repositorio | Qué es | Para qué en OLEA | Antes de usarlo |
|---|---|---|---|
| [ianjonsen/aniMotum](https://github.com/ianjonsen/aniMotum) (R, TMB) | Modelos de espacio de estados para telemetría animal (Argos/GPS); predice posiciones a intervalos regulares con incertidumbre. | Sustituir la interpolación lineal entre fijos diarios del motor Mapped Earth por posiciones horarias con elipse de error real. | Corre en R; generar un producto nuevo con SHA-256 y documentar parámetros del ajuste. |
| [Gaia3D/mago-3d-terrainer](https://github.com/Gaia3D/mago-3d-terrainer) (Java) | Generador de terreno quantized-mesh para Cesium desde GeoTIFF. | Desbloquear "Relieve IBCSO/BedMachine en Cesium 3D" (tabla de bloqueos). | Probar con IBCSO v2 (EPSG:9354) reproyectado; revisar licencia; tamaño de teselas para Pages. |
| [AustralianAntarcticDivision/blueant](https://github.com/AustralianAntarcticDivision/blueant) (R) | Catálogo y descargador de datos ambientales antárticos (hielo marino, SST, altimetría…). | Fuente reproducible para capas de hielo/SST con metadatos de origen. | Verificar cada dataset en su proveedor; mapear a `scientific_products.json`. |
| [kj0703/Antarctic-Grounded-Iceberg-Detection](https://github.com/kj0703/Antarctic-Grounded-Iceberg-Detection) (Python) | Código del dataset ESSD de icebergs varados circumantárticos desde Sentinel-1. | Capa de icebergs varados con DOI; complementa el indicador "Icebergs" de la barra superior. | Usar el dataset publicado (DOI de ESSD), no reprocesar; confirmar licencia. |
| [zwang-geog/mapbox-exif-layer](https://github.com/zwang-geog/mapbox-exif-layer) (JS) | Capa personalizada MapLibre: partículas de viento GPU y ráster suavizado desde PNG/GeoTIFF. | Reemplazar partículas procedurales del mapa 2D por campos reales (Open-Meteo/GFS ya cosechados). | Revisar licencia y que acepte la rejilla que ya publicamos. |
| [fatiando/boule](https://github.com/fatiando/boule) · [fatiando/ensaio](https://github.com/fatiando/ensaio) (Python) | Elipsoides de referencia y gravedad normal; datasets de práctica de Fatiando a Terra. | Revisar la corrección de gravedad normal en los predictores KU (AntGG) y probar el pipeline con datos de práctica conocidos. | Solo pruebas y cálculo; ensaio no sustituye datos reales. |
| [M0r13n/pyais](https://github.com/M0r13n/pyais) (Python) | Decodificador/codificador AIS (AIVDM/AIVDO), muy mantenido. | Si se incorpora un receptor propio (p. ej. AIS-catcher a bordo), decodificar en el backend. | Solo con tramas reales; no aplica a Open Waters (ya JSON). |
| [jvde-github/AIS-catcher](https://github.com/jvde-github/AIS-catcher) (C++) | Receptor AIS con RTL-SDR. | Estación AIS propia en campaña (PB124 / expedición) con datos de primera mano. | Hardware SDR; políticas de publicación de MMSI. |
| [auto-sea-way/asw](https://github.com/auto-sea-way/asw) (Rust) | Rutas marítimas globales sobre H3 desde costas OSM. | Distancias por mar (no gran círculo) para métricas buque-fauna. | Validar costa antártica de OSM frente a ADD/Quantarctica. |

Referencia de física de animación: [Mapped Earth · Migrations](https://mapped.earth/migrations). OLEA reimplementa su modelo
(reloj anual, posición por fecha, estela muestreada en el tiempo) sobre fijos reales RAATD en
`apps/web/src/lib/fluid-migration-engine.ts`; Mapped Earth anima recorridos simulados a partir de avistamientos.
