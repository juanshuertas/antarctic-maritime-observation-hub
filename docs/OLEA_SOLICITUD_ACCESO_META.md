# OLEA · Solicitud de acceso de investigación a Meta Content Library

**Estado** · Pendiente de revisión y envío por el equipo investigador.

## Solicitud

Solicitamos acceso a Meta Content Library API y a un entorno seguro autorizado para estudiar publicaciones públicas de Instagram vinculadas a estaciones y programas antárticos. Queremos medir qué proporción del material visual disponible puede servir para investigar la clasificación de escenas polares, por ejemplo hielo, mar abierto, embarcaciones e infraestructura.

Solicitamos confirmar si el proyecto puede consultar publicaciones, incluidas las imágenes de carruseles, y usar esas imágenes dentro del entorno seguro para etiquetar, entrenar y evaluar modelos de visión. El entrenamiento queda sujeto a la autorización expresa de ese uso. Antes de iniciar, el equipo investigador consignará en la solicitud formal la institución responsable, las personas autorizadas, el periodo de análisis y cualquier aprobación institucional aplicable.

## Datos y método

### Protocolo de filtrado y georreferenciación

Adaptamos el procedimiento de búsqueda, clasificación manual y georreferenciación de [Nascimento y Noernberg (2026)](https://doi.org/10.1590/2675-2824074.24097) a observaciones visuales antárticas. La unidad de búsqueda es la publicación. La unidad de revisión visual es cada imagen accesible, y la unidad de análisis geográfico es la observación única tras deduplicar.

1. **Búsqueda.** Fijar antes del piloto el periodo, el área de estudio y el inventario verificado de cuentas institucionales. Registrar la fecha de ejecución, las consultas autorizadas (cuentas y, si están disponibles, nombres de lugares, términos y etiquetas), sus filtros y las páginas recuperadas. Contabilizar por separado publicaciones recuperadas, publicaciones con imágenes e imágenes accesibles, incluidas las de carruseles.
2. **Filtro visual binario.** Incluir la imagen si muestra una observación directa de al menos una categoría objetivo (hielo, mar abierto, embarcaciones o infraestructura) y cumple los criterios temporales y espaciales de abajo. Excluir ilustraciones, montajes, material promocional o divulgativo sin observación directa, archivos retrospectivos señalados en el texto o por etiquetas como `#tbt`, y escenas cuya categoría siga siendo indeterminada tras revisión. Registrar el motivo de exclusión. Una imagen inaccesible se registra como faltante.
3. **Fecha de observación.** Buscar primero una fecha de captura explícita en el pie de foto o en los comentarios disponibles y autorizados. Guardar por separado la fecha de publicación, la fecha de observación y su procedencia. Si falta la fecha de captura, usar la de publicación como aproximación solo cuando el contexto indique contemporaneidad. Marcarla como estimada y repetir el análisis temporal con fechas explícitas exclusivamente. Excluir del conjunto principal los casos con fecha contradictoria o indeterminada y las observaciones fuera del periodo aprobado.
4. **Lugar de observación.** Revisar primero la etiqueta geográfica, cuando esté disponible, y contrastarla con el pie de foto y los comentarios autorizados. Aceptarla solo si se refiere al lugar de captura. Si el texto identifica inequívocamente una estación, un sitio o un sector marino del área aprobada, cotejarlo dentro del entorno seguro con cartografía oficial versionada. Registrar el topónimo, la fuente, la geometría WGS84 y el nivel de precisión (punto informado, sitio aproximado o área). Un topónimo amplio se representa con su área cuando existe una delimitación verificable. Excluir referencias genéricas a la Antártida, lugares fuera del área y conflictos espaciales sin resolver.
5. **Revisión independiente y deduplicación.** Dos revisores evalúan por separado la evidencia visual, la fecha y el lugar. Consolidar republicaciones, imágenes repetidas en carruseles y registros del mismo evento cuando la evidencia lo confirme. Conservar registros distintos cuando corresponden a observaciones separadas, aunque coincidan en sitio y día. Registrar el acuerdo previo a la conciliación y adjudicar discrepancias con el equipo.
6. **Evaluación.** Mantener juntas las imágenes de la misma observación al separar entrenamiento y evaluación. Si el uso está autorizado, separar por estación o periodo según la cobertura y reportar el desempeño por clase. Contabilizar pérdidas por etapa, exclusiones por motivo, duplicados y proporciones de fechas estimadas y georreferencias aproximadas sobre las observaciones incluidas. Interpretar los conteos como cobertura del corpus de Instagram, con sesgos por cuenta, lugar, temporada y disponibilidad. Excluir la identificación y el seguimiento de personas.

## Resultados que se solicitan exportar

Solo conteos, tablas y figuras agregadas que pasen la revisión de salida aplicable al entorno. Agrupar o suprimir celdas pequeñas según sus reglas. Las imágenes, perfiles, nombres de usuario, enlaces e identificadores de posts, etiquetas por imagen y artefactos del modelo quedan dentro del entorno. GitHub se usa para revisar esta propuesta documental.

## Siguiente paso

Revisar el alcance con la institución responsable y presentar la solicitud por el canal indicado por Meta. Iniciar la consulta y el análisis cuando el proyecto cuente con acceso y el uso propuesto esté autorizado.

- [Meta Content Library y API](https://developers.facebook.com/documentation/meta-content-library)
- [Guía de publicaciones de Instagram](https://developers.facebook.com/documentation/meta-content-library/content-library-api/guides/ig-posts)
