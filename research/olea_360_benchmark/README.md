# Reconocimiento en fotos 360: antes y después (28 dic 2026)

Medición local del cambio que corta las fotos 360 en vistas derechas. Nada de esta carpeta se publica en el mapa.

## Qué se midió

- **Fotos 360 de prueba.** No hay fotos 360 con etiquetas humanas en el repositorio, así que se armaron: cada uno de
  los 9 cuadros reales de usap.gov (dominio público) del 28 dic 2026 que están en `pb124-pages:olea/data/live/ocean/4d/`
  se pone, como si fuera una cámara de 60° de ancho, dentro de una foto 360 de 4096×2048 (el resto gris), en seis
  lugares: en el horizonte, 30° y 55° hacia abajo, y sobre la costura de 0/360°. También en una franja de 4096×1300
  (sube y baja 57°), en el horizonte y 30° abajo.
- **Referencia.** Lo que el mismo modelo reconoce en el cuadro derecho, completado a cuadrado como hace OWLv2. Se cuenta
  como encontrado si la foto 360 da una caja de la misma clase que coincide (IoU ≥ 0,3, también a través de la costura).
  Los cuadros sin nada reconocido se saltan; quedan 6 cuadros y 34 objetos por lugar.
- **Modelo.** CenterNet COCO (de `@vladmandic/human` 3.3.6, MIT), umbral 0,3. **No es OWLv2**: esta sesión no pudo
  descargar OWLv2 ni los pesos de torchvision (huggingface.co y download.pytorch.org bloqueados por la red). La geometría
  es la misma para cualquier modelo; las cifras absolutas con OWLv2 serán otras.

## Resultado

Objetos encontrados de los que el modelo ve en la foto derecha:

| Foto 360 de 4096×2048 | Servidor antes | Web antes | Ahora (web y servidor) |
| --- | ---: | ---: | ---: |
| En el horizonte | 0 / 68 | 50 / 68 | 50 / 68 |
| 30° abajo | 0 / 68 | 46 / 68 | 50 / 68 |
| 55° abajo | 0 / 68 | 0 / 68 | 49 / 68 (3 contados dos veces) |
| **Total** | **0 / 204** | **96 / 204** | **149 / 204** |

| Franja de 4096×1300 | Servidor antes | Web antes | Ahora |
| --- | ---: | ---: | ---: |
| En el horizonte | 2 / 68 | 16 / 68 | 54 / 68 |
| 30° abajo | 4 / 68 | 28 / 68 | 50 / 68 |

- Servidor antes: una foto 2:1 iba entera al modelo (el corte era 2,2:1) y reducida a 1280 px; un objeto quedaba de
  unos pocos píxeles.
- Web antes: ocho vistas del horizonte; nada por debajo de unos 40°. Las franjas iban por ventanas de la imagen estirada.
- Ahora: ocho vistas de 80° en el horizonte y, si la foto baja más de 60°, doce de 70° mirando 45° hacia abajo. Se
  probaron seis disposiciones del anillo de abajo; con seis vistas, lo que caía entre dos casi no se encontraba (3 de 34),
  porque mirando hacia abajo lo que no está al centro de la vista sale inclinado.
- Costo: 20 lecturas del modelo por foto 2:1 en vez de 8 (web) o 1 (servidor). Con CenterNet en CPU: 8,3 s contra 3,4 s.
- Lo que sigue sin leerse: el cielo por encima de unos 40° y el pie de la cámara (por debajo de unos 80°).
- «Extra» en `results.json` son cajas que no están en la referencia: pueden ser aciertos que la referencia no tuvo o
  errores; no se revisaron a mano.

## Repetir

```bash
mkdir bench && cd bench && npm init -y && npm i @tensorflow/tfjs@4 @tensorflow/tfjs-backend-wasm@4 sharp
npm pack @vladmandic/human@3.3.6 && tar xzf vladmandic-human-3.3.6.tgz && cp package/models/centernet.* .
# labels.json: los 80 nombres de package/src/object/labels.ts, en orden
cp <repo>/research/olea_360_benchmark/{run.mjs,centernet.mjs} .
mkdir old new frames
git -C <repo> show 4995123:apps/web/src/lib/panorama.ts > old/panorama.ts
git -C <repo> show 4995123:apps/web/src/lib/detect.ts > old/detect.ts
cp <repo>/apps/web/src/lib/{panorama,detect}.ts new/
# frames/: los .webp (sin _d) de pb124-pages:olea/data/live/ocean/4d/*/ del 28 dic 2026
PLACES='0,0;180,0;0,-30;180,-30;0,-55;45,-55' OUT=results_2x1.json node run.mjs
EH=1300 PLACES='0,0;180,0;0,-30;180,-30' OUT=results_strip.json node run.mjs
```

Pendiente: repetir con OWLv2 en una máquina que pueda descargarlo, y con fotos 360 reales etiquetadas a mano.
