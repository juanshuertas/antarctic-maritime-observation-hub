# Livingston · Comprobación previa de cobertura

¿En qué celdas y semanas cambia el mapa de presencia AIS al incorporar radar SAR? La referencia es el mapa de [McCarthy y colaboradores](https://pmc.ncbi.nlm.nih.gov/articles/PMC8784123/). O.L.E.A. estudia presencia observada de buques. **No mide daño ambiental.**

## Resultado del 17 de diciembre de 2026

**Paso 9 detenido.** Sin cobertura conjunta verificable, no corresponde producir un mapa de tráfico, priorizar lugares por presencia de buques ni evaluar un modelo. Solo se consultaron metadatos de adquisición. [Consultas completas, fechas UTC y SHA-256](fuentes.json) de la ejecución `20261217T213008063802Z`.

| Periodo | ASF | Copernicus | Escenas en ambos catálogos | Escenas únicas | EW HH | IW HH | IW VV+VH |
|---|---:|---:|---:|---:|---:|---:|---:|
| Desarrollo, nov 2023 a mar 2024 | 103 | 103 | 103 | 103 | 53 | 50 | 0 |
| Reserva, nov 2024 a mar 2025 | 107 | 109 | 107 | 109 | 58 | 51 | 0 |

Los dos catálogos enumeran escenas de Sentinel-1. Compartir una escena entre catálogos no dice nada sobre AIS. Solo Copernicus devolvió dos escenas IW de Sentinel-1C del 29 de marzo de 2025. Ambas son HH. El [código publicado por GFW](https://github.com/GlobalFishingWatch/paper-industrial-activity/blob/c5fd585fd4fef409d17a3a60c0d923a994777975/detector/core/gee.py#L54-L70) selecciona IW con VV y VH. Ninguna escena cumple ese criterio histórico. Esto no determina qué procesó la versión vigente de GFW.

Faltan las [huellas útiles de detección SAR](https://globalfishingwatch.org/platform-update/2024-may-data-download-portal-new-dataset-released-featuring-vessel-detections-from-sentinel-1-sar/) de la versión aplicable y una medida independiente de recepción AIS por celda y semana. Con los [informes de 4Wings](https://globalfishingwatch.org/our-apis/documentation/docs/v3/4wings) una celda sin registros puede deberse a una falta de observación. La coincidencia entre fuentes, las detecciones sin corroboración AIS y el porcentaje del área sin radar útil son **indeterminados**. No se imputan ceros.

Antes de seguir, verificar las dos coberturas y acordar un umbral de suficiencia justificado por el diseño. Si siguen sin poder demostrarse, decidir entre ampliar la zona y repetir este paso o estudiar vacíos de observación en Livingston. Ninguna opción se ha aplicado.

## Reproducción

1. Desde la raíz del repositorio con [uv](https://docs.astral.sh/uv/), ejecute el siguiente comando. Se usa solo la biblioteca estándar de CPython 3.11.16. Con ese intérprete ya instalado puede ejecutar directamente `python research/livingston/cobertura.py --data C:\AMOH\data`. En otro sistema sustituya la ruta por el directorio local de datos.

   ```powershell
   uv run --no-project --no-env-file --python 3.11.16 python research/livingston/cobertura.py --data C:\AMOH\data
   ```

2. Abra `olea_livingston/<ejecución>/informe.html` dentro del directorio indicado. La carpeta conserva la configuración, las cuatro respuestas originales, el manifiesto y el diagnóstico. [figuras.py](figuras.py) genera `semanas.svg`. Mantenga estos nueve archivos juntos. Conservar el manifiesto por separado permite comprobar la integridad del archivo local. Los catálogos pueden cambiar.
3. Para repetir con los mismos bytes, asigne a `$run` el nombre UTC de una ejecución que tenga guardada. Se verifican parámetros, configuración y hashes. Una respuesta truncada, ilegible o vacía impide completar el diagnóstico. El comando genera únicamente el informe de cobertura, incluso si otra consulta devuelve escenas compatibles.

   ```powershell
   $run = '20261217T213008063802Z'
   uv run --no-project --no-env-file --python 3.11.16 python research/livingston/cobertura.py --data C:\AMOH\data --offline $run
   uv run --no-project --no-env-file --python 3.11.16 python -m unittest discover -s research/livingston -v
   ```

4. Opcionalmente, con Rust 1.90.0 y Cargo, [verificar](verificar/src/main.rs) vuelve a calcular los inventarios desde los archivos originales. Compara ambos catálogos, discrepancias, modos, intervalos y totales semanales. Falla si las coberturas desconocidas aparecen como cifras. La primera compilación descarga las dependencias fijadas en `Cargo.lock`.

   ```powershell
   cargo run --locked --manifest-path research/livingston/verificar/Cargo.toml -- "C:\AMOH\data\olea_livingston\$run"
   ```

## Cuaderno de Colab

El [cuaderno de Colab](colab/) aplica este diseño con datos de 4Wings cuando hay cobertura y, si no la hay, se detiene en el paso 9 y escribe el informe del estudio de vacíos con cada hallazgo enlazado a su dato. Usa esta misma [configuración](estudio.json) y mantiene cerrado el verano reservado hasta congelar el método. No cambia el resultado de arriba.

## Definiciones y límites

- **Ubicación.** [Configuración](estudio.json) en longitud y latitud WGS84. El rectángulo incluye la [isla Livingston](https://data.aad.gov.au/aadc/gaz/display_name.cfm?gaz_id=109867) y aguas contiguas. Incluye tierra. La intersección de una escena con el polígono no equivale a cubrir el área marina.
- **Tiempo.** Se toma el inicio de adquisición UTC desde el 1 de noviembre inclusive hasta el 1 de abril exclusivo. Hay 22 bloques por verano, con un último bloque de cinco o cuatro días. Solo se ha comprobado el inventario de escenas de ambos veranos. Los datos de buques del segundo quedan reservados hasta congelar el método.
- **Inventario.** Se consultan [ASF SearchAPI](https://docs.asf.alaska.edu/api/keywords/) y [Copernicus OData v1](https://documentation.dataspace.copernicus.eu/APIs/OData.html) para Sentinel-1 GRD. Se agrupan formatos SAFE, COG y reprocesamientos por los ocho primeros campos del [nombre de producto](https://sentiwiki.copernicus.eu/web/s1-products), hasta el identificador de toma. Se conserva la unión de escenas y se informa qué falta en cada catálogo. Las escenas adyacentes de una misma pasada pueden solaparse.

## Diseño pendiente de aprobación y datos

Este diseño no está congelado y no se ejecuta con el comando anterior.

1. Acreditar esfuerzo de recepción AIS, huellas útiles y máscara marina por semana. Proponer celdas de 0,1° ancladas al extremo suroeste del rectángulo. Calcular áreas geodésicas sobre agua. Unir huellas de cada semana y recortarlas para evitar doble conteo. La fracción sin radar útil sería el área marina fuera de esa unión dividida por el área marina estudiada. Sin máscara completa queda indeterminada.
2. Solo si pasa la comprobación, obtener presencia AIS (`public-global-presence`, horas) y detecciones SAR (`public-global-sar-presence`, conteos) de 4Wings v3. Fijar versiones, conservar petición sin cabeceras privadas, respuestas crudas, fecha UTC, versión efectiva y SHA-256. Reservar el token exclusivamente para un `.env` local ignorado por Git. Este paso previo no requiere credenciales ni descarga observaciones de 4Wings.
3. Dentro de la cobertura conjunta, contar celdas-semana con presencia en ambas fuentes, solo AIS y solo SAR. Comparar el total AIS con la unión AIS o SAR. Una coincidencia espacial y semanal no identifica un buque. Contar detecciones sin corroboración con la asociación de la fuente y registrar los casos indeterminados por separado. No deducirlos de una celda sin AIS.
4. Distinguir presencia observada, ausencia de tráfico observado con cobertura suficiente y falta de observación. Mantener esta última categoría explícita. Para la [revisión manual](revision_manual.md), exigir registros individuales trazables antes del muestreo. No hay muestra seleccionada.
5. Congelar en Git los criterios, denominadores, exclusiones y evaluación antes de abrir la reserva. La línea base es descriptiva y sin IA. No se ha evaluado ningún modelo. Solo se admitiría si supera la línea base en la reserva según una métrica prefijada y una referencia independiente.
6. Preparar el informe de priorización con enlace de cada hallazgo a su dato. Aplicar el [protocolo de uso externo](../../evidencias/uso_documentado/protocolo.md). Antes de un piloto pagado verificar las [condiciones de atribución y uso no comercial de GFW](https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits). Las licencias del software (MIT o Apache 2.0) y de los datos propios (CC BY 4.0) no conceden derechos sobre los datos de terceros.
