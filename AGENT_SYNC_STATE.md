# AGENT_SYNC_STATE — OLEA / AMOH

Estado compartido entre Claude Code (lee `CLAUDE.md`) y ChatGPT Codex (lee `AGENTS.md`).
Léelo **antes** de editar y actualízalo **al terminar** cada bloque (ver protocolo en `AGENTS.md`).
`scripts/sync_agents.ps1` refresca la sección «Estado automático».

## Rama activa

- Rama de trabajo: `codex/one-ocean-verified-closure`
- Base: `main` @ `d0f23d6c` (Refresh science manifest checksums after enriching Spilhaus products)
- Producción: https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/observatory/?z=1.63&c=-74.992%2C29.709

## Productos publicados (SHA-256 completo)

| Producto | Registros | SHA-256 | Fuente / generador |
|---|---|---|---|
| `heatmaps/geopolitical_friction_heatmap.json` (10/11) | 3.161 celdas 1° | `fb7d2a71598ab05cf32ee3bee45dafb2d36265cec825d765169afb81ee95b9a0` | COMNAP (108) + meridianos Art. IV · `scripts/build_governance_heatmaps.py` |
| `heatmaps/polar_presence_pressure_heatmap.json` (11/11) | 3.161 celdas 1° | `bba6a07b847b86fcc825e826a2683f8877565796a0ded87cf14021af8258cce0` | COMNAP población pico ≤250 km · ídem |
| `quantarctica/treaty_claims_art_iv.geojson` (Quantarctica 18/19) | 9 sectores | `6265d8dac22c5f2cd6554128887c948e11dea8ec27712a1e94ee9e7e3be79f6e` | instrumentos legales · `scripts/antarctic_claims.py` |
| `science/ku_validation.json` | 1.054 celdas | `0925767d39ecf02a8254828f9a9319eec6da06362f1e86acda0a54607868130b` | corrida `khalifa-ml-cpu-2deg` · `scripts/run_ku_block_cv_2deg.py` + `scripts/publish_ku_validation.py` |
| `science/raatd_corridor_fixes.json` | 57 recorridos / 3.956 fijos | `d6107ea291344b62d21f12cb299422ca1fbfc11b791a56cd5899ef12e4504f9b` | RAATD Zenodo 3722948 · `scripts/build_spilhaus_context.py` |
| `science/raatd_unassigned.json` | 4 hipótesis E/F baja confianza | `f8cdffb0f40f39584e88fe7dc3b6009d9024ec9ad4465ca4eaa053d1d8efe98b` | ídem |
| `science/mapped_earth_migrations.json` | 5 rutas | `7937a73b12d96981413ebddcc834bb117037d2602fedcfd786f870cb22864acc` | ídem |

Los 7 mapas de calor previos (krill, cetáceos, migración, sísmica, pingüinos, microplásticos, GBIF) no cambian; sus hashes están en `apps/web/public/data/heatmaps/index.json`.

## Validación KU (espesor de sedimento, metros)

Bloques **2° × 2°** geográficos, buffer 50 km, 5 folds, n = 2.108, 572 bloques. `10.1594/PANGAEA.869912` no aparece en el catálogo (guarda explícita en el script). Etiqueta: Lindeque et al. 2016, `10.1594/PANGAEA.864906`.

| Modelo | MAE | RMSE | Sesgo | R² | (150 km: MAE / RMSE / sesgo) |
|---|---|---|---|---|---|
| random forest | 594,7 | 933,9 | +12,4 | 0,41 | 607,6 / 960,1 / −2,6 |
| hist. gradient boosting | 602,4 | 930,6 | −1,9 | 0,42 | 621,4 / 966,9 / −6,4 |
| ridge | 789,6 | 1.122,0 | −7,7 | 0,15 | 802,9 / 1.157,5 / −19,3 |
| media (baseline) | 920,9 | 1.224,4 | −22,5 | −0,01 | 925,4 / 1.226,6 / −9,0 |
| **k-NN espacial (baseline)** | **329,1** | **658,0** | +10,8 | 0,71 | 326,4 / 637,9 / +4,6 |

Veredicto: ningún modelo supera la interpolación espacial. Los testigos PANGAEA miden metros de penetración, no kilómetros de espesor hasta basamento: no son control independiente.

## Bloqueado por rigor científico (no publicar)

