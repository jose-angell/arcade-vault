---
name: nuevo-juego
description: Diseña la spec para portar o crear un juego jugable en el CRT de la plataforma, con su motor TypeScript, entrada en el catálogo de Supabase y leaderboard. El juego puede venir de resources/ o ser nuevo. Úsala antes de escribir código de un juego.
disable-model-invocation: true
argument-hint: "carpeta de resources/ (p. ej. 03-tetris) o descripción del juego"
allowed-tools: Read, Glob, Grep, Write, AskUserQuestion, Bash(ls:*), Bash(cat:*), Bash(date:*), Bash(grep:*), mcp__supabase__execute_sql
---

# /nuevo-juego — Spec de un juego con motor y leaderboard

## Contexto de sesión

Fecha de hoy (úsala en la cabecera de la spec, nunca la adivines):
!`date +%F`

Specs existentes:
!`ls specs/ 2>/dev/null || echo "No existe specs/"`

Juegos de referencia disponibles en resources/:
!`ls resources/ 2>/dev/null`

Migraciones aplicadas:
!`ls supabase/migrations/ 2>/dev/null`

Motores ya registrados (ids en `lib/engines/index.ts`):
!`grep -oE "^  [a-z0-9-]+:" lib/engines/index.ts 2>/dev/null`

Skill `/spec` instalada:
!`ls .claude/skills/spec/ 2>/dev/null || ls .agents/skills/spec/ 2>/dev/null || echo "No se encontró la skill /spec"`

Configuración de specs:
!`ls specs/.spec-config.yml 2>/dev/null || echo "No existe specs/.spec-config.yml"`

---

Esta skill **no escribe código**. Produce `specs/NN-juego-<id>.md` siguiendo `spec-template.md` (mismo directorio que este archivo) y, antes de escribirlo, lee la skill `/spec` y toma sus reglas como referencia (Fase 4). La implementación se hace después con `/spec-impl`.

Responde en el idioma del prompt inicial (normalmente español).

## Qué hace la plataforma por ti

La infraestructura es genérica. **No hay que tocar** `GamePlayer`, `GameCanvas`, `TouchControls`, `saveScore`, `getTopScores` ni el salón: se activan solos para cualquier id registrado en `ENGINES`. Un juego nuevo necesita solo:

1. Un motor `lib/engines/<id>.ts` que cumpla `EngineEntry` (`lib/engines/types.ts`).
2. Su registro en `lib/engines/index.ts` con `controls`.
3. Una fila en la tabla `games` (migración SQL).
4. Una portada `.cover-<id>` en `app/globals.css`.
5. Quitar el mock equivalente (fila y `.cover-*`).

## Fases

### Fase 1 — Contexto del proyecto

Lee, en este orden:

- `CLAUDE.md` y `AGENTS.md` (aplica sus avisos sobre la versión de Next.js).
- `specs/05-juego-asteroides.md` y `specs/06-leaderboard-y-tabla-juegos.md`: el patrón y el formato a imitar.
- `lib/engines/types.ts`, `lib/engines/index.ts` y `lib/engines/asteroids.ts`: el contrato y el motor de referencia.
- `components/game-player.tsx`: cómo se monta el motor.
- La última migración de `supabase/migrations/`.

Consulta el catálogo actual con `mcp__supabase__execute_sql` (**solo `select`**):

```sql
select id, title, cat, cover, color, sort_order from games order by sort_order;
```

Si el MCP no está disponible, deduce el catálogo de las migraciones.

### Fase 2 — Entender el origen del juego

**Con referencia** (`$ARGUMENTS` apunta a una carpeta de `resources/`): lee `game.js`, `index.html`, `README.md`, `CLAUDE.md`, `specs/` y `assets/` de esa carpeta e inventaría:

- constantes y mecánicas
- teclas
- tamaño y proporción del canvas
- cómo se calculan puntuación, vidas y nivel
- assets (sprites, sonidos)
- si reinicia con una tecla
- globales y listeners que haya que encapsular

**Sin referencia** (descripción libre): en la Fase 3 añade un bloque de diseño de mecánicas: bucle de juego, condición de derrota, puntuación, niveles y controles.

Si `$ARGUMENTS` está vacío, pide una descripción de una frase. Si no cabe en una frase, propón dividir en varias specs.

### Fase 3 — Preguntas

Usa `AskUserQuestion` en bloques de 3 a 5, con la opción recomendada primero. Cubre:

1. **Identidad:** `id` (kebab-case, propio, distinto del mock), `title`, `short`, `long`, `cat` (`ARCADE`, `PUZZLE`, `SHOOTER`, `VERSUS`) y `color` (`cyan`, `magenta`, `yellow`, `green`).
2. **Mock a reemplazar:** propone el más parecido del catálogo. **Por defecto se reemplaza siempre**: el juego nuevo hereda su `sort_order`, y se borran su fila y su `.cover-*`. Ofrece "ninguno, añadir al final" si no hay equivalente. Antes de proponerlo, haz `grep` del id del mock fuera de `supabase/migrations/` y `globals.css` y anota lo que aparezca en Riesgos.
3. **Mapeo a `EngineStats`** `{score, lives, level}`. Si el juego no tiene vidas o niveles, decide un valor fijo (p. ej. `lives: 1`) o ampliar el contrato. Ampliar el contrato es una decisión explícita y toca `types.ts` y `GamePlayer`.
4. **Lienzo:** lógico 800×600 (el CRT es 4:3). Si el original tiene otra proporción, decide entre letterbox dentro del canvas o reescalar el campo.
5. **Controles:** teclas del juego y `ControlDef[]` (label, code, legend) para la botonera táctil y la leyenda.
6. **Assets y sonido:** si hay, copiarlos a `public/games/<id>/`; el sonido debe respetar pausa y `destroy`. Si no, queda fuera de alcance.
7. **Fuera de alcance:** qué mecánicas o extras del original no se portan.
8. **Puntuación:** debe ser entera y caber en 0..10.000.000 (CHECK de `scores` y validación de `saveScore`).

