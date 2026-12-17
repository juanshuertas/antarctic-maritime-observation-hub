# olea-cobertura

Método del cuaderno OLEA «AIS vs radar en Livingston», en Rust.

Lee `olea_salidas/tablas/panel_celda_semana.csv` (y, si existe,
`olea_salidas/parametros_congelados.json`) y devuelve:

- la revisión de cobertura del radar por verano y si alcanza para comparar;
- las métricas AIS–radar por verano (acuerdo, kappa de Cohen, seis categorías);
- la capa GeoJSON por celda con los tres estados: tráfico observado, sin tráfico
  observado con cobertura y sin observación, más el estado de cada semana;
- la tabla de sensibilidad del verano de desarrollo.

El verano reservado solo se compara cuando el método fue congelado por el
cuaderno. Si la cobertura no alcanza, solo sale el estudio de vacíos.

Mide presencia observada de buques. Sin observación no significa sin tráfico.

## Uso

```sh
cargo test -p olea-cobertura
cargo run -p olea-cobertura --bin olea-cobertura -- panel_celda_semana.csv --congelados parametros_congelados.json --salida analisis.json
bash scripts/build_olea_cobertura_wasm.sh   # regenera apps/web/src/wasm/olea-cobertura
```

## Pruebas

`tests/fixtures/panel_paridad_sintetico.csv` es un panel **sintético**
(semilla fija) solo para pruebas. `paridad_esperada.json` se genera ejecutando
las funciones del propio cuaderno con `tests/fixtures/generar_paridad.py`.
No son resultados y no se publican en el sitio.
