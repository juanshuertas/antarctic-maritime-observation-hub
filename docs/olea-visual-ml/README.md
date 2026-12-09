# Revisión visual antártica para OLEA

Corte del 9 de diciembre de 2026. El inventario de trabajo abarca referencias desde 2021. El manifiesto de verano admite fechas de observación de diciembre a febrero. El registro logístico conserva eventos fuera de esos meses con su fecha y estado de evidencia.

| Registro | Alcance |
| --- | --- |
| [Inventario COMNAP](olea_cobertura_comnap_2021_2026.csv) | 114 instalaciones, incluidas 83 estaciones. La búsqueda de publicaciones por instalación sigue pendiente. |
| [Transporte](olea_rutas_2021_2026.csv) | 13 referencias, incluidos White Desert, Hi Fly y cruceros. La columna de evidencia distingue operaciones reportadas de itinerarios y horarios. |
| [Candidatos](olea_candidatos_verano_austral.csv) | 15 referencias de fauna, costa, hielo e infraestructura pendientes de revisión por medio y verificación de derechos. |
| [Instagram](olea_instagram_referencias.csv) | Cuatro medios revisados y dos aprobados por evidencia visual de témpanos. La geolocalización disponible es regional. Se registraron además referencias indexadas a publicaciones cuyo original no se pudo abrir. Sus fechas son las reportadas por el índice y quedan pendientes de confirmación. Cero medios aptos para ML al corte. |

## Mapa

En **Observatorio → Catálogo de capas** busca **Avance de revisión visual antártica**. Los puntos cian representan instalaciones COMNAP. Los puntos ámbar representan Rothera, Wilkins y Wolf’s Fang como referencias logísticas. Las fichas indican el estado de evidencia, y las demás rutas y cruceros están documentados en el CSV. La coordenada de Wolf’s Fang se tomó de la [documentación del operador](https://white-desert.com/wp-content/uploads/2020/11/WD-The-Owners-Club-202122.pdf#page=7) con precisión de un minuto de arco. Los dos medios con ubicación regional se mantienen en el recuento de la auditoría.

Regenera la capa y su SHA-256 con `python scripts/build_olea_visual_coverage.py`.

## Fotos, videos y ML

La [skill olea-visual-ml](../../.agents/skills/olea-visual-ml/SKILL.md) aplica la [guía de SciELO](https://www.scielo.br/j/ocr/a/NG4RCWK9VFdsLwQCyqhnXkC/?format=html&lang=en) a cada foto, elemento de carrusel o intervalo de video. Registra por separado la fecha de captura y publicación, el tipo de evidencia visible y la precisión geográfica. Los medios, permisos y manifiestos de entrenamiento se conservan fuera de Git, en el área de datos.

```powershell
python .agents/skills/olea-visual-ml/scripts/export_ml.py C:/AMOH/data/olea/revisiones.csv C:/AMOH/data/olea/ml.csv
```

El exportador exige revisión visual aprobada, fecha de observación dentro del verano, lugar con fuente y precisión, permiso verificable y archivo accesible. El primer entrenamiento sigue pendiente de medios elegibles. La evaluación deberá separar expediciones para evitar compartir tomas del mismo evento con entrenamiento.
