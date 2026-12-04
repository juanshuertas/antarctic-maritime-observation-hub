# Auditoría técnica de OLEA

Base auditada: `585d4957c5e0c6316c28206c4a35e793e2550015`. El inventario de los 479 archivos versionados orientó la revisión de frontend, API, procesamiento científico, integraciones, dependencias y publicación. Los resultados siguientes corresponden a rutas y pruebas concretas. La inspección manual exhaustiva de cada archivo sigue pendiente.

## Hallazgos

| Prioridad | Evidencia | Criterio para cerrar |
|---|---|---|
| Alta | [Cesium arrastra DOMPurify 3.4.18](../pnpm-lock.yaml), señalado por `pnpm audit --prod --audit-level high`. El [aviso GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) indica corrección a partir de 3.5.0. La versión instalada está afectada. Queda por verificar si OLEA activa la configuración afectada. | Instalar una versión corregida y compatible, confirmar la resolución en todo el lockfile y volver a verificar el globo y sus descripciones. |
| Alta, si la API se expone públicamente | [La creación de observaciones](../services/backend/app/main.py#L345) persiste registros sin exigir identidad en la ruta. El [middleware](../services/backend/app/main.py#L92) agrega cabeceras y deja documentadas las tareas de autenticación y límites. Las filas nuevas sí se guardan con estado `UNREVIEWED`. La exposición de una API pública separada sigue sin comprobarse. | Verificar qué despliegues exponen la ruta, definir quién puede escribir y probar autenticación, límites y preservación del estado de revisión. |
| Alta, interpretación científica | [El cálculo multiespecie](../apps/web/src/lib/live-spatial-feeds.ts#L128) cruza posiciones AIS con todos los puntos RAATD por distancia. Conserva la fecha del fijo sin usarla para comprobar coincidencia temporal. [El marcador Spilhaus](../apps/web/src/components/OneOceanCanvas.tsx#L236) muestra especie, buque, kilómetros y categoría sin la fecha. La [tarjeta de punto](../apps/web/src/components/OceanPointCard.tsx#L288) sí muestra la fecha. | Etiquetar de forma consistente el cruce como proximidad a registros históricos y mostrar fecha y procedencia. Exigir cercanía temporal para cualquier etiqueta de encuentro actual. |
| Media, rendimiento | [Spilhaus](../apps/web/src/components/OneOceanCanvas.tsx#L515) vuelve a programar un frame en cada iteración, incluso con las capas estáticas y movimiento reducido. En móvil el guion local midió 52 FPS y 50 ms de intervalo p95 con animación habilitada. | Programar frames continuos solo mientras exista animación efectiva y reactivar el dibujo con cambios de vista o de datos. Medir reposo y fluidez en dispositivos físicos. |
| Media, cobertura | [CI](../.github/workflows/ci.yml) compila, ejecuta lint y prueba la API, pero carece de una comprobación en navegador para selección de capas, transiciones, dron o movimiento reducido. Los guiones web se ejecutaron fuera de CI. | Incorporar una prueba de navegador con datos públicos versionados y aislar los proveedores externos inestables. |
| Media, revisión automática | En el [PR #67](https://github.com/juanshuertas/antarctic-maritime-observation-hub/pull/67) el job marcó éxito aunque el [paso que revisa](../.github/workflows/codex-pr-autopilot.yml) se omitió. GitHub Copilot indicó cuota insuficiente. | Mostrar como omitida una revisión que no se ejecutó y reservar cualquier señal de aprobación para un informe generado. |

## Evidencia ejecutada

- Backend: 31 pruebas aprobadas. El pipeline del PR #67 también aprobó typecheck, lint y build.
- Datos: 24 productos científicos, 18 activos Quantarctica y nueve capas polares comprobadas con SHA-256.
- Spilhaus: 2.299 trayectorias y 22 entradas en el filtro a 1280 × 800 y 390 × 844 en Edge. También se comprobó la preferencia de movimiento reducido en móvil emulado. Los FPS son de esa máquina.
- Publicación: GitHub Pages completó la ejecución 47432980913. El HTML público y el bundle de esa publicación respondieron HTTP 200.
- En el mapa auditado la validación del manifiesto confirma integridad y archivos esperados. La cobertura y las licencias de cada fuente requieren validación por producto. Queda pendiente probar todos los proveedores en vivo y cada capa en dispositivos físicos.
