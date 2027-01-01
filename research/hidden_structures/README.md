# Lo que el ojo no ve (31 dic 2026)

Capas del grupo «Lo que el ojo no ve» en los cuatro mapas (incluido el 4D). Todo sale de
`scripts/build_hidden_layers.py`; cada archivo lleva SHA-256 en `scientific_products.json`.

## Qué ve cada sensor y qué no

- **Lidar (láser):** atraviesa los huecos entre las hojas de la selva, pero **no atraviesa hielo grueso**. Sobre la Antártida
  el láser del satélite (ICESat, ICESat-2) mide la altura de la superficie: cuando un lago escondido 1–4 km abajo se llena o
  se vacía, la superficie sube o baja unos metros, y así se descubren los lagos «activos».
- **Radar de penetración de hielo:** es el que ve el lecho rocoso. BedMachine combina ese radar con conservación de masa.
- **Muones de rayos cósmicos:** atraviesan la piedra; un vacío deja pasar más. Así se vio el gran vacío de la Gran Pirámide.
- **Sonar y magnetómetro:** ven bajo el agua y bajo la arena del fondo (Thonis-Heracleion, el Endurance).

## Capas

| Archivo | Qué es | Fuente |
|---|---|---|
| `subglacial_active_lakes.geojson` | 131 contornos de lagos activos | Siegfried y Fricker 2018, Ann. Glaciol., doi:10.1017/aog.2017.36; KML del repositorio Siegfried2021-GRL (BSD-3), SHA-256 `f7105e7d…` |
| `under_ice_bed.geojson` | Altura del lecho bajo el hielo apoyado, cada 40 km | BedMachine Antarctica v4.1 (rejilla de 5 km ya publicada en el repo) |
| `subglacial_lake_candidates_ml.geojson` | 4.140 celdas de 5 km: **candidatos sin confirmar** | Modelo OLEA (abajo) |
| `hidden_heritage_remote_sensing.geojson` | 10 sitios hallados con lidar, muones, radar o sonar | Un artículo revisado por pares por sitio, con DOI |
| `pyramid_like_peaks.geojson` | 103 cimas con forma parecida a una pirámide: 51 se ven en la superficie (con o sin hielo encima) y 52 están enterradas bajo el hielo. Son montañas y volcanes naturales | Búsqueda de formas OLEA sobre BedMachine (5 km) |
| `antarctic_wrecks_hsm.geojson` | Endurance (HSM 93) y San Telmo (HSM 95) | Tratado Antártico vía Quantarctica |

## Modelo de lagos candidatos

Regresión logística con términos cuadráticos (numpy, sin dependencias nuevas), pesos balanceados, siete rasgos por celda de
BedMachine: grosor del hielo, altura del lecho, pendiente de la superficie, pendiente hidráulica (Shreve), profundidad del hoyo
hidráulico (relleno por prioridad), rugosidad del lecho y curvatura de la superficie. Etiquetas: celdas dentro de los 131 lagos
(1.015 de 465.286). Validación cruzada por bloques de 250 km, 5 pliegues, semilla 31. Resultados fuera de pliegue:

| Modelo | AUC ROC | Precisión media (base 0,0022) | Lagos en el 1 % superior | Lagos en el 5 % superior | Vostok en el 5 % superior |
|---|---|---|---|---|---|
| Completo | 0,878 | 0,0215 | 17 % | 47 % | 5 % |
| Solo hoyo hidráulico | 0,657 | 0,0098 | 12 % | 34 % | 81 % |
| Solo pendiente | 0,582 | 0,0028 | 2 % | 8 % | 82 % |

Lectura honesta: el modelo aprende **dónde se parecen el hielo y el lecho a donde ya se vieron lagos activos**, casi todos en
corrientes de hielo de la Antártida occidental; por eso los candidatos se agrupan ahí. No conoce la velocidad del hielo (el
mejor predictor publicado) y casi no marca lagos estables como Vostok, que la física del hoyo hidráulico sí ve. Un candidato
se confirma con altimetría repetida (ICESat-2) o con un vuelo de radar. Métricas en `metrics.json`.

## Lo que falta y por qué

- **Inventario mundial de lagos por radar (Livingstone et al. 2022, 675 lagos antárticos)** y la lista de Wright y Siegert
  2012 de Quantarctica: sus servidores (figshare, publicdata.npolar.no) no estaban permitidos desde el entorno de trabajo. Con
  ellos el modelo tendría etiquetas de lagos estables.
- **Pecios fuera de la Antártida (NOAA AWOIS/ENC):** son aguas de EE. UU.; quedan para una capa mundial aparte.
- **Patrones de vida humana previa en todo el planeta:** pide un inventario mundial de sitios conocidos y predictores
  globales (relieve, agua, suelos, imágenes). Un modelo así marca *dónde se parece el terreno a donde ya hubo gente*, no
  descubrimientos, y está sesgado hacia las regiones más excavadas. Se propone como paso aparte.
- Las posiciones de patrimonio son de sitio (Wikipedia, redondeadas a 0,01°), nunca de estructuras, para no ayudar al saqueo.
- La literatura científica no registra estructuras hechas por personas bajo el hielo antártico; estas capas no las sugieren.
