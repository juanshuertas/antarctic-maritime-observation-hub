# OLEA R1 · Diagnóstico móvil (web, no nativo)

Aplicación estática para identificar qué puede **entregar el navegador**, no para certificar el hardware. No solicita acceso al abrirse. En una sesión hay cuatro pruebas independientes: flujo de cámara local sin audio, aceleración y rotación, orientación, y muestra de localización sin guardar coordenadas. En iOS, si el navegador expone una llamada explícita de permiso, se invoca a partir del toque de la prueba. En otras plataformas, la presencia de la API o de un evento sin valores no se considera éxito.

## Abrir y verificar

En PowerShell, dentro de esta carpeta:

```powershell
py -m http.server 8080 --bind 127.0.0.1
```

En el mismo equipo, visita `http://localhost:8080`. Para probar desde el **teléfono**, sirve estos tres archivos (`index.html`, `style.css`, `diagnostico.js`) en un origen HTTPS que controles y abre la página directamente en Safari iOS o Chrome Android, no dentro de un iframe. `http://192.168…` desde el teléfono no equivale a localhost. Un enlace al archivo en GitHub no ejecuta la app. No hay backend, cuenta, dependencias web ni service worker. Al perder visibilidad, detener o salir, se cierran las pruebas; la vista previa se apaga automáticamente tras una lectura válida. El JSON exportado no contiene ubicación exacta, foto, audio, correo, identificadores de cámara o agente del navegador. Pedir la posición sí deja que el sistema la determine; la política del navegador/SO rige sus propios servicios. Borrar quita resultados de memoria, no cambia permisos ni borra archivos ya descargados.

Prueba **en cada modelo y navegador**: abre sin conceder nada, deniega una prueba, permítela después en la configuración del sitio, comprueba una muestra válida, detén, exporta y borra. Registra modelo comercial, SKU y versión SO/navegador **por separado** en la hoja de banco; no derivarlos del reporte.

| Capacidad | Qué valida este prototipo | Siguiente verificación nativa |
|---|---|---|
| Cámara | Resolución efectiva del flujo recibido y orientación si se informa; no captura fotos | iOS AVFoundation y Android Camera2: enumerar capacidades, formato RAW y calibración por cámara |
| IMU y orientación | Aceleración/rotación cuando hay valores y ángulos con indicación de absoluto/relativo; las unidades siguen DeviceMotion | iOS Core Motion y Android SensorManager: frecuencia real, sesgo, magnetómetro y sensores físicos/fusionados |
| Ubicación | Permiso y precisión horizontal estimada informada; no prueba señal GNSS ni exactitud | iOS Core Location; Android LocationManager y GnssMeasurements cuando esté disponible. Verificar contra referencia |
| Presión atmosférica | Fuera del prototipo web | iOS CMAltimeter / Android TYPE_PRESSURE con comprobación de disponibilidad |
| LiDAR / profundidad | Fuera del prototipo web | iOS ARKit con supportsFrameSemantics(.sceneDepth); Android Camera2/ARCore según modelo. Profundidad en aire, no batimetría |
| Luz y proximidad | Fuera del prototipo web | Android SensorManager donde existan; en iOS verificar lo realmente accesible, sin sustituir un instrumento calibrado |
| Hall, biometría, RF | Fuera del prototipo; sin recopilar muestra ni identificadores | No requeridos por OLEA R1; no inferir acceso crudo a partir de una ficha comercial |

Verificación digital reproducible: `node --check diagnostico.js` y `node smoke-node.cjs` (DOM y sensores simulados); la prueba Playwright de navegador `smoke.py` requiere Python + Playwright + Chromium funcional (`CHROMIUM` permite indicar el binario). **La prueba con un navegador real no se completó en el equipo de desarrollo porque el lanzador no tenía el binario de Chromium; tampoco se probó en un teléfono físico.**

Fuentes: [W3C Device Orientation](https://www.w3.org/TR/orientation-event/), [WebKit Safari](https://webkit.org/blog/17862/), [Apple Core Motion](https://developer.apple.com/documentation/coremotion/), [Apple ARKit sceneDepth](https://developer.apple.com/documentation/arkit/arconfiguration/framesemantics-swift.struct/scenedepth), [Android Sensors](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview), [Android Camera2](https://developer.android.com/reference/android/hardware/camera2/CameraCharacteristics).
