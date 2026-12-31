# Núcleo cuántico de OLEA en IBM Quantum

Código: `services/backend/app/ocean/quantum_kernel.py`, `scripts/run_quantum_kernel.py`,
`.github/workflows/ibm-quantum.yml` (manual) y `.github/workflows/quantum-tests.yml` (pruebas sin claves).

## Qué hace

Calcula un núcleo cuántico de fidelidad, k(x, y) = |⟨0|U(y)†U(x)|0⟩|², con un mapa de rasgos ZZ
(un qubit por variable, 2 repeticiones, entrelazado lineal), para cada par de puntos de cada conjunto,
y compara un modelo con ese núcleo contra el mismo modelo con un núcleo clásico RBF sobre los mismos
puntos. Todos los conjuntos van a la QPU en **un solo trabajo** Sampler V2 (un PUB por conjunto), para
gastar los minutos del mes de una vez.

| Conjunto | Puntos | Qubits | Circuitos | Pregunta |
|---|---|---|---|---|
| `telemanom` | 106 alertas del LSTM sobre los 82 canales SMAP/MSL de la NASA (91 verdaderas, 15 falsas) | 4 | 5.565 | ¿Filtra falsas alarmas del detector? |
| `field4d` | 26 estaciones WAP 2024 con densidad medida: latitud, longitud, profundidad, tiempo | 4 | 325 | ¿Predice log10 de densidad de microfitoplancton? |
| `field5d` | Las mismas + temperatura del agua | 5 | 325 | Igual, con una quinta dimensión |
| `seaice_navigation` | 60 puntos ERA5 (21 jun 2026) al sur de 50° S: latitud, longitud, temperatura del aire, viento, presión | 5 | 1.770 | Navegación y seguridad: ¿hay hielo marino (concentración > 0,15) solo con datos de la atmósfera? |
| `krill_fisheries` | 50 lances de alta densidad de KRILLBASE: latitud, longitud, año, día del año | 4 | 1.225 | Pesca: ¿se predice la densidad de krill? |
| `fauna_conservation` | 50 registros OBIS/GBIF de la capa de monitoreo marino: latitud, longitud, año, día del año | 4 | 1.225 | Conservación: ¿pingüinos u otra fauna? |
| `gfw_ais_gaps` (`--gfw`) | Hasta 60 eventos marítimos al sur de 50° S de Global Fishing Watch publicados en Pages: latitud, longitud, inicio, duración, hora UTC | 5 | 1.770 | Seguridad marítima: ¿se distinguen las pausas de señal AIS (barcos que dejan de transmitir) de los demás eventos por dónde, cuándo y cuánto duran? |
| `--csv` | Cualquier exportación del mapa 4D/5D (2 a 8 columnas) | 2–8 | n(n−1)/2 | La que se elija |

Sin datos inventados: todo sale de archivos del repositorio (`research/telemanom_benchmark/channels.jsonl`,
`research/olea_catalog/field_ground_truth/`). Filas con valores vacíos se omiten, nunca se rellenan.

### Seguridad y defensa

El conjunto `gfw_ais_gaps` apunta a conciencia del dominio marítimo: dónde y cuándo aparecen pausas de AIS
cerca de la Antártida y la península. Siguiendo las reglas del repositorio, son métricas descriptivas: un
evento GFW es una estimación de un modelo sobre AIS, una pausa puede ser solo mala recepción, no se publica
ningún indicador de riesgo ni de intención y las pausas van sin nombre ni número de barco. Los datos GFW son
CC BY-NC 4.0 (no comercial): un informe pagado por un gobierno necesita revisar esa licencia o usar otra
fuente. Para Colombia, el mismo código corre sobre cualquier exportación del mapa con `--csv`.

Con los siete conjuntos (seis del repositorio + GFW) la corrida tiene 12.205 circuitos y unos 118 disparos por circuito dentro de 540 s. Sin GFW: 10.435 circuitos y 139 disparos.

## Pasos de una corrida

