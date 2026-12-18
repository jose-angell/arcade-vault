# CLAUDE.md

Este archivo guía a Claude Code (claude.ai/code) al trabajar en este repositorio.

## Proyecto

Arcade Vault: plataforma online para jugar y competir por la mayor puntuación, con catálogo de juegos y leaderboard en Supabase. El proyecto sigue Spec Driven Design (`/spec` y `/spec-impl`, skills de `Klerith/fernando-skills`, instaladas con `npx skills@latest add Klerith/fernando-skills`).

- Las specs viven en `specs/NN-slug.md` (01–09, todas con `Estado: implementado`): pantallas visuales, home, acerca y contacto, Supabase, y los juegos Asteroides, Caída Libre, Rompemuros y Culebra más el leaderboard. `specs/game-jam/<id>/` guarda las specs en borrador que genera el agente `game-jam` (2 por juego); no están numeradas ni implementadas.
- `specs/.spec-config.yml` tiene `AutoCreateBranch: true`: `/spec-impl` crea la rama `spec-NN-slug` sin preguntar, y cada spec termina en un PR a `main`.
- `resources/` es material de referencia para portar, no código de la app: `templates/` (JSX originales de las pantallas), `02-asteroids`, `03-tetris`, `04-arkanoid` y `snake-assets`. `resources/implemented-game.md` es la tabla de los juegos ya implementados (id, título, categoría, color y descripción breve): consúltala para saber qué juegos existen y actualízala al añadir uno. `resources/game-suggestions-todo.md` es el TO DO de ideas que mantiene el agente `game-planner` (y al que también añade ideas `game-jam`).

## Commands

- `npm run dev`: servidor de desarrollo
- `npm run build`: build de producción
- `npm run start`: sirve el build de producción
- `npm run lint`: ESLint (flat config en `eslint.config.mjs`)
- `npm run format`: Prettier (`.prettierrc.json`: comillas dobles, `printWidth` 100, `trailingComma: all`)

No hay test runner configurado.

## Herramientas de Claude Code

- Hook `PostToolUse` (`.claude/settings.json` → `.claude/hooks/format-and-lint.mjs`): tras cada Write/Edit ejecuta Prettier y `eslint --fix --max-warnings 0` con `no-multiple-empty-lines` a 0. No deja líneas en blanco en JS/TS y las quita en CSS. Si falla, el error vuelve a Claude: corrígelo, no lo saltes.
- Agente `game-planner` (`.claude/agents/game-planner.md`, solo a nivel de proyecto): decide qué juego encaja con la plataforma y registra cada sugerencia y su estado en `resources/game-suggestions-todo.md`, que es su memoria para no repetirse. Flujo: `game-planner` → `/nuevo-juego` → `/spec-impl`.
- Agente `game-jam` (`.claude/agents/game-jam.md`): dado un tema, diseña 3 juegos y escribe 2 specs por juego en `specs/game-jam/<id>/` (`01-catalogo-y-portada.md` y `02-motor-y-leaderboard.md`, en borrador, con el formato de `specs/07–09`). Añade los juegos al TO DO con la marca `[game-jam: <tema>]`. No escribe código; tras revisar, se ejecuta `/spec-impl specs/game-jam/<id>/01-catalogo-y-portada.md` y luego la `02`.
- Agente `skin-designer` (`.claude/agents/skin-designer.md`): revisa que todo juego con motor tenga al menos 3 skins (`clasico` por defecto, `neon` y `retro`). Audita `lib/engines/`, implementa directamente las paletas que falten (sin specs) y mantiene `resources/skins-status.md`. El selector de skin va en `/juegos/[id]/jugar` y se recuerda en `localStorage` (`av:skin:<id>`).
- MCP `supabase` (`.mcp.json`): migraciones con `apply_migration`, consultas con `execute_sql` y tipos con `generate_typescript_types`.

## Skills

- Usa siempre `/frontend-design` para hacer interfaz de usuario.
- `/spec` y `/spec-impl` (de `Klerith/fernando-skills`, en `.claude/skills/` y `.agents/skills/`, fijadas en `skills-lock.json`): escribir una spec e implementarla.
- `/nuevo-juego <resources/NN-x | descripción>` (`.claude/skills/nuevo-juego/`): genera `specs/NN-juego-<id>.md` para portar o crear un juego con motor y leaderboard. Solo escribe la spec, no código; después se ejecuta `/spec-impl`.

## Next.js version warning

`package.json` fija Next 16.4.5 con React 19.3, que tiene cambios incompatibles con versiones anteriores. `AGENTS.md` exige leer la guía relevante en `node_modules/next/dist/docs/` (`01-app`, `02-pages`, `03-architecture`, `04-community`) antes de escribir código Next.js, y atender los avisos de deprecación. No te fíes de la memoria de APIs antiguas. `next dev` reescribe `AGENTS.md`: si cambia, commitéalo tal cual.

## Architecture

### Base

- Solo App Router (`app/`). El alias `@/*` apunta a la raíz del repo.
- `next.config.ts` activa `cacheComponents` y `partialPrefetching`, más `experimental.agentFeedback`. Con `cacheComponents`, la obtención de datos y el caché siguen el modelo Cache Components: revisa la documentación antes de usar APIs dinámicas o hacer fetch en server components.
- Tailwind CSS v4 va por Turbopack: una regla `*.css` en `next.config.ts` usa `@tailwindcss/turbopack`. No hay `tailwind.config`; los estilos viven en `app/globals.css`.
- `app/layout.tsx` tipa sus props con el helper global generado `LayoutProps<"/">` (de `.next/types`), no con una interfaz escrita a mano. Carga las fuentes Geist con `next/font/google`.
- `app/error.tsx` es el boundary raíz ("SEÑAL PERDIDA · REINTENTA", botón con `retry()`); `app/not-found.tsx` es el 404.