| Elemento | Motivo | Qué falta |
|---|---|---|
| GFW (8/11) | `C:\AMOH\data\maritime\gfw_*` son datos de muestra: un buque con dos IMO, MMSI redondo 257400000 | exportación real con token GFW |
| Nuclear (9/11) | MARIS sin muestras ≤50° S; `nuclear_monitoring/*` son capas Natural Earth renombradas | serie radiológica austral abierta |
| SAR/MRCC (19/19) | `sar_regions.geojson` con Inmarsat-C de relleno (470123456, 460123456) | límites SRR oficiales OMI (GISIS) |
| 16 unidades CIOH/DIMAR | no hay polígonos locales (solo ZEE Marine Regions) | geometrías del Bol. Cient. CIOH 42(1) 2023 |
| PFI / buffers SIGINT / fricción oceanopolítica | índices y afirmaciones sin fuente | — (motor eliminado) |
| Relieve IBCSO/BedMachine en Cesium 3D | no hay proveedor de terreno (quantized-mesh) generado | teselar IBCSO v2 + BedMachine v4 |
| Reconciliación con sesión de ChatGPT Codex (2 dic 2026) | volcado de Codex cotejado contra esta rama | capa de geofísica marina (GlobSed/AntGG/ADMAP/IBCSO/Lindeque) ya estaba en `main`@`d0f23d6c`; publicación directa de FieldFly por Codex nunca se comiteó (corte por límite de uso), reemplazada por la propia de esta rama; `colombia_eez_dimar_cioh.geojson` confirmado como ZEE Marine Regions, no unidades CIOH/DIMAR; AISStream/gods-eye-view es un proyecto externo sin relación con AMOH — nada que fusionar |

## ORCID del pasaporte (corregido)

El ORCID fijo `0009-0004-8842-1820` (dígito de control inválido, 404 en pub.orcid.org) se reemplazó por un campo editable: `passport-data.ts` inicia `orcid: ''` y `IdentityBinding.tsx` mantiene el valor en estado local (`orcidInput`), mostrando **"Pendiente de vinculación real"** en vez de "Falló" mientras está vacío. Al escribir un ORCID se valida en vivo (dígito de control ISO 7064 MOD 11-2 + consulta a `pub.orcid.org`) exactamente como antes. Verificado con Playwright: panel vacío → sin "Falló"; ORCID inválido escrito → "Falló · dígito de control inválido".

## Estado de pruebas (2 dic 2026, contenedor Linux)

- `pytest services/backend/tests`: 25 ok, 6 skip
- `pnpm build` (typecheck + vite) y `build:pages`: ok
- `validate_public_data.py`, `sync_quantarctica_online.py --check` (18 capas): ok
- `check-polar-heatmaps.mjs`: 9 capas + hashes públicos ok (servidor local)
- `check-fieldfly.mjs`: 1280×800 y 390×844 ok
- Smoke Playwright: Spilhaus 57 corredores / 4 de baja confianza, FLIR y NVG en Globo 3D, roster ≤250 km, pasaporte (ORCID editable, sin "Falló" por defecto); sin scroll horizontal en ambos tamaños
- Error de consola "Pn" (hallado en una pasada anterior sobre el bundle minificado): no se reprodujo en esta sesión ni en local ni contra producción (solo aparecieron 404 ya conocidos y el CORS de CelesTrak, ambos preexistentes y no bloqueantes). Queda como intermitente, sin cambio de código específico — no se afirma que esté resuelto.
- Pendiente: verificación en producción tras merge

## Estado automático

<!-- sync_agents.ps1:start -->
(sin ejecutar todavía)
<!-- sync_agents.ps1:end -->

## HANDOFF LOG

Formato: `[AGENTE | FECHA/HORA UTC | RAMA | ARCHIVOS MODIFICADOS | SIGUIENTE PASO EXACTO]`

- [Claude (Cowork) | 2026-12-01 22:10 | codex/one-ocean-verified-closure | heatmaps 10–11, claims Art. IV, KU 150 km, RAATD, live-spatial-feeds, FieldFly | subir rama (sin credenciales en la sesión)]
- [Claude (Cowork) | 2026-12-02 01:30 | codex/one-ocean-verified-closure | KU 2°×2°, corredores RAATD en Spilhaus, alertas AIS, Sentinel-2 STAC, FLIR/NVG + roster 250 km, World ID↔ORCID↔NFC, AGENTS.md/CLAUDE.md/AGENT_SYNC_STATE.md, scripts/sync_agents.ps1 | push de la rama, PR a main, merge, vigilar deploy-pages.yml y verificar producción]
- [Claude (Cowork) | 2026-12-02 03:40 | codex/one-ocean-verified-closure | reconciliación con sesión de Codex (sin cambios de código: ya cubierto por `main` o nunca comiteado), ORCID editable en passport-data.ts/IdentityBinding.tsx, limpieza de basura sin trackear en la raíz del repo del usuario | rama ya subida a origin; abrir PR a main, fusionar y vigilar deploy-pages.yml]