1. **Ajuste gratis** en simulador exacto: ancho de banda del mapa de rasgos (ángulos en [0, π·b]) y gamma
   del RBF, cada uno con la misma validación cruzada (por canal en `telemanom`, dejando uno fuera en las
   estaciones). Ambos ajustes son optimistas por igual.
2. **Núcleo** en el backend elegido: `statevector` (exacto), `fake` (ruido de `FakeFez` en Aer) o `qpu`.
   Los núcleos muestreados se proyectan a semidefinido positivo (autovalores negativos a cero).
3. **Comparación** cuántico vs clásico vs línea base (quedarse con todas las alertas / predecir la media).

## Presupuesto en la QPU

Plan Open: hasta 10 minutos de QPU por ventana móvil de 28 días. En `qpu` el script:

- lee lo que queda en la instancia (`service.usage()`) y usa como presupuesto lo menor entre eso menos
  45 s de margen y 540 s;
- elige los disparos que llenan ese presupuesto (con los tres conjuntos: 6.215 circuitos × 237 disparos,
  estimado 538 s); con menos de 64 disparos no envía nada;
- no envía el trabajo si la estimación supera el presupuesto, y lo cancela en cola si la estimación de
  IBM (`usage_estimation`) lo supera;
- registra el id del trabajo, los segundos cuánticos usados y lo que queda.

La estimación propia es conservadora (0,35 ms por disparo + 2 ms por circuito + 10 s). Si IBM estima más y
cancela, volver a correr con menos disparos (`shots`).

## Resultados en simulador (31 dic 2026)

| Conjunto | Clásico RBF | Cuántico exacto | Cuántico con ruido FakeFez (237 disparos) |
|---|---|---|---|
| `telemanom` (exactitud balanceada) | 0,791 | 0,818 | 0,840–0,846 |
| `field4d` (RMSE log10 / Spearman) | 0,373 / 0,41 | 0,384 / 0,29 | 0,363–0,367 / 0,33–0,55 |
| `field5d` (RMSE log10 / Spearman) | 0,370 / 0,48 | 0,374 / 0,47 | 0,348–0,351 / 0,54–0,55 |

En `telemanom` ambos filtros quitan 14 de 15 falsas alarmas, pero el clásico también quita 32 de 91 alertas
verdaderas y el cuántico 22–27. Con 26 estaciones espacialmente correlacionadas las cifras son indicativas.
El ruido puede actuar como regularización; solo la corrida en QPU real dice si la ventaja se sostiene.

### Todos los sectores, ruido FakeFez (31 dic 2026)

| Sector | Clásico RBF | Cuántico, FakeFez |
|---|---|---|
| Hielo marino, navegación (exactitud balanceada) | 0,95 | 0,95–0,97 |
| Krill, pesca (RMSE log10 / Spearman) | 0,42 / −0,10 | 0,42 / 0,20 (ninguno supera la media: sin señal útil) |
| Fauna, conservación (exactitud balanceada) | 0,80 | 0,78 |
| Alertas LSTM con 92–139 disparos | 0,79 | 0,64–0,81 (con pocos disparos el ruido pesa) |

## Primera corrida en QPU real (31 dic 2026)

ibm_kingston (Heron), job `dcqqobh8s8ec73d8ukcg`: 12.205 circuitos × 118 disparos en un solo trabajo, **407 s de QPU**
(estimado 538 s); quedaron 193 s en el ciclo. Resultados en `research/quantum_kernel/` (`SUMMARY_qpu.md`,
`results_qpu.json`, `layers_qpu.geojson`, `kernels_qpu.npz`).

| Conjunto | Clásico RBF | Cuántico en QPU | Lectura |
|---|---|---|---|
| Hielo marino, navegación (exactitud balanceada) | 0,950 | **0,967** | Empate práctico (1 punto de 60) |
| Pausas AIS GFW, seguridad (exactitud balanceada) | 0,783 | 0,783 | Empate |
| Fauna, conservación (exactitud balanceada) | 0,800 | 0,780 | Empate práctico |
| Alertas LSTM, defensa del detector (exactitud balanceada) | **0,791** | 0,696 | Gana el clásico |
| Estaciones 4D (RMSE log10) | **0,373** | 0,458 | Gana el clásico |
| Estaciones 5D (RMSE log10) | **0,370** | 0,552 | Gana el clásico |
| Krill, pesca (RMSE log10) | 0,423 | 0,597 | Ninguno supera la media |

