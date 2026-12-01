# Instrucciones para agentes (ChatGPT Codex, Claude Code y otros)

`CLAUDE.md` importa este archivo: ambos agentes siguen exactamente el mismo protocolo.

## Al iniciar

1. `git fetch origin --prune` y `git status`.
2. Leer `AGENT_SYNC_STATE.md` completo (rama activa, hashes, bloqueos, último handoff) antes de editar.
3. Trabajar en la rama activa indicada ahí; si no existe en local, `git switch --track origin/<rama>`.

## Al terminar cada bloque

1. Verificar: `python scripts/validate_public_data.py`, `python scripts/sync_quantarctica_online.py --check`,
   `pytest services/backend/tests`, `pnpm --filter @amoh/web build` y, con la web servida,
   `node apps/web/scripts/check-polar-heatmaps.mjs`.
2. Actualizar `AGENT_SYNC_STATE.md`: hashes, métricas, pruebas y una línea nueva en el HANDOFF LOG
   `[AGENTE | FECHA/HORA UTC | RAMA | ARCHIVOS MODIFICADOS | SIGUIENTE PASO EXACTO]`.
3. `git add` (los datos en `apps/web/public/data/` están ignorados: usar `git add -f` archivo por archivo),
   `git commit` y `git push` a la rama activa.

## Invariantes científicas y de seguridad

- Cero datos sintéticos, de muestra o de relleno. Si una fuente no es verificable, se documenta como bloqueada.
- Todo archivo nuevo o cambiado en `apps/web/public/data/` lleva SHA-256 y se registra en
  `apps/web/public/data/science/scientific_products.json` (o en `heatmaps/index.json` para mapas de calor).
- Mantener bloqueados: GFW de muestra, MARIS sin muestras ≤50° S, SAR con contactos de relleno y capas
  Natural Earth renombradas (ver tabla en `AGENT_SYNC_STATE.md`).
- Métricas descriptivas, nunca afirmaciones de intención o actividad militar sin fuente.
- Nunca leer, imprimir ni confirmar `.env*`, tokens, llaves ni credenciales. Los tokens de FieldFly viven solo en memoria.
- Los datos crudos están en `C:\AMOH\data\` (fuera del repo); los scripts reciben esa ruta con `--data`.
