# Plan para pasar OLEA a Rust

Fecha: 2026-12-17. Base: `main` @ f3353bae.

## Qué hay hoy

| Componente | Lenguaje | Archivos | Líneas |
| --- | --- | ---: | ---: |
| `apps/web/src/lib` (motores de mapa, cálculo en el cliente) | TypeScript | 116 | 48.910 |
| `apps/web/src/components` | TSX | 69 | 37.502 |
| `apps/web/src/pages` | TSX | 35 | 24.470 |
| `apps/web/src/expeditions` | TSX/TS | 37 | 12.697 |
| `apps/web/src/passport` | TSX/TS | 29 | 5.359 |
| `services/backend/app` (FastAPI: AIS, análisis de comportamiento, geodesia, océano, métricas científicas) | Python | 27 | 6.984 |
| `scripts/` (ingesta, construcción de productos, validadores) | Python | 36 | 5.079 |
| `services/backend/tests` | Python | 11 | 1.336 |
| Scripts de Node (`*.mjs`) | JavaScript | 15 | 899 |

Total aproximado: 318 archivos TS/TSX (133.000 líneas) y 84 archivos Python (14.000 líneas).

## Criterio

Rust entra donde hay **cálculo**: lo que transforma datos, lo que valida
productos y lo que corre en el navegador sobre muchas celdas o puntos. Ahí
gana en velocidad, en tipos estrictos y en que una sola implementación sirve
para CLI, CI y navegador (WebAssembly).

Se quedan como están:

- **La interfaz** (React, MapLibre, Cesium, deck.gl). Reescribirla en un
  framework de Rust (Leptos, Dioxus) perdería mapas 3D, capas y componentes
  que hoy funcionan, sin ganar productividad.
- **Los notebooks de Colab**: siguen en Python porque los usa quien corre el
  análisis; Rust reproduce su método y se prueba contra sus propias funciones.
- **Pasos que dependen de librerías científicas de Python** sin equivalente
  maduro en Rust (xarray/netCDF de Copernicus, pyproj para algunas
  transformaciones, modelos de ML entrenados en Python). Se envuelven, no se
  reescriben, hasta que haya equivalente probado.

## Orden (cada paso es su propio PR y el sitio sigue funcionando)

1. **Núcleo de cobertura AIS–radar** (este PR). `crates/olea-cobertura`:
   método del cuaderno de Livingston, CLI y WebAssembly; página
   `/cobertura-ais-radar`. CI de Rust (`fmt`, `clippy`, pruebas, wasm).
2. **Validador de datos públicos**. Pasar `scripts/validate_public_data.py`
   (SHA-256 y manifiesto `scientific_products.json`) a un binario de Rust que
   CI y los agentes corren igual. El script de Python queda hasta que ambos
   den el mismo resultado sobre `main`.
   Hecho en `crates/olea-datos` (binario `olea-validar`): misma salida y mismo
   registro byte a byte, ≈2,4× más rápido; CI compara los dos en cada PR.
3. **Geodesia y cuadrículas compartidas**. Funciones de `services/backend/app/geodesy`
   y de `apps/web/src/lib` que calculan celdas, distancias y proyecciones polares,
   en un crate `olea-geo` usado por la web (wasm) y por los scripts.
4. **Constructores de productos** (`scripts/build_*`, como corrientes Spilhaus y
   mapas de calor polares): uno por PR, con prueba de que el producto nuevo
   tiene el mismo SHA-256 o la misma tolerancia documentada que el anterior.
5. **Motores de mapa pesados en el cliente** (`apps/web/src/lib/*-engine.ts`):
   se mueven a wasm solo los que muestren lentitud medida; el resto sigue en TS.
6. **Backend FastAPI**: se evalúa al final. Si la API sigue siendo pequeña,
   puede quedarse en Python llamando a los crates mediante PyO3; reescribirla en
   Axum solo si hay una razón de rendimiento o despliegue.

## Reglas para cada paso

- Cero datos sintéticos en el sitio. Los datos de prueba viven en
  `crates/*/tests/fixtures` marcados como sintéticos.
- Paridad comprobada contra la implementación anterior antes de retirarla.
- Todo archivo nuevo en `apps/web/public/data/` con SHA-256 en el manifiesto.
- El módulo wasm se compila con `scripts/build_olea_cobertura_wasm.sh`
  (o su equivalente) y se versiona en `apps/web/src/wasm/`, así Pages no
  necesita Rust.
