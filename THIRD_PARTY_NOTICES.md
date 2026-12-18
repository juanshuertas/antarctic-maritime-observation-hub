# Avisos de terceros

Este archivo registra el código de terceros que OLEA adapta dentro del repositorio
y las bibliotecas que agrega el visor 3D. Las demás dependencias conservan sus
licencias, listadas en `pnpm-lock.yaml`.

## gods-eye-view (código adaptado)

- Fuente: <https://github.com/bilawalsidhu/gods-eye-view>, commit `3c4c9069d35070123135a47637be66d174a8d338` (17 dic 2026)
- Copyright (c) 2026 Bilawal Sidhu
- Licencia: MIT. Texto completo en `apps/web/src/lib/third-party/gods-eye-view/LICENSE`.
- Archivo adaptado: `src/layers/satellites/motion.js` → `apps/web/src/lib/third-party/gods-eye-view/orbit-reckoning.ts`
  (`sampleOrbit`, `reckonEarthFixed`; traducido a TypeScript; `ecefToGeodetic` es de OLEA).
- Ideas tomadas sin copiar código: seguir un objeto con un clic y dibujar solo cuando algo
  cambia o la pestaña está a la vista (`OleaVisor3D.tsx`).
- No se usa el nombre comercial, el logo ni la marca de ese proyecto. No se copia ningún
  dato, modelo 3D ni capa de cámaras o tráfico urbano. Los datos que ese proyecto agrupa o
  descarga conservan sus propias licencias (ver su `DATA_SOURCES.md`).

## three.js

- Paquete: `three` · Licencia MIT · <https://github.com/mrdoob/three.js>

## Spark (visor de splats)

- Paquete: `@sparkjsdev/spark` · World Labs · Licencia MIT · <https://github.com/sparkjsdev/spark>

## Referencia de diseño (sin código)

- app.godseyeview.ai: se miró solo su página pública como referencia. De ahí sale la idea
  de una lista de alertas con reglas escritas y una línea de tiempo (cuaderno OLEA_completo,
  sección 13.9). No se copió código, diseño, colores, textos ni marca.
- El visor web de wildflow.ai no es de código abierto: solo se usó como referencia. En el
  cuaderno se usa la biblioteca `wildflow-splat` (MIT, Sergei Nozdrenkov) para dividir
  inmersiones largas.
