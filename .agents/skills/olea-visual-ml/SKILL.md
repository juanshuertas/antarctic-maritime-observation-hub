---
name: olea-visual-ml
description: Revisa fotos, carruseles y videos del verano austral para OLEA, verifica lugares de Instagram frente al catálogo antártico y prepara observaciones etiquetadas para ML.
---

# Observaciones visuales antárticas

Adapta la [guía de SciELO](https://www.scielo.br/j/ocr/a/NG4RCWK9VFdsLwQCyqhnXkC/?format=html&lang=en) en tres pasos: localizar publicaciones públicas, revisar cada imagen o tramo de video y georreferenciar las observaciones que cumplan el filtro.

1. Empieza con los nombres y alias del Excel de bases. Busca ubicaciones y publicaciones originales. Registra el enlace directo de ubicación y su Place ID cuando sea visible. Conserva las búsquedas y referencias secundarias como pistas. Si el contenido requiere sesión o no carga, marca el acceso pendiente y conserva el enlace.
2. Abre cada medio del carrusel por separado. Registra su índice o intervalo de video y describe la evidencia visible. Etiqueta solo al nivel sustentado: taxón, playa o costa, hielo marino o témpano, base o punto de una ruta. Un barco visible solo acredita su presencia en la escena. Una ruta requiere varios puntos ordenados o una traza documentada. Registra los descartes y los casos dudosos con motivo.
3. Consulta texto y comentarios para fechar la captura. Conserva también la fecha de publicación. Usa esta última como estimación identificada cuando haya indicios de publicación contemporánea. Para georreferenciar, prioriza coordenadas verificables de captura o un lugar corroborado. Contrasta el pin de una base con el catálogo de estaciones (el Excel usa 5 km para comparar pines); la distancia por sí sola no identifica el lugar de captura. Conserva fuente, precisión y coordenadas del catálogo, del pin y de la observación en campos separados. Si solo se conoce una isla o región, conserva su precisión nominal. Filtra diciembre a febrero por fecha de observación, incluida la fecha estimada cuando proceda, y agrupa en temporadas que cruzan el cambio de año.

Usa una fila por medio revisado. Conserva el CSV de auditoría y genera el manifiesto ML por separado con `python scripts/export_ml.py revisiones.csv ml.csv`. Las columnas requeridas por el exportador son `url,medio_id,revision_visual,evidencia_visual,etiquetas,fecha_observacion,origen_fecha,lugar,precision_espacial,fuente_lugar,permiso_ml,fuente_permiso,archivo_local`. Usa `aprobada` para revisión visual y `verificado` para permiso de uso. Conserva un identificador de expedición o evento para agrupar imágenes relacionadas al construir particiones y evitar que una misma expedición alimente tanto entrenamiento como evaluación. El manifiesto registra ejemplos aptos. El entrenamiento depende del modelo y de su entrada efectiva.
