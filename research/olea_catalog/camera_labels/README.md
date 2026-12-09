# Etiquetas de candidatos de cámaras (buque / iceberg / estructura)

El detector genérico (COCO) confunde icebergs y tanques con barcos. Para ajustarlo a escenas
polares hacen falta etiquetas humanas. Cada etiqueta es una línea JSON en `labels.jsonl`:

```json
{"camera": "usap_palmer", "sha256": "<sha256 de la imagen en cameras.json>", "box_rel": [0.01, 0.479, 0.117, 0.544], "label": "iceberg", "by": "iniciales", "utc": "2026-12-09T03:00:00Z", "note": "témpano varado frente al muelle"}
```

- `sha256` y `box_rel` se copian del candidato publicado en `data/live/ocean/cameras.json`.
- `label`: `vessel`, `iceberg`, `structure`, `wildlife`, `other`. Si hay un buque que el detector no
  marcó, se añade con su caja y `"label": "vessel", "missed": true`.
- Nunca se etiquetan personas.
- Las imágenes no se guardan aquí (sin licencia de republicación): el `sha256` identifica el fotograma
  y quien entrene debe descargarlo del operador en su momento o usar fotos con licencia abierta.

Etiquetado débil automático (siguiente paso): un candidato a menos de 5 km de una posición AIS de la
misma hora (Open Waters) se propone como `vessel`, y uno persistente en el mismo lugar durante días
como `iceberg`/`structure`; una persona confirma antes de usarlo para entrenar.

Con ~300–500 cajas confirmadas se puede ajustar RF-DETR (Apache-2.0) en CPU con un modelo pequeño.