Para en cuanto puedas responder sin asumir: qué archivos aparecen o cambian, cuáles son el primer y el último paso, y cómo se verifica.

### Fase 4 — Leer `/spec` como referencia

**Antes de escribir nada**, lee la skill `/spec` con `Read`:

- `.claude/skills/spec/SKILL.md` y `.claude/skills/spec/template.md`.
- Si no existen, prueba con `.agents/skills/spec/` (el primero es un symlink al segundo).
- Si no existe ninguna de las dos rutas, avisa al usuario de que la spec se escribirá solo con `spec-template.md` y de que `/spec` se instala con `npx skills@latest add Klerith/fernando-skills`. Después continúa.

Toma de `/spec` estas reglas y aplícalas a la spec:

- **Estructura y orden** de `template.md`: cabecera, "Por qué existe" (solo si se rompe un patrón o se amplía el contrato), Alcance (con "Entra" y "Fuera de alcance"), Modelo de datos, Plan de implementación, Criterios de aceptación, Decisiones, Riesgos y "Qué no entra".
- **Reglas globales del documento:** una frase por idea, nombres concretos (rutas y cadenas exactas), sin TODOs, sin código ejecutable largo (solo fragmentos que ilustren estructuras) y markdown estándar.
- **Plan:** pasos numerados, cada uno commiteable y que deja el sistema funcional. Si un paso pide más de 30 a 50 líneas de código, se divide. El último paso **no** es "probar todo": eso son los criterios.
- **Criterios:** casillas booleanas y verificables. Nada de "funciona bien", "buena UX" o "sin bugs".
- **Decisiones:** cada una con **Sí/No** y su motivo.
- **Cierre:** sección final "Qué no entra", que repite lo que queda fuera.
- **Fase 4 de `/spec` (guardado):**
  - número, slug y fecha, tal como se describe en la Fase 5 de esta skill
  - estado en borrador, con la misma palabra que usan las specs del repo
  - comprobar que cada spec de `Depende de` existe en `specs/`
  - sembrar `specs/.spec-config.yml` solo si falta (ver Fase 5)

**Precedencia:** `/spec` manda en la forma y la calidad del documento. Esta skill manda en el contenido propio de los juegos: el bloque fijo de integración, las decisiones cerradas y los criterios base de `spec-template.md`.

**No ejecutes las fases de preguntas de `/spec`.** Las preguntas ya se hicieron en la Fase 3. De `/spec` solo se toman sus reglas.

### Fase 5 — Escribir la spec

1. Número: el siguiente al mayor de `specs/`, con dos dígitos.
2. Archivo: `specs/NN-juego-<id>.md`, siguiendo `spec-template.md` ajustada a las reglas de la Fase 4. Rellena todos los marcadores, borra el comentario HTML inicial de la plantilla y no dejes ningún `<…>` sin sustituir. Omite las secciones opcionales que no apliquen.
3. Cabecera: estado en borrador, `Depende de: SPEC 05, SPEC 06` (comprueba que existen), y la fecha del contexto de sesión.
4. Conserva el bloque fijo de integración de la plantilla y añade los criterios de mecánicas propios del juego, verificables y booleanos.
5. Antes de guardar, repasa la checklist de `template.md` de `/spec`: sin marcadores ni TODOs, plan sin un último paso de "probar todo", criterios booleanos, decisiones con motivo y sección "Qué no entra".
6. Escríbela entera, sin pedir confirmación sección por sección. Si el archivo ya existe, pregunta.
7. **Config:** si `specs/.spec-config.yml` no existe, créalo con este contenido. Si existe, no lo toques nunca.

   ```yaml
   # spec workflow configuration
   #
   # AutoCreateBranch — controls whether /spec-impl creates the git branch automatically.
   #   true  (default) → /spec-impl creates and switches to spec-NN-slug without asking
   #   false           → /spec-impl asks for [y/N] confirmation before creating the branch
   AutoCreateBranch: true
   ```

### Fase 6 — Cerrar

Indica la ruta creada y que está en borrador. Si acabas de crear `specs/.spec-config.yml`, menciona que existe y que `AutoCreateBranch` vale `true` por defecto. Siguiente paso: revisarla, aprobarla y ejecutar `/spec-impl NN-juego-<id>`. **Para ahí.**

## Reglas duras

- Nunca escribas código, migraciones ni cambios en `lib/`, `app/` o `supabase/`. Solo el `.md` de la spec y, si falta, `specs/.spec-config.yml`.
- No escribas la spec sin haber leído antes `/spec` (Fase 4), salvo que no esté instalada.
- `execute_sql` solo con `select`.
- No inventes decisiones: si falta información, pregunta en la Fase 3.
- No reabras las decisiones ya cerradas de la plantilla (motor TS con `create`/`destroy`, sin iframe, HUD doble, el modal decide el reinicio, aspecto original).
- Si el juego es demasiado grande (no cabe en una frase o requiere decisiones en cuatro o más dominios), propón dividirlo.
- Usa `/frontend-design` para el diseño de la portada, como exige `CLAUDE.md`; indícalo en el plan de la spec.
