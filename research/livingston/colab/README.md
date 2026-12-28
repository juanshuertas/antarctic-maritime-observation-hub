# Livingston · Cuaderno de Colab AIS frente a radar

[English below](#english)

Cuaderno que compara la presencia AIS con detecciones de radar (SAR) de Global Fishing Watch alrededor de la isla Livingston. **Mide presencia observada de buques, no daño ambiental.** Usa la misma zona, los mismos veranos y la misma semilla que [`../estudio.json`](../estudio.json).

## Resultado actual

La comprobación de cobertura (paso 9) se detiene. En la corrida real del 17 de diciembre de 2026, GFW devolvió cero detecciones SAR en los dos veranos, mientras la misma petición sí devuelve detecciones en una zona de control. Todas las escenas Sentinel-1 sobre la zona son HH ([ver la comprobación de metadatos](../README.md)); el código publicado por GFW para su detector usa escenas IW con VV y VH. El resultado válido es el **estudio de vacíos de observación**, con tres alternativas para decidir:

1. Detectar buques con un detector propio (CFAR) en las escenas Sentinel-1 IW que existen, validado en polarización HH.
2. Usar las detecciones ópticas de Sentinel-2 que publica GFW, con sus límites de luz y nubes.
3. Cambiar la zona a una donde GFW procese radar y dejar Livingston como estudio de AIS y de vacíos.

Ninguna se ha aplicado. Elegir una es un cambio de método y se anota antes de abrir el verano reservado.

## Qué hace

| Sección | Contenido |
|---|---|
| 0 | Configuración, grilla de 0,1°, descarga de 4Wings (AIS y SAR) con cada respuesta original y su `.meta.json` (petición sin token, fecha UTC, SHA-256), escenas Sentinel-1 de Copernicus con su polarización |
| 0.6b | Diagnóstico cuando el radar llega vacío: zona de control, Sentinel-2 y polarización de las escenas |
| 1 | Comprobación de cobertura. Si no alcanza, guarda el estudio de vacíos, escribe `informe.html` y se detiene |
| 2 a 4 | Comparación por celda y semana en el verano de desarrollo, sensibilidad, método congelado y prueba en el verano reservado |
| 5 a 7 | Mapa de tres estados, muestra para revisión manual con semilla fija y modelo opcional que solo se acepta si supera la línea base en el verano reservado |

El verano reservado queda cerrado: de él solo se miran metadatos de paso de Sentinel-1 hasta que el método está congelado (sección 3). Sus datos de buques se descargan en la sección 4.

## Cómo usarlo

**En Colab.** Abra `OLEA_AIS_vs_radar_Livingston.ipynb`, guarde su token de GFW en *Secrets* con el nombre `GFW_TOKEN` y ejecute todo. Con `MODO = "demo"` corre con datos sintéticos, sin token. El modo demo nunca escribe en `apps/web/public/data` y todo lo que produce lleva el aviso de datos sintéticos.

**En local**, desde esta carpeta:

```bash
python -m pip install -r requirements.txt
make prueba    # pruebas con fuentes simuladas, sin red
make informe   # corrida real; necesita GFW_TOKEN en el entorno o en el .env de la raíz
make demo      # datos sintéticos
make cuaderno  # regenera el .ipynb desde construir_cuaderno.py
```

`make informe` deja en `olea_livingston_colab/olea_salidas/` las respuestas originales, tablas, figuras, el cuaderno ejecutado e `informe.html`. Cada hallazgo del informe enlaza el archivo del que sale con su SHA-256. El token nunca se imprime ni se escribe.

El `.ipynb` se genera con `construir_cuaderno.py`. Cambie el generador y regenere; no edite el cuaderno a mano.

## Licencias

Código: MIT o Apache 2.0. Tablas, figuras e informes que produce: CC BY 4.0. Los datos de Global Fishing Watch y Copernicus conservan sus condiciones de uso y atribución. Ver [LICENSE](../../../LICENSE).

---

## English

Notebook that compares AIS presence with Global Fishing Watch radar (SAR) detections around Livingston Island. **It measures observed vessel presence, not environmental harm.** It uses the same area, seasons and seed as [`../estudio.json`](../estudio.json).

**Current result.** The coverage check (step 9) stops. In the real run of 17 December 2026, GFW returned zero SAR detections in both seasons, while the same request returns detections over a control area. Every Sentinel-1 scene over the area is HH; GFW's published detector code selects IW scenes with VV and VH. The valid output is the **observation-gap study**, with three options to decide on: an own CFAR detector on the existing Sentinel-1 IW scenes (validated for HH), GFW's Sentinel-2 optical detections, or a different area where GFW processes radar. None has been applied.

**What it does.** Downloads 4Wings AIS and SAR reports, keeping every original response with a `.meta.json` (request without token, UTC date, SHA-256); lists Copernicus Sentinel-1 scenes with their polarization; diagnoses empty radar results; checks coverage and, if it falls short, saves the gap study, writes `informe.html` and stops. Otherwise it compares AIS and radar by cell and week in the development season, freezes the method, and only then opens the held-out season.

**Usage.** In Colab, store your GFW token in *Secrets* as `GFW_TOKEN` and run all cells (`MODO = "demo"` runs on synthetic data without a token). Locally, from this folder: `make prueba` (tests with simulated sources, no network), `make informe` (real run; needs `GFW_TOKEN` in the environment or in the root `.env`), `make demo`, `make cuaderno`. Every finding in `informe.html` links to its source file with its SHA-256. The token is never printed or written.

**Licenses.** Code: MIT or Apache-2.0. Tables, figures and reports it produces: CC BY 4.0. Global Fishing Watch and Copernicus data keep their own terms.
