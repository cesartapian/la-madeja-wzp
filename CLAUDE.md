@AGENTS.md

## Arnés de modelos (Claude Code)

- Modelo por defecto: `opusplan` (en `.claude/settings.json`). Opus planifica en modo plan y Sonnet ejecuta.
- Subagentes en `.claude/agents/` con modelo fijo:
  - `buscador` (Haiku): búsquedas y lectura de código, solo lectura.
  - `programador` (Sonnet): implementa cambios acotados ya planificados.
  - `revisor` (Opus): errores difíciles y revisión de cambios delicados.
- Usa subagentes en paralelo para todo lo que se pueda separar.
- **Regla:** si una prueba (o build, o lint) falla dos veces seguidas por el mismo problema, no sigas intentando igual: pasa el arreglo al subagente `revisor` con el error completo.

### Planificación (modo plan por defecto)

- Las sesiones parten en modo plan (`permissions.defaultMode: "plan"`), así Opus planifica siempre antes de tocar código.
- El plan gasta los tokens que haga falta para que después haya las menos iteraciones posibles con modelos inferiores: archivos a tocar, pasos, riesgos y cómo se verifica cada paso.
- **El plan incluye el plan de pruebas ANTES de programar**, no solo el camino feliz:
  - Caso positivo (lo que debe funcionar).
  - Casos de error y negativos (datos inválidos, faltantes, permisos, respuestas fallidas de servicios).
  - Casos borde (vacíos, límites, duplicados, valores extremos).
  - Pruebas de integración entre las piezas que toca el cambio (API, base de datos, servicios externos simulados).
- El `programador` implementa esas pruebas junto con el código y las corre.
- El `revisor` verifica que todos los casos del plan quedaron cubiertos y pasan; si falta alguno, no da el cambio por listo.
