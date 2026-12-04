# OLEA · Evaluación para mejora continua

Corte del 4 de diciembre de 2026. Código evaluado en `585d4957c5e0c6316c28206c4a35e793e2550015`. Los [hallazgos técnicos](OLEA_REPOSITORY_AUDIT.md) recogen la evidencia puntual. Esta evaluación añade el inventario, los criterios de aceptación y un orden de trabajo. Los responsables y objetivos son propuestas. Las conclusiones se limitan a los archivos, rutas y ejecuciones verificadas.

## Código, lenguajes y arquitectura

| Área | Inventario y evaluación | Mejora verificable |
|---|---|---|
| Frontend TypeScript y React | 175 TSX y 133 TS en el árbol base. React y Vite publican el observatorio. Spilhaus usa Canvas, MapLibre gestiona el mapa y Cesium el globo. Parte de los datos y la lógica de interacción se comparte entre vistas. | Medir por motor las peticiones, memoria, tiempo de frame y tiempo hasta interacción. Verificar paridad de leyendas, unidades, fuente y estado de disponibilidad. |
| Tipado y contratos compartidos | [Configuración de la aplicación](../apps/web/tsconfig.app.json) con ES2023 y comprobación de elementos sin uso. Sin `strict` habilitado. El [paquete de contratos](../packages/contracts) y [los modelos Python](../services/backend/app/schemas.py) se mantienen en lenguajes distintos. | Introducir comprobación estricta por módulos. Validar los tipos consumidos por el frontend contra OpenAPI en CI y probar respuestas incompletas, nulas y con error. |
| Python | 44 archivos Python en el árbol base. FastAPI expone servicios y DuckDB almacena observaciones. Scripts separados generan, validan y publican productos. [Dependencias del backend](../services/backend/requirements.txt) fijadas directamente. | Añadir auditoría del conjunto resuelto en un entorno limpio. Ejecutar análisis estático y medir cobertura de ramas en transformación científica, autorización y persistencia. |
| JavaScript, CSS y HTML | 6 MJS, 2 JS, 4 CSS y 4 HTML. Los MJS incluyen validaciones de navegador. La revisión en navegador cubrió el mapa polar y recorridos concretos. | Convertir las comprobaciones de mapa en pruebas repetibles de CI. Verificar teclado, foco, movimiento reducido, contraste, símbolos, zoom y errores de WebGL. |
| YAML, configuración y datos | 7 YML y 2 YAML, con seis workflows en GitHub. El árbol incluye 49 JSON y 7 GeoJSON. El inventario incluye archivos versionados y excluye bases, datos y dependencias externas al árbol. | Validar esquemas, integridad, licencias, cobertura y procedencia en la cadena de publicación. Registrar el commit y los manifiestos del artefacto desplegado. |

## APIs y contratos de publicación

El [backend](../services/backend/app/main.py) declara 22 operaciones, 18 GET y 4 POST. La [suite HTTP](../services/backend/tests/test_api_endpoints.py) invoca directamente 18 de las 22 operaciones. El conteo normaliza los parámetros de ruta y excluye el exportador de Pages. Cubre una o más llamadas por operación y no mide líneas, ramas, permisos ni combinaciones de entrada.

| Área | Operaciones auditadas | Pruebas que faltan o deben ampliarse |
|---|---|---|
| Estado y tráfico aéreo | GET `/health`, `/api/health`, `/api/system/status`, `/api/network-info`, `/api/traffic/aircraft` | Añadir casos directos para `/health` y tráfico aéreo. Distinguir fuente caída, respuesta sin observaciones y snapshot vencido. |
| AIS | GET `/ais/summary`, `/api/vessels`, `/ais/vessel/{mmsi}`, `/ais/routes`, `/ais/encounters`, `/ais/behavior/{mmsi}`, `/ais/environment/{mmsi}` | Ejercitar `/ais/routes` directamente. Validar datos incompletos, fechas, tamaño de respuesta y semántica de encuentro. |
| Observaciones | GET y POST `/api/observations` | Comprobar visibilidad por propietario, rol y permiso. Asegurar exclusión de registros privados en listados y exportaciones públicas. Probar rechazo de altas no autorizadas y límites. |
| Ciencia y pronóstico | POST `/api/matchups/evaluate`, `/api/science/gsd`, `/api/pythia/brier-weights`. GET `/api/forecast-rings` | Agregar prueba directa de forecast y caso válido de GSD. Verificar rangos, unidades, tiempo de cálculo, incertidumbre y fallos del proveedor. |
| Expediciones, pasaporte y recompensas | GET `/api/expeditions`, `/api/expeditions/{expedition_id}`, `/api/passport/me`, `/api/rewards` | Revisar la frontera de privacidad de los agregados y la identidad implícita en `/me` antes de aceptar tráfico público en el backend. |

