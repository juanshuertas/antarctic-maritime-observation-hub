# Revisión visual antártica para OLEA

Corte del 9 de diciembre de 2026. El inventario de trabajo abarca referencias desde 2021. El manifiesto de verano admite fechas de observación de diciembre a febrero. El registro logístico conserva eventos fuera de esos meses con su fecha y estado de evidencia.

| Registro | Alcance |
| --- | --- |
| [Inventario COMNAP](olea_cobertura_comnap_2021_2026.csv) | 114 instalaciones, incluidas 83 estaciones. La búsqueda de publicaciones por instalación sigue pendiente. |
| [Transporte](olea_rutas_2021_2026.csv) | 13 referencias, incluidos White Desert, Hi Fly y cruceros. La columna de evidencia distingue operaciones reportadas de itinerarios y horarios. |
| [Candidatos](olea_candidatos_verano_austral.csv) | 15 referencias de fauna, costa, hielo e infraestructura pendientes de revisión por medio y verificación de derechos. |
| [Instagram](olea_instagram_referencias.csv) | Cuatro medios revisados y dos aprobados por evidencia visual de témpanos. La geolocalización disponible es regional. Se registraron además referencias indexadas a publicaciones cuyo original no se pudo abrir. Sus fechas son las reportadas por el índice y quedan pendientes de confirmación. Cero medios aptos para ML al corte. |

## Mapa

En **Observatorio → Catálogo de capas** busca **Avance de revisión visual antártica**.

- **Verde (pendiente):** dos originales de Facebook vistos y etiquetados en Vernadsky; no se confirmó la fecha de toma ni la licencia, y el punto no localiza al animal ni al fotógrafo.
- **Azul:** Instagram reconoció las etiquetas de Marambio y Neumayer III, sin confirmar contenido de sus galerías. Georg von Neumayer es una estación histórica distinta.
- **Violeta:** enlaces de lugar candidatos, sin publicaciones comprobadas. La suma de candidatos (incluidas las estaciones con verificación posterior) es 31 de 83; las otras 52 no dieron un ID de lugar en esta pasada. Eso no prueba ausencia de publicaciones.
- **Cian:** catálogo COMNAP, incluidos 31 sitios de apoyo. **Ámbar:** referencias logísticas de Rothera, Wilkins y Wolf’s Fang. Los puntos indican instalaciones, no el lugar exacto de las tomas. El material de Bigourdan no se asigna a Rothera.
- **Rosa:** [piloto LL-CAM2 frente a NASA CERES](piloto-camara-satelite/README.md), fuera de las 83 estaciones. 55 fotogramas, sin imágenes de redes; la cámara no supera al calendario. No desplegado.

Las capturas originales de redes no se publican en esta capa. Los estados del mapa están en [el registro de revisión](olea_estado_visual_mapa.json).

Regenera la capa y su SHA-256 con `python scripts/build_olea_visual_coverage.py`.

## Fotos, videos y ML

La [skill olea-visual-ml](../../.agents/skills/olea-visual-ml/SKILL.md) aplica la [guía de SciELO](https://www.scielo.br/j/ocr/a/NG4RCWK9VFdsLwQCyqhnXkC/?format=html&lang=en) a cada foto, elemento de carrusel o intervalo de video. Registra por separado la fecha de captura y publicación, el tipo de evidencia visible y la precisión geográfica. Los medios, permisos y manifiestos de entrenamiento se conservan fuera de Git, en el área de datos.

```powershell
python .agents/skills/olea-visual-ml/scripts/export_ml.py C:/AMOH/data/olea/revisiones.csv C:/AMOH/data/olea/ml.csv
```

El exportador exige revisión visual aprobada, fecha de observación dentro del verano, lugar con fuente y precisión, permiso verificable y archivo accesible. Los medios sociales siguen pendientes de elegibilidad; el piloto de cámara científica se entrenó y se evaluó por separado. La evaluación deberá separar expediciones para evitar compartir tomas del mismo evento con entrenamiento.
