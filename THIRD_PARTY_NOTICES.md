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

## Ojo Polar: datos y métodos añadidos el 27 dic 2026

- **2Retr0/GodotOceanWaves** (MIT, Copyright (c) 2024 Ethan Truong): arquitectura del oleaje por cascadas FFT. `apps/web/src/lib/fluids/ocean-fft.ts` está reescrito para WebGL2 a partir de las ecuaciones; no copia sus archivos.
- **BarentsWatch / Kystverket**: "Data delivered by BarentsWatch". "Contains data under the Norwegian Licence for Open Government Data (NLOD) 2.0 distributed by the Norwegian Coastal Administration".
- **Open Waters AIS** (receptores voluntarios) y **adsb.lol**: ODbL 1.0. Open Waters es gratuito solo para uso no comercial.
- **TeleGeography, Submarine Cable Map**: trazado de cables. Confirmar condiciones antes de un uso comercial.
- **OpenStreetMap**: plataformas costa afuera, ODbL 1.0.
- **InterRidge Vents Database v3.4**: CC BY-NC-SA 4.0 (uso no comercial).
- **PetroChron Antarctica**, **Polar Rock Repository**, **SCAR GeoMAP**, **IODP** y **PB2002**, vía Quantarctica 4: ver la cita dentro de cada archivo de `data/verified_layers/`.
- **Fotos por objeto** (`object_photos.json`): solo enlaces; autor y licencia en cada entrada.

## Entrega del 28 dic 2026

- **Jost** (OFL 1.1, Owen Earl / indestructible type*): letra de los reportes en `apps/web/public/fonts/Jost-Variable.woff2`.
- **IBCSO v2** (Dorschel et al. 2022, doi 10.1594/PANGAEA.937574, CC BY 4.0): base de los relieves trazados y de la malla del release `datos-relieve-1`.
- **Core 11** (`apps/web/public/models/core11.glb`): modelo propio de Juan Sebastian Huertas Olea.
- **Íconos de los ODS**: Naciones Unidas, sin modificar. La ONU no ha aprobado este contenido.
- **DJs For Climate Action**, **Mapped Earth**, **The Canvas 3.0** y **World ID**: solo referencia. No se copió diseño, marca ni contenido; no son socios de OLEA.

- **OWLv2** (google/owlv2-base-patch16-ensemble, Apache-2.0): reconoce fauna, témpanos y barcos en las cámaras de usap.gov.
- **D-FINE nano** (onnx-community/dfine_n_coco-ONNX, Apache-2.0) con **Transformers.js** (Apache-2.0): etiquetas en el propio teléfono.
- **iNaturalist**, **Mastodon** y **Bluesky**: solo conteos por zona, con 24 horas de retraso. Las fotos conservan su licencia y crédito.
- **Fotos del fondo del mar de Weddell**: Purser et al. (2021), PANGAEA 936140, 936204 y 936167, CC BY 4.0. Se redujeron, se emparejó la luz y se estimó el relieve con Depth Anything V2.
- **COMNAP Antarctic Facilities** (lista maestra, 2024) y **Wikidata** (CC0): posiciones y estado de las bases.
- **Cifras de sectores** (`sector_trends.json`): IAATO, CCRVMA, UICN, NASA y Ministerio de Relaciones Exteriores de Japón. Cada una lleva su enlace.
- **Letra**: Jost (OFL). Futura no se distribuye con OLEA.
- La paleta parte del manual de Marca País Colombia. No se usan su logotipo ni sus ilustraciones.
- **Expediciones del mundo**: Wikipedia, «List of Antarctic expeditions» (CC BY-SA 4.0), Wikidata (CC0), miembros de COMNAP y Comisión Colombiana del Océano.
- **jsQR** (Apache-2.0): lectura del código de las láminas vivas.
- **Sitios visitados por turistas**: IAATO, vía Quantarctica 4 (NPI/SCAR). **Escalas anunciadas de cruceros**: hechos tomados de páginas públicas de Peace Boat y National Geographic-Lindblad, 16 de septiembre de 2026.
- **Tienda y mockups**: diseños propios trazados con Blender (brand/merch.py). El nácar sobre laca es una técnica tradicional japonesa; no se copia la obra de ningún artista. Apple Watch es marca de Apple Inc.; OLEA no tiene relación con ella.

## Añadidos el 28 de diciembre de 2026

