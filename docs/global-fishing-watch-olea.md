# Global Fishing Watch en OLEA

Revisado el 28 de diciembre de 2026 en la documentación oficial. Son estimaciones de modelos sobre señales de barcos: describen comportamiento, no conducta. OLEA no acusa a nadie con ellas.

## Qué ofrece hoy la API v3

| Producto | Conjunto de datos | Desde y hasta | Para qué sirve en OLEA |
|---|---|---|---|
| Esfuerzo de pesca aparente | `public-global-fishing-effort:latest` | 2012 a hace 96 h | Mapa de calor y tendencia por subárea CCRVMA |
| Presencia AIS | `public-global-presence:latest` | 2012 a hace 96 h | Barcos por celda y día |
| Barcos vistos por radar (Sentinel-1) | `public-global-sar-presence:latest` | 2017 a hace 5 días | Presencia sin depender del AIS |
| Barcos vistos por óptico (Sentinel-2) | `public-global-sentinel2-presence:latest` | 2019 a hace 96 h | Igual, con luz y sin nubes |
| Eventos de pesca | `public-global-fishing-events:latest` | | Dónde y cuándo parece que se pescó |
| Encuentros | `public-global-encounters-events:latest` | | Dos barcos a menos de 500 m por 2 h o más |
| Barco a baja velocidad (*loitering*) | `public-global-loitering-events:latest` | | Menos de 2 nudos, a 20 millas o más de la costa |
| Visitas a puerto | `public-global-port-visits-events:latest` | | De dónde salen y a dónde llegan |
| Pausas de señal AIS | `public-global-gaps-events:latest` | | Solo cuentan desde 12 h |
| Lances de palangre | `public-global-longline-fishing-events:latest` | | De noche o de día, útil para aves |

Además hay API de identidad de barcos, de indicadores y de descarga masiva.

**Ojo con el sur.** El radar no se clasifica en gran parte de la Antártida por el hielo marino. El umbral de 12 h de las pausas está pensado para latitudes menores de 60°. Desde el 21 de octubre de 2026 `latest` apunta a la versión 5: no se compara con cifras viejas.

## Licencia y límites

- CC BY-NC 4.0: **solo uso no comercial**. No va en la tienda, en un servicio pago ni en una oferta de licitación sin permiso escrito de Global Fishing Watch.
- Crédito visible con enlace: «Powered by Global Fishing Watch.»
- 50.000 consultas al día y 1.500.000 al mes por usuario. Pasarse bloquea 24 horas o 30 días.

## Qué ya usamos

- `scripts/collect_tracks.py`: presencia AIS por celda, un día, al sur de 50° S. Hoy dice `sin_clave`.
- `scripts/collect_gfw_events.py` (nuevo): cinco tipos de eventos, 30 días, al sur de 50° S. Escribe `gfw_events.geojson` y `gfw_status.json`. Las pausas de señal salen sin nombre de barco.
- Capa «Eventos de barcos (GFW)» en el mapa: aparece cuando hay archivo; si no, lo dice.
- Los dos corren en `.github/workflows/collect-tracks.yml`, cada 3 horas. Sin clave avisan y siguen.

Las capas `gfw_*` de `data/web/geojson` están vacías a propósito: traían datos de muestra.
`GfwPanel.tsx`, del mapa antiguo, todavía trae detecciones y encuentros escritos a mano. Hay que quitarlos.

## Qué falta

1. **La clave.** Crear cuenta y pedir el token en <https://globalfishingwatch.org/our-apis/tokens>. Guardarlo en GitHub: *Settings, Secrets and variables, Actions, New repository secret*, nombre `TOKEN_GFW`. Jamás en el repositorio, en el chat ni en el navegador.
2. Correr «OLEA aircraft and vessels» a mano y mirar `gfw_status.json`. El formato de respuesta se programó con la documentación; con una clave real no se ha probado.
3. Después: esfuerzo de pesca y radar por celda, con la API 4Wings.

## Fuentes

- [Conceptos y conjuntos de datos](https://globalfishingwatch.org/our-apis/documentation/docs/v3/general-api-doc/key-concepts)
- [Eventos](https://globalfishingwatch.org/our-apis/documentation/docs/v3/events)
- [Advertencias de los datos](https://globalfishingwatch.org/our-apis/documentation/docs/v3/general-api-doc/data-caveats)
- [Licencia y límites](https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits)
- [Notas de versión](https://globalfishingwatch.org/our-apis/documentation/docs/release-notes)