### Rutas

`/` home pública, `/biblioteca`, `/juegos/[id]` (detalle y top 10), `/juegos/[id]/jugar`, `/salon`, `/acceso`, `/acerca` y `GET /api/salud` (comprueba la conexión con Supabase). El contenido de la home sale de `lib/home.ts`.

### Supabase y datos

- Supabase vive solo en `lib/supabase/` y `lib/data/`: ningún otro archivo importa `@supabase/*`. En `lib/supabase/`: `env.ts`, `client.ts` para el navegador, `server.ts` con `server-only` y creado por petición (con cookies; lo usa la Server Action), `public.ts` (`createPublicClient`, sin cookies, para lecturas dentro de `'use cache'`) y `database.types.ts` generado. Requiere `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (ver `.env.template`).
- Esquema versionado en `supabase/migrations/` (SQL aplicado al proyecto en la nube con `apply_migration` del MCP; el nombre del archivo lleva la versión que asigna Supabase). Tablas `games` (catálogo, `sort_order`) y `scores` (puntuaciones anónimas con iniciales), y vista `games_with_stats` (`best`, `plays`). RLS: lectura pública, insert público en `scores` limitado por CHECKs, sin update ni delete. Tras cambiar el esquema, regenera `lib/supabase/database.types.ts`.
- Capa de datos en `lib/data/` (`games.ts`, `scores.ts`): funciones con `'use cache'` y `cacheTag` (`games`, `scores:<gameId>`). El catálogo sale de la BD, no de `lib/games.ts` (solo tipos `Game`, `ScoreRow` y `SessionUser`, `CATS` y `formatPlays`).
- `saveScore` (`app/juegos/[id]/jugar/actions.ts`) valida, inserta e invalida con `updateTag`; solo guardan los juegos con motor en `lib/engines`. Las puntuaciones son anónimas, con iniciales `^[A-Z0-9_]{1,10}$`.
- En desarrollo, `getGameStaticParams()` devuelve un id de relleno si la BD falla; en producción el build falla.

### Sesión

No hay autenticación real. `components/session-provider.tsx` (`useSession`) guarda un `SessionUser` simulado solo en memoria: recargar la página lo pierde.

### Motores de juego (`lib/engines/`)

- `types.ts` define el contrato `GameEngine` (`pause`, `resume`, `restart`, `end`, `setKey`, `destroy`) y `EngineCallbacks`: `onStats` (solo cuando cambia `score`, `lives` o `level`) y `onGameOver`.
- `index.ts` registra `ENGINES` por id de juego (`asteroides`, `caida-libre`, `rompemuros`, `culebra`), cada uno con su `create` y su botonera `controls`. Los datos grandes van en `<id>-data.ts`.
- `components/game-player.tsx` monta el motor en `game-canvas.tsx`, gestiona HUD, pausa y fin de partida, y llama a `saveScore`. Un juego sin motor muestra una arena mock con puntuación simulada. `touch-controls.tsx` usa `setKey` para la botonera táctil.
- Skins (solo aspecto, nunca jugabilidad ni puntuación): `skins.ts` define `SkinId` (`clasico` | `neon` | `retro`), `SKIN_IDS`, `DEFAULT_SKIN = "clasico"` y `SKIN_LABELS`. `EngineEntry.create(canvas, cb, skin)` recibe la skin inicial y `GameEngine.setSkin?(skin)` la cambia en caliente sin reiniciar. Cada motor migrado tiene su paleta `Record<SkinId, Palette>` en `<id>-skins.ts`, dibuja solo con ella (sin literales de color) y se marca con `skins: true` en `ENGINES`, que es lo que muestra el selector. `clasico` = colores originales; `neon` = fondo casi negro y `shadowBlur` con tope; `retro` = paleta limitada sin brillo, scanlines opcionales. El selector (`components/skin-picker.tsx`) se recuerda por juego en `localStorage` (`av:skin:<id>`) vía `useSyncExternalStore` (el servidor usa `DEFAULT_SKIN`). Estado por juego en `resources/skins-status.md`.

### Añadir un juego

0. (Opcional) `game-planner` para elegir qué juego añadir; marca la idea aceptada en su TO DO. Alternativa: `game-jam` con un tema, que deja 3 juegos con sus specs en `specs/game-jam/<id>/` (se saltan los pasos 1 y la spec única: se implementan con `/spec-impl <ruta>` en orden 01 → 02).
1. `/nuevo-juego` para escribir la spec.
2. Motor en `lib/engines/<id>.ts` y registro en `ENGINES`.
3. Clase `.cover-<id>` en `app/globals.css`.
4. Migración en `supabase/migrations/` que inserta o reemplaza la fila en `games` (heredando `sort_order`), y regenerar `database.types.ts`.
5. Una vez implementado el sistema de skins (`lib/engines/skins.ts`): paleta con las 3 skins (`clasico`, `neon`, `retro`) en `lib/engines/<id>-skins.ts`; `skin-designer` audita que se cumpla.

### Contacto

`sendContact` (`app/acerca/actions.ts`) envía el correo con Resend. La validación compartida está en `lib/contact.ts`, y el formulario lleva un honeypot `website`. Variables en `.env.template`: `RESEND_API_KEY`, `CONTACT_TO_EMAIL` y `CONTACT_FROM_EMAIL` (opcional).
