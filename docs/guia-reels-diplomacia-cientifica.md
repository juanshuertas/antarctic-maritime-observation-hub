# Reels de diplomacia científica: guía de una página

El estudio está en `/reels`. Esta hoja dice qué hacen las referencias, medido, y propone ocho reels para OLEA. Nadie puede prometer que algo se vuelva viral. Lo que sí se controla es que se entienda en dos segundos y que la cifra sea verdad.

## Qué hacen las referencias

Conteo automático de cambios de escena (FFmpeg, umbral 0,28) sobre los diez videos que pasó Sebastian. Puede fallar en fundidos.

| Video | Dura | Cortes por minuto | Primer plano | Texto |
|---|---|---|---|---|
| Barco científico polar, 9:16 | 15 s | 36 | Barco y témpano, ya con texto | Frases de 2 a 4 palabras en una caja |
| Detrás de cámaras, 9:16 | 36 s | 60 | Persona con binoculares | Ninguno |
| Taller de arte y noticias, 9:16 | 56 s | 43 | Estudio vacío | Solo el logo |
| Campaña del océano, 9:16 | 55 s | 38 | Negro y luego la Tierra | Una cifra gigante, sola, y frases cortas |
| Evento de aerolínea, 9:16 | 65 s | 27 | Persona a cámara y título | Subtítulo de una o dos líneas |
| Bar de hielo, 9:16 | 61 s | 4 | Persona que saluda | Palabra por palabra, la que suena resaltada |
| Domo polar, 9:16 | 11 s | 11 | Sombra que se abre al sol | Ninguno |
| Ciudad pintada, 9:16 | 21 s | 0 | Todo se dibuja solo | Ninguno |
| El océano habla, 16:9 | 123 s | 4 | Negro con un crédito | Frase corta en cursiva |
| Estándar azul, 16:9 | 154 s | 18 | Tractores desde el aire | Frase abajo |

**Lo que se repite.** Los editados van de 27 a 60 cortes por minuto. Los que casi no cortan tienen algo que no deja de moverse: una persona que camina o un dibujo que se arma. El sujeto aparece en el primer segundo. Se lee de a dos a cuatro palabras. La cifra va sola.

**Lo que tomó el estudio.** Gancho completo desde el cuadro cero, un corte cada 1,7 segundos (unos 35 por minuto), una cifra por reel, frases de hasta cuatro palabras y la fuente con fecha al final. Los subtítulos, las escenas y la música son propios.

## Ocho ideas

| | Gancho | Dato | Fuente |
|---|---|---|---|
| 1 | Mira este hielo un momento. | Unas 4.300 toneladas por segundo, promedio de 2002 a 2025 | [NASA, GRACE](https://science.nasa.gov/svs/antarctic-ice-mass-loss-2002-2025/) |
| 2 | A la Antártida se le perdió un pedazo de mar. | 6,3 millones de km² el 27 de diciembre de 2026: faltan 1,4 Colombias frente a 1981-2010 | [NSIDC](https://doi.org/10.7265/a98x-0f50) |
| 3 | Este bicho cabe en tu mano y alimenta ballenas. | 624.918 toneladas de kril en la temporada 2025, con límite de 620.000 | [CCRVMA](https://fishdocs.ccamlr.org/FishRep_48_KRI_2025.pdf) |
| 4 | Eran cien. Quedan 43. | Lobos finos antárticos adultos: 2.187.000 en 1999 y 944.000 en 2025 | [UICN](https://iucn.org/press-release/202604/emperor-penguin-and-antarctic-fur-seal-now-endangered-due-climate-change-iucn) |
| 5 | El lugar más solo del mundo tiene fila. | 85.195 personas en tierra en 2025-26, cifra preliminar | [IAATO](https://iaato.org/system/files?file=2026-05/ATCM48_ip200_rev1_e.pdf) |
| 6 | Buenas noches. Nos vemos en septiembre. | 182 días sin sol en el Polo Sur | Cálculo solar de OLEA |
| 7 | Un continente solo para la paz. | 58 países son parte del Tratado y 29 deciden por consenso | [Secretaría del Tratado](https://www.ats.aq/devAS/Parties?lang=e) |
| 8 | Colombia tiene Caribe, Pacífico y hielo. | 12 expediciones desde el verano de 2014 | [Comisión Colombiana del Océano](https://pac.cco.gov.co/expediciones/) |

Las ocho ya están armadas en el estudio, junto con «Corrientes» y «Bases».

## Antes de publicar

1. Una idea por reel. Si hay dos cifras, son dos reels.
2. La fuente se queda. En el texto de la publicación va el enlace.
3. No señalar a un país. Se habla de acuerdos, no de culpables.
4. Mirarlo sin sonido y en un teléfono. Si no se entiende, sobra texto.
5. Comparar siempre lo mismo: cuánta gente sigue ahí a los tres segundos y cuánta lo guarda.

## Herramientas

[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) arma videos con HTML y los captura cuadro por cuadro con Chrome y FFmpeg en un servidor. De ahí viene la idea de dibujar cualquier instante por separado; el estudio lo hace en el navegador y sin su código. [Whisper](https://github.com/openai/whisper) (MIT) pone subtítulos a la voz, solo si se pide. [FFmpeg](https://github.com/FFmpeg/FFmpeg) sirvió para medir las referencias. Godot no compensa aquí: [su módulo web ronda los 40 MB sin comprimir](https://godotengine.org/article/progress-report-web-export-in-4-3/) y la física propia pesa unos kB.