Segunda corrida, solo pausas AIS (seguridad marítima): ibm_fez, job `dcqqtjfqvvas73aqfkn0`, 1.770 circuitos × 253
disparos, **123 s**. Cuántico **0,800** vs clásico 0,783 (un acierto más de 60: deja pasar 6 falsas en lugar de 7, con
las mismas 24 verdaderas). Resultados en `research/quantum_kernel/run_52878206279/`. Quedaron 70 s del ciclo.

Conclusión: en el hardware actual, con 118 disparos por circuito, el núcleo cuántico iguala al clásico en hielo marino,
pausas AIS y fauna, y pierde donde el núcleo necesita distinguir valores muy parecidos (alertas, estaciones, krill),
porque el ruido y los pocos disparos borran esas diferencias. El mapa sigue con el camino clásico. Para la próxima
ventana: menos conjuntos y más disparos en hielo marino y pausas AIS, que es donde el cuántico compite.

## En los mapas

`scripts/build_quantum_map_layers.py` junta las dos corridas reales (para cada conjunto, la de más disparos) en
`apps/web/public/data/science/quantum_kernel_layers.geojson` (272 puntos, SHA-256 en `scientific_products.json`).
Cada punto lleva lo observado, la predicción cuántica, la clásica y quién acertó (`acierta`: `solo_cuantico`,
`solo_clasico`, `ambos`, `ninguno`), más sus variables 4D/5D (`x_*`).

- Observatorio polar (MapLibre): capa «Núcleo cuántico IBM · quién acierta (experimento)», color por `acierta` y ficha
  con la pregunta, los tres valores y la QPU (`apps/web/src/lib/quantum-kernel-layer.ts`).
- Plano One Ocean, globo 3D, Antártida 4D y reportes: cuatro capas del catálogo en «Ciencia publicada»
  (declaradas en `scripts/build_living_catalog.py`, que regenera `science/living_catalog.json`): acierta solo el cuántico (estrella verde), solo el clásico (triángulo naranja),
  los dos (círculo azul), ninguno (cruz gris).

## Alcance honesto

Esto no acelera el mapa: con 10 minutos al mes y QPU ruidosas, es un experimento que mide si un núcleo
cuántico ayuda en estos datos. El mapa sigue con su camino clásico (LSTM y modelos actuales).

## Uso

```bash
pip install -r services/backend/requirements-quantum.txt
python scripts/run_quantum_kernel.py                         # exacto
python scripts/run_quantum_kernel.py --backend fake          # ruido de IBM, gratis
python scripts/run_quantum_kernel.py --backend qpu --dry-run # plan, no envía nada
```

Salidas de cada corrida en `research/quantum_kernel/`: `results_<backend>.json` (métricas), `layers_<backend>.geojson`
(un punto por muestra con valor observado y predicciones cuántica y clásica fuera de pliegue, listo para los mapas
polar, One Ocean y 3D/4D/5D), `kernels_<backend>.npz` (las matrices de núcleo para reutilizarlas sin gastar QPU) y
`SUMMARY_<backend>.md`. Con `--retrieve JOB_ID` se reconstruyen los resultados de un trabajo ya terminado sin volver a pagarlo.

En GitHub: Actions › «IBM Quantum kernel» › Run workflow, o la etiqueta `ibm-quantum-run` en un PR (una corrida real con
los valores por defecto, cuyos resultados se suben a la rama del PR). Para la QPU real marcar
`use_real_qpu` y desmarcar `dry_run`. Además del presupuesto propio, el trabajo lleva
`max_execution_time` igual al presupuesto: IBM lo detiene si se pasa. Requiere la API key en el secreto `IBM_QUANTUM_API_KEY` (o `IBM_QUANTUM_TOKEN`); el CRN de la instancia
va opcionalmente en `OPEN_INSTANCE` (o `IBM_QUANTUM_INSTANCE`).
