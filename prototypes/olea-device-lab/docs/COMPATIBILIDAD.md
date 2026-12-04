# Compatibilidad: ficha vs. API vs. muestra

**Corte de fichas: 4 dic 2026.** Dimensiones oficiales de teléfono sin funda (alto × ancho × grosor; mm). No equivalen al tamaño sobre el saliente de cámaras. Se seleccionaron referencias recientes, no se presume que sean los únicos modelos compatibles.

| Teléfono | Nominal (mm) | Capacidades relevantes declaradas |
|---|---:|---|
| iPhone 18 Pro | 150 × 71,9 × 8,75 | LiDAR, cámaras, barómetro, acelerómetro, giroscopio, proximidad, luz ambiental, GNSS |
| iPhone 18 Pro Max | 163,4 × 78 × 8,75 | Misma categoría de sensores; probar por separado con funda, controles y lentes |
| Galaxy S26 Ultra | 163,6 × 78,1 × 7,9 | Acelerómetro, giro, magnético, presión, luz, proximidad, Hall, huella, cámaras y localización; ARCore Depth declarado para el modelo, no implica LiDAR |
| Pixel 11 Pro | 152,7 × 71,9 × 8,4 | Acelerómetro, giro, magnetómetro, presión, luz, proximidad, cámaras, GNSS doble banda; verificar profundidad por sesión |
| Pixel 11 Pro XL | 162,7 × 76,5 × 8,5 | Igual familia de sensores; validar ajuste y sujeción |
| Otros iPhone/Android | Medir con funda | El programa consulta API; no habilita canales por nombre comercial. Incluir al menos un modelo reacondicionado de gama media como control |

Fuentes: [Apple Colombia](https://www.apple.com/co/iphone-18-pro/specs/) · [Samsung S26 Ultra](https://www.samsung.com/ca/business/smartphones/galaxy-s/galaxy-s26-ultra-sm-s948wzsaxac/) · [Google Pixel 11 Pro/XL](https://store.google.com/es/product/pixel_11_pro_specs?hl=es) · [Google: equipos ARCore](https://developers.google.com/ar/devices/).

## Inventario por canal

| Canal | Usar ahora | Reserva / qué no inferir |
|---|---|---|
| Acelerómetro, giro y orientación | Eventos web si llegan muestras válidas; registrar unidades y referencia | Lecturas nativas de iOS Core Motion y Android SensorManager para tasas y canales explícitos; no equivalen a una IMU marina calibrada |
| Campo magnético y brújula | Orientación web solo si se reporta, sin prometer campo bruto ni norte verdadero | Core Motion y SensorManager; medir degradación cerca de acero o imanes; no montar con imanes |
| Cámara, lentes, luz y proximidad | Cámara RGB con permiso. Resolver compatibilidad con vista y foto de referencia | Controles RAW, térmicos, infrarrojo y zoom por formato/capacidad específica, no por megápixeles. Luz/proximidad se usan solo si el SO y API publican el dato; sin lux inferidos de autoexposición |
| LiDAR/ToF/profundidad AR | No capturado en web R1 | ARKit sceneDepth si se anuncia en ejecución; Camera2 DEPTH_OUTPUT o ARCore Depth bajo condiciones compatibles. La profundidad calculada por movimiento no prueba que exista ToF. Ninguno mide el fondo marino desde cubierta |
| Barómetro, temperatura y humedad | No capturados en web R1 | iOS CMAltimeter/Android TYPE_PRESSURE según disponibilidad, presión atmosférica, no profundidad del agua. Sensores ambientales opcionales en Android; estado térmico del dispositivo no es temperatura ambiente |
| GNSS / ubicación | Solicitar solo al probar; informe de compatibilidad sin coordenadas | Geolocalización web puede estar fusionada. GNSS bruto, cuando se expone y está autorizado, se verifica con API nativa y referencia. No RTK por ficha dual-banda; no GNSS bajo agua |
| NFC, UWB, BLE, USB y Wi‑Fi | Conectividad no equivale a sensor; R1 no depende de estas interfaces | Implementar proveedor externo con protocolo documentado, permisos y alternativas por plataforma. No asumir Web Bluetooth/USB en Safari |
| Micrófono, biometría, TrueDepth, huella, Hall | R1 no pide micrófono ni biometría; no recopila salud | Audio es opcional y separado; APIs biométricas devuelven autenticación, no dato biométrico bruto. TrueDepth/Face ID no equivale a LiDAR trasero. Hall solo si el fabricante lo expone |
| Satélite/SOS, módem y radio celular | No se usan | Funciones de emergencia no son enlace de misión ni telemetría accesible para una app general |

[Apple Device Sensors](https://developer.apple.com/documentation/technologyoverviews/device-sensors) · [ARKit Scene Depth](https://developer.apple.com/documentation/arkit/arconfiguration/framesemantics-swift.struct/scenedepth) · [Android Sensors](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview) · [Camera2](https://developer.android.com/reference/android/hardware/camera2/CameraCharacteristics) · [ARCore Depth](https://developers.google.com/ar/develop/depth).

## Decisiones de diseño y ensayo

- El teléfono registra, encuadra, anota y visualiza. La medición hidrográfica externa tiene su propio GNSS, sensor, reloj, datum, incertidumbre y datos crudos. No mezclar en el mismo producto observaciones ópticas y profundidades medidas sin mantener origen y calidad.
- Montar en seco. Medir ancho, grosor en la zona de apoyo, altura del resalto de cámaras y posición de botones/USB-C. Probar primero con una masa inerte y hacer el chequeo de encuadre en los lentes que se usarán. No usar el IP del teléfono como autorización para sumergirlo.
- Probar Safari en dos iPhone (Pro y uno no Pro), Chrome y Samsung Internet en S26 Ultra, Chrome en Pixel, y un Android sin barómetro o profundidad. No confundir una API presente con dato disponible: usar cuatro estados: no expuesto / depende de permiso / sin muestras / muestras válidas. Probar además denegar, cerrar cámara y repetir.
- Medir tasa efectiva y discontinuidades, picos en reposo y repetibilidad con referencia. Mantener coordenadas, personas, ventas y material arqueológico real fuera del repositorio público.
- Iteración R2: integrar equipo externo solo con un protocolo definido. Etiquetar cada dato por fuente, unidad, reloj y calibración. Probar primero con archivo de replay y después con sensor físico en banco.