- **Poly Haven** (CC0): luces y superficies escaneadas de las fotos de producto (`brand/assets.py`). https://polyhaven.com
- **NASA GIBS / VIIRS NOAA-20** (dominio público): fotos de satélite de las revistas.
- **NOAA CoastWatch**, altimetría combinada, y **NOAA OISST v2.1** (uso libre): el océano como fluido (`scripts/build_polar_fluid.py`).
- **Argo**, doi 10.17882/42182 (CC BY 4.0): obra «Columna de agua» (`scripts/build_argo_columns.py`).
- **NSIDC Sea Ice Index v4**, doi 10.7265/a98x-0f50: obra «Cada día de hielo» (`scripts/build_sea_ice_daily.py`).
- **SECOP II**, Colombia Compra Eficiente (CC BY-SA 4.0): licitaciones (`scripts/collect_tenders.py`).
- **OWLv2** (Google, Apache-2.0), versión ONNX de Xenova: «Reconocer lo que veo» en OLEA TV.
- **opus-mt** (Universidad de Helsinki, CC BY 4.0), versión ONNX de Xenova: traducción de reportes cuando el navegador no trae traductor.
- **Unsplash** (licencia Unsplash): fotos grabadas del pasaporte (`brand/billete.py`), de Derek Oyen, Jean Pierre Cabáni, Tam Minton, Francesco Ungaro, DD Wido, chinstrapphotography, Iswanto Arif y Conservation Commons. https://unsplash.com/license
- **Depth Anything V2 small** (Apache-2.0): profundidad del escáner 3D, en el navegador. https://huggingface.co/onnx-community/depth-anything-v2-small

## Estudio de reels

- **mp4-muxer 5.2.2** (MIT, Copyright (c) 2023 Vanilagy): copiado en `apps/web/src/vendor/mp4-muxer/` con su licencia. Arma el MP4. https://github.com/Vanilagy/mp4-muxer
- **Whisper tiny** (OpenAI, MIT), versión ONNX de onnx-community: subtítulos desde la voz, en el navegador y solo si se piden. https://github.com/openai/whisper
- **HyperFrames** (HeyGen, Apache-2.0): referencia para dibujar cuadro a cuadro. No se copió código. https://github.com/heygen-com/hyperframes

## Fotos de las revistas por tema

