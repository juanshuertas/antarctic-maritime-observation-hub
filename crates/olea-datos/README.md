# olea-datos

Validador de los datos científicos que publica GitHub Pages, en Rust. Es el
paso 2 de `docs/OLEA_MIGRACION_RUST.md` y hace lo mismo que
`scripts/validate_public_data.py`:

1. **Mapas de calor**: `heatmaps/index.json` y cada `*_heatmap.json` coinciden en
   tamaño, SHA-256, número de registros y procedencia (`reference`, `source`), y
   cada punto está en coordenadas geográficas válidas.
2. **Registro**: cada archivo versionado en `apps/web/public/data` (salvo
   `web/`, `catalog/`, `live/` y el propio registro) está en
   `science/scientific_products.json` con su tamaño y SHA-256 exactos, y el
   registro no tiene entradas sobrantes.

Misma salida línea por línea, mismo mensaje de error y mismo código de salida
que el script de Python. Con `--register` escribe el mismo
`scientific_products.json` byte a byte.

## Uso

```sh
cargo run --release -p olea-datos --bin olea-validar               # valida
cargo run --release -p olea-datos --bin olea-validar -- --register  # registra y valida
cargo run --release -p olea-datos --bin olea-validar -- --raiz OTRO_CHECKOUT
cargo test -p olea-datos
```

`--register` es solo para después de regenerar un producto con su propio
script, nunca para tapar una diferencia.

## Pruebas de paridad

`tests/paridad_script.rs` arma repositorios temporales con datos **sintéticos**
(solo para la prueba, nunca se publican), copia `scripts/validate_public_data.py`
y corre los dos validadores en nueve casos: datos válidos, registro byte a byte,
SHA-256 de un mapa distinto, mapa sin entrada en el índice, punto fuera de rango,
conteo distinto, sin procedencia, producto sin registrar o sobrante, y producto
modificado. Exige la misma salida, el mismo error y el mismo código de salida.
CI además compara los dos sobre los datos reales de cada PR.

## Velocidad

Lee y calcula los SHA-256 en todos los núcleos (cada hilo toma el siguiente
archivo libre) mientras revisa los mapas de calor. Medición sobre `main`
@ 43991fd (264 archivos, 69,8 MB), 4 núcleos, promedio de 20 corridas con
caché caliente:

| | Python | Rust | |
| --- | ---: | ---: | ---: |
| validar | 436–459 ms | 179–191 ms | ≈2,4× |
| `--register` + validar | 733 ms | 327 ms | ≈2,2× |

El SHA-256 usa `ring` (ensamblador optimizado); con `sha2` en software Rust
quedaba más lento que el OpenSSL de Python en una máquina sin SHA-NI.
