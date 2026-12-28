# OLEA Studio: obras 4D con datos reales

Cada obra es una losa del Océano Austral dibujada con gaussianas muy alargadas sobre papel blanco. Está en `/olea/studio/`.

| Lo que se ve | De dónde sale |
|---|---|
| Relieve, trazo siguiendo las curvas de nivel | IBCSO v2 |
| Trazos al ras del mar | Corriente del modelo de Copernicus Marine, vía Open-Meteo |
| Hebras por encima | Viento a 10 m |
| Color de acento | Solo los valores más altos: corriente (percentil 93), viento (95), gravedad AntGG2021 (95, en Alabaster) |

Las capas no son del mismo instante: el viento es del 18 dic 2026 y la corriente del 27. Fechas, licencias y SHA-256 de cada fuente viajan en `data/*.json` y en `metadata.json`. El relieve está exagerado (13 a 62 veces, según la región). Es una obra, no un mapa para navegar.

## Expediciones Antárticas de Colombia

Las doce expediciones del Programa Antártico Colombiano, más «Doce veranos» y «111 publicaciones».

| Marca | Qué dice |
|---|---|
| Plomada | Estación con coordenada publicada, en su fecha, hasta el fondo. Hay 106: 65 de la I (CIOH) y 41 de la V (CCO) |
| Columna | Base o lugar que la fuente nombra. Un hilo por proyecto cuando se sabe cuántos hubo allí |
| Anillo | Proyectos, investigadores y lances de roseta. Son cantidades: no ocupan un lugar |
| Hebras de viento | ERA5 de las fechas de esa expedición, doce días por vuelta |

- **Columnas cambiadas:** 44 estaciones vienen con latitud y longitud invertidas en el informe original (BAT1–BAT18, BAT20 y NYU1–NYU29). Solo al revés caen en el estrecho de Gerlache; llevan `columns_swapped`. En la serie NYU, la lectura corregida queda a 2–50 km de las otras estaciones del mismo día; la impresa, a 135–273 km.
- **Sobre tierra:** 8 estaciones caen en tierra o hielo según IBCSO y se dibujan sin profundidad. Seis son de la serie NYU: puede haber error de posición en el informe.
- **Fechas:** la VIII y la X no publican fechas; se usa el verano austral. El final de la XII es aproximado.
- **Sin dato:** la CCO no publica cuántos investigadores hubo en la X. No se dibuja corriente, porque no hay un campo de esas fechas.
- **Cifras:** las de cada página no suman el total del folleto oficial (104 proyectos y 247 investigadores).
- Obra independiente. No es un producto oficial del Programa y no usa sus fotos ni logos.

## Programa de escritorio

`exports/OLEA_Studio.html` es el estudio completo en un archivo. Se abre con doble clic, sin instalar ni conectarse. Guarda imagen, imagen 4K, video, obra viva, corte 3D y ficha. Acepta un CSV propio con `lat`, `lon` y `fecha`.

## Usar

```bash
python3 art/splats4d/scripts/bake.py         # datos reales → data/*.json
python3 art/splats4d/scripts/expeditions.py  # expediciones y viento ERA5 → data/expeditions.json
node art/splats4d/scripts/test.mjs        # reproducible, vuelta cerrada, sin azar del navegador
node art/splats4d/scripts/build.mjs       # → apps/web/public/studio y exports/OLEA_Studio.html
node art/splats4d/scripts/export.mjs      # las 5 de collection.json → exports/
node art/splats4d/scripts/export.mjs --only olea-02-ross-slate --aspect 1:1
node art/splats4d/scripts/export.mjs --recipes art/splats4d/coleccion-expediciones.json
```

Para ver en vertical: abre el estudio y elige «Vertical 9:16», o usa `piece.html?aspect=9:16`. La tecla H oculta los controles.

`export.mjs` necesita Playwright con Chromium y, para el video, ffmpeg. MP4: `ffmpeg -i loop.webm -c:v libx264 -crf 17 -pix_fmt yuv420p -movflags +faststart loop.mp4`.

## Qué es reproducible

La receta (`collection.json`) da los mismos bytes en la escena, en `piece.html` y en `scene.ply`. La imagen y el video dependen de la tarjeta gráfica: pueden variar en décimas de tono.

`scene.ply` es un corte 3D quieto del instante elegido; la obra completa tiene tiempo.

Antes de vender: lee `LICENSES_TO_CHECK.md` de cada edición. Aquí no hay contratos, carteras ni acuñación.