Licencia de Unsplash (https://unsplash.com/license), descargadas el 28 de diciembre de 2026 a `apps/web/public/revista/fotos/`, recortadas a vertical y pasadas a WebP. Ningún autor avala a OLEA.

- **Derek Oyen**: [hielo-1](https://unsplash.com/photos/iceberg-with-natural-arch-4ReskwNsh68), [ballenas-2](https://unsplash.com/photos/view-of-whales-tail-at-the-body-of-water-Pp-zoKs3pXQ), [pinguinos-1](https://unsplash.com/photos/penguins-on-snow-covered-fields-during-daytime-3Xd5j9-drDA).
- **Kristaps Ungurs**: [hielo-2](https://unsplash.com/photos/abstract-pattern-of-ice-with-dark-water-pockets-f0BKOe5J_Cg).
- **Conservation Commons**: [hielo-3](https://unsplash.com/photos/top-view-of-ice-land-M7EnqaUt6Yg).
- **Ivan Bandura**: [corrientes-1](https://unsplash.com/photos/blue-sea-water-2FEE6BR343k).
- **Jakob Owens**: [corrientes-2](https://unsplash.com/photos/turbulent-blue-ocean-wave-with-foam-8tyCOqTqdqg).
- **Ivana Cajina**: [corrientes-3](https://unsplash.com/photos/aerial-view-photography-of-sea-LlDQPnErFxo).
- **Gerald Schömbs**: [ballenas-1](https://unsplash.com/photos/a-humpback-whale-swims-in-the-deep-blue-ocean-mM_e5LFdTp0).
- **Bryan Goff**: [ballenas-3](https://unsplash.com/photos/closeup-photo-of-killer-whale-on-body-of-water-wT-dwxXCsE8).
- **Tam Minton**: [pinguinos-2](https://unsplash.com/photos/adelie-penguins-on-snowy-antarctic-beach-0eYHcCrcFNM).
- **Dawid Tkocz**: [pinguinos-3](https://unsplash.com/photos/a-penguin-preening-on-an-ice-floe-u6vD26lMvSk).
- **Gabriel Dizzi**: [kril-1](https://unsplash.com/photos/humpback-whale-in-deep-blue-water-WPXxp36tkHQ).
- **Jiayin Liu**: [kril-2](https://unsplash.com/photos/a-leopard-seal-rests-on-an-iceberg-in-cold-water-K8g38rXar4M).
- **Dylan Shaw**: [kril-3](https://unsplash.com/photos/group-of-penguins-standing-on-white-snow-covered-ground-near-body-of-water-during-daytime-12R_znWtJHQ).
- **Bob Brewer**: [barcos-1](https://unsplash.com/photos/a-group-of-penguins-and-a-boat-in-a-body-of-water-qVwJjZwMo2I).
- **Tetiana GRY**: [barcos-2](https://unsplash.com/photos/a-boat-in-the-water-by-an-iceberg-PdFEi2-RQqk).
- **Rod Long**: [barcos-3](https://unsplash.com/photos/white-and-black-ship-on-sea-under-blue-sky-during-daytime-lh3OwVU5AuM).
- **Torsten Dederichs**: [bases-1](https://unsplash.com/photos/a-red-house-sitting-on-top-of-a-rock-next-to-a-body-of-water-9ON2oVIXDb0), [tratado-2](https://unsplash.com/photos/the-sun-shines-brightly-over-a-snowy-landscape-MKM3wc3Efeo), [semana-1](https://unsplash.com/photos/a-large-body-of-water-surrounded-by-snow-covered-mountains-MC4vKEsIKVY).
- **NOAA**: [bases-2](https://unsplash.com/photos/atmospheric-research-observatory-NdIbTqTz3Dw), [bases-3](https://unsplash.com/photos/white-airplane-on-runway-during-daytime-w__WXyjFzMs), [noche-1](https://unsplash.com/photos/white-multi-storey-building-under-starry-night-and-northern-lights-WWVD4wXRX38), [noche-3](https://unsplash.com/photos/aerial-photo-of-building-on-snow-field-3REXd_cRwns).
- **Jerome Maas**: [noche-2](https://unsplash.com/photos/starry-night-with-aurora-australis-over-the-geographic-south-pole-QKfeWS2Q27w).
- **Sachin Amjhad**: [fondo-1](https://unsplash.com/photos/underwater-view-of-a-rocky-seabed-with-sunlight-filtering-through-NKqzAVKphP4).
- **henrique setim**: [fondo-2](https://unsplash.com/photos/mountain-with-snow-near-body-of-water-XuD9vHw6yeY).
- **Flavia Carpio**: [colombia-1](https://unsplash.com/photos/yellow-blue-and-red-flag-P3PFi8THbUs).
- **Ricardo Gomez Angel**: [colombia-2](https://unsplash.com/photos/colonial-street-and-church-in-cartagena-GcHar4P8V_Q).
- **DD Wido**: [colombia-3](https://unsplash.com/photos/snow-covered-mountains-rise-above-icy-waters-8Llgp2Vni1o).
- **rishi**: [tratado-1](https://unsplash.com/photos/many-international-flags-flying-on-poles-M-6OUXyiBNo).
- **Hal Cooks**: [tratado-3](https://unsplash.com/photos/a-snowy-mountain-with-a-body-of-water-below-at_77QJ91Is).
- **Dominik Van Opdenbosch**: [clima-1](https://unsplash.com/photos/snow-blocks-breaks-during-daytime-PtthxYbhYao).
- **Patrick Adlam**: [clima-2](https://unsplash.com/photos/an-iceberg-floating-in-the-ocean-with-a-bird-perched-on-top-of-it-VsAoybV4bJg).
- **James Eades**: [clima-3](https://unsplash.com/photos/snow-covered-mountain-near-body-of-water-OaE3fEUzGIc).
- **Jay Ruzesky**: [semana-2](https://unsplash.com/photos/white-iceberg-near-white-mountains-nvBfwtaUBnI).

El tema del fondo marino usa además el relieve propio (IBCSO v2 y BedMachine) y las fotos de Purser et al. (2021), PANGAEA, CC BY 4.0.

- **Chatterbox Multilingual** (MIT, Resemble AI): voz sintética de Sebastian Huertas en `public/studio/voz`, hecha con su permiso y con marca de agua Perth. https://github.com/resemble-ai/chatterbox

- **adsb.fi**: posiciones de aviones en vivo, por la función `services/edge/aviones-en-vivo`. Uso personal no comercial, con cita y enlace. https://github.com/adsbfi/opendata
- **NASA Blue Marble** (GIBS): suelo de la vista de cabina. Dominio público. https://visibleearth.nasa.gov/collection/1484/blue-marble
- **God's Eye View** (MIT): de su lista de funciones salieron las ideas de cabina, cercanos, recuadros, miradas y enlaces. El código de esas funciones es propio. https://github.com/bilawalsidhu/gods-eye-view