El [exportador de Pages](../services/backend/scripts/export_api_static.py) genera nueve respuestas GET estáticas con una base temporal y modo offline por defecto. La publicación web por sí sola no acredita que el servicio FastAPI esté accesible en Internet. Para cada endpoint visible debe documentarse si el cliente usa snapshot, servicio vivo o fallback, y qué fecha representa cada respuesta. Las rutas de escritura requieren verificación en un entorno controlado.

## Fuentes y operación

| Integración | Evidencia disponible | Siguiente control |
|---|---|---|
| AIS, ADS-B y RAATD | [El cruce espacial](../apps/web/src/lib/live-spatial-feeds.ts) combina posiciones AIS con fijos históricos. El [workflow aéreo](../.github/workflows/olea-traffic.yml) publica observaciones con fecha y se programa cada diez minutos. | Registrar fuente, alcance geográfico, hora de observación y antigüedad. Identificar explícitamente la proximidad histórica. Verificar disponibilidad por sector durante siete días antes de publicar un objetivo de frescura. |
| CelesTrak y Open-Meteo | [El workflow de datos abiertos](../.github/workflows/update-open-data.yml) programa snapshots dos veces por hora. La cadencia configurada no mide la puntualidad efectiva. | Medir retraso entre dato, procesamiento y publicación. Validar época orbital y tiempo de referencia y de validez del modelo según corresponda. |
| Sentinel STAC, HYCOM e imagen base | [Earth Search](../apps/web/src/lib/live-spatial-feeds.ts) aparece en el código. El sondeo del mapa mostró HYCOM no disponible en el punto consultado. | Medir disponibilidad, límites, cobertura polar, atribución y respuesta de la interfaz cuando el proveedor falla. Mantener pendiente la validación de cuotas, licencias y contratos de todos los proveedores, incluida cualquier futura integración de Google. |
| Quantarctica, capas polares y productos científicos | 18 activos Quantarctica, 9 capas de calor y 24 productos en validaciones del repositorio. Los checksums verifican integridad del archivo. | Cada producto debe aportar origen, licencia, cobertura, unidades, fecha, método y límites de interpretación. Mantener bloqueados GFW de muestra, MARIS sin muestras ≤50° S, SAR con relleno y capas Natural Earth renombradas. |
| GitHub Actions y Pages | [CI](../.github/workflows/ci.yml) valida compilación, lint, workers y backend. [Pages](../.github/workflows/deploy-pages.yml) genera un artefacto con datos y snapshots. Copilot Lite devolvió dos observaciones en el [PR #68](https://github.com/juanshuertas/antarctic-maritime-observation-hub/pull/68). | Guardar evidencia de cada gate. Mostrar como omitida cualquier revisión que no se ejecute. Probar el artefacto publicado, el rollback y el hash del bundle. |

## Plan y medición

| Ventana propuesta | Responsable sugerido | Trabajo y evidencia de cierre |
|---|---|---|
| Días 1–30 | Backend y mantenimiento | Confirmar límites de exposición. Corregir visibilidad y escritura de observaciones. Exigir cero registros privados en pruebas de lectura anónima y exportación pública. Resolver el aviso de DOMPurify con auditoría del lockfile y regresión del globo. Corregir etiquetas y fechas de RAATD en todas las vistas. |
| Días 31–60 | Frontend, datos y CI | Ejercitar 22/22 operaciones con pruebas de contrato y casos de error. Añadir escenarios de globo, Spilhaus, capas, calor, dron, movimiento reducido y WebGL no disponible. Validar metadatos obligatorios en el 100 % de los productos publicados incluidos en los manifiestos. |
| Días 61–90 | Operación y responsables de área | Medir al menos siete días de frescura por proveedor. Proponer presupuestos por dispositivo a partir de mediciones físicas. Ensayar recuperación de Pages y repetir la auditoría con resultados comparables. |

Registrar en cada versión el commit, plataforma, navegador, viewport, capas activas, caché y fecha. Medir el intervalo de frame p95 durante 30 segundos de navegación y el número de frames en 10 segundos de reposo. Medir frescura como publicación menos fecha de observación, separada por fuente. Para el backend, publicar operaciones ejercitadas sobre operaciones registradas y cobertura de ramas de los módulos críticos por separado.

Dar seguimiento quincenal a fecha, responsable, evidencia y estado de cada hallazgo. Para una publicación considerar obligatorios el contrato y las pruebas de autorización cuando cambie una API, las verificaciones de manifiestos cuando cambien datos y la regresión visual cuando cambie el mapa. Si el check de revisión se omite, registrarlo como tal en el PR.

## Límites del corte

La auditoría combinó inventario del árbol, inspección dirigida, recuento de operaciones y verificaciones ejecutadas. Quedan pendientes la revisión manual línea por línea de los 479 archivos, un escaneo completo del entorno Python resuelto, la verificación de cuotas y licencias de todos los servicios, los perfiles en dispositivos físicos y la revisión de despliegues del backend con autorización de sus dueños. El informe no modifica código ejecutable, configuración ni datos publicados.
