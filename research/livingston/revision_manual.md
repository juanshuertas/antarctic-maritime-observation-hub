# Revisión manual de detecciones SAR

**Sin casos.** La comparación está detenida. O.L.E.A. mide presencia observada de buques. No mide daño ambiental.

## Selección propuesta

1. Tras comprobar la cobertura, usar exclusivamente el verano de desarrollo. Exigir un identificador estable por detección, hora UTC, geometría, escena y vínculo al registro original. Una celda agregada de 4Wings no identifica un caso.
2. Registrar versión de datos, consulta, fecha de descarga, huella SHA-256 de los archivos y versión del método. Definir la población como todas las detecciones dentro del polígono, periodo y cobertura conjunta verificada. Documentar exclusiones, deduplicar por identificador y detenerse ante duplicados incompatibles. Conservar la lista ordenada de identificadores y su SHA-256.
3. Leer la semilla y el tamaño de [estudio.json](estudio.json). En CPython 3.11.16 aplicar `random.Random(semilla_revision).sample(sorted(ids), min(tamano_muestra, len(ids)))`. Sin reemplazo. Si no hay casos, registrar «sin muestra». Declarar el total elegible y el número revisado. El tamaño propuesto es exploratorio.
4. Conservar el orden de extracción y no sustituir casos difíciles. Primero interpretar la imagen sin ver el resultado automático. Después cotejar AIS, calidad de la huella y desfase temporal. Mantener «indeterminado» cuando falte evidencia. Un caso sin corroboración no informa sobre intención o legalidad.

## Ficha para copiar fuera del repositorio

| Campo | Anotación |
|---|---|
| Fecha, código de revisión y posición en la muestra | |
| Ejecución, fuente, versión y SHA-256 de la población | |
| Población, exclusiones, semilla y tamaño efectivo | |
| ID de detección y enlace al registro crudo | |
| ID y enlace a la escena SAR, hora UTC y resolución | |
| Celda, semana UTC y posición | |
| Huella útil y calidad de la imagen, hielo o artefactos | |
| Interpretación visual inicial y confianza | |
| Fuente de recepción AIS y enlace al registro de contraste | |
| Distancia y desfase respecto del AIS observado | |
| Resultado de GFW y regla de asociación aplicada | |
| Corroborada, sin corroboración o indeterminada | |
| Motivo, incertidumbre, desacuerdos y notas | |
