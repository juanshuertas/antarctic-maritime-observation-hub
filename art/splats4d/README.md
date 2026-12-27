# OLEA Studio: obras 4D con datos reales

Cada obra es una losa del Océano Austral dibujada con gaussianas muy alargadas sobre papel blanco. Está en `/olea/studio/`.

| Lo que se ve | De dónde sale |
|---|---|
| Relieve, trazo siguiendo las curvas de nivel | IBCSO v2 |
| Trazos al ras del mar | Corriente del modelo de Copernicus Marine, vía Open-Meteo |
| Hebras por encima | Viento a 10 m |
| Color de acento | Solo los valores más altos: corriente (percentil 93), viento (95), gravedad AntGG2021 (95, en Alabaster) |

Las capas no son del mismo instante: el viento es del 18 dic 2026 y la corriente del 27. Fechas, licencias y SHA-256 de cada fuente viajan en `data/*.json` y en `metadata.json`. El relieve está exagerado (26 a 62 veces, según la región). Es una obra, no un mapa para navegar.

## Usar

```bash
python3 art/splats4d/scripts/bake.py      # datos reales → data/*.json
node art/splats4d/scripts/test.mjs        # reproducible, vuelta cerrada, sin azar del navegador
node art/splats4d/scripts/build.mjs       # → apps/web/public/studio
node art/splats4d/scripts/export.mjs      # las 5 de collection.json → exports/
node art/splats4d/scripts/export.mjs --only olea-02-ross-slate --aspect 1:1
```

Para ver en vertical: abre el estudio y elige «Vertical 9:16», o usa `piece.html?aspect=9:16`. La tecla H oculta los controles.

`export.mjs` necesita Playwright con Chromium y, para el video, ffmpeg. MP4: `ffmpeg -i loop.webm -c:v libx264 -crf 17 -pix_fmt yuv420p -movflags +faststart loop.mp4`.

## Qué es reproducible

La receta (`collection.json`) da los mismos bytes en la escena, en `piece.html` y en `scene.ply`. La imagen y el video dependen de la tarjeta gráfica: pueden variar en décimas de tono.

`scene.ply` es un corte 3D quieto del instante elegido; la obra completa tiene tiempo.

Antes de vender: lee `LICENSES_TO_CHECK.md` de cada edición. Aquí no hay contratos, carteras ni acuñación.
