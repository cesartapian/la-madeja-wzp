@AGENTS.md

## Arnés de modelos (Claude Code)

- Modelo por defecto: `opusplan` (en `.claude/settings.json`). Opus planifica en modo plan y Sonnet ejecuta.
- Subagentes en `.claude/agents/` con modelo fijo:
  - `buscador` (Haiku): búsquedas y lectura de código, solo lectura.
  - `programador` (Sonnet): implementa cambios acotados ya planificados.
  - `revisor` (Opus): errores difíciles y revisión de cambios delicados.
- Usa subagentes en paralelo para todo lo que se pueda separar.
- **Regla:** si una prueba (o build, o lint) falla dos veces seguidas por el mismo problema, no sigas intentando igual: pasa el arreglo al subagente `revisor` con el error completo.
