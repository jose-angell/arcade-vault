# SPEC GJ duelo-pixel 01 — DUELO PIXEL: catálogo y portada

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-14
> **Objetivo:** Sustituir el mock `duelo-pixel` del catálogo de Supabase por la ficha de DUELO PIXEL, con su portada `.cover-duelo-pixel` y en la misma posición de la biblioteca, todavía sin motor.

## Por qué existe

Nace del game jam «duelo pixel: pala contra una CPU que aprende; cada rally largo multiplica tus puntos»; desarrolla una sugerencia de game-planner del 2026-12-05 y sustituye al mock `duelo-pixel`.

Es un duelo de palas contra una CPU que mejora cada pocos puntos. Esta spec solo actualiza su ficha y su portada. El motor llega en `specs/game-jam/duelo-pixel/02-motor-y-leaderboard.md`.

Rompe dos patrones del game jam, por indicación expresa de esta ejecución:

- Diseña un único juego en lugar de tres.
- No añade una fila al final del catálogo: reescribe la fila del mock `duelo-pixel` y conserva su id y su `sort_order` 8.

Tampoco sigue el patrón de SPEC 07–09 (borrar el mock e insertar un id nuevo), porque el id del juego coincide con el del mock.

## Alcance

**Entra:**

- Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_pixel.sql`, donde `AAAAMMDDHHMMSS` es la versión que asigna Supabase al aplicarla con `apply_migration`.
- La migración solo hace un `update` de la fila `duelo-pixel` en `public.games`, sin `delete` ni `insert`.
- El `update` reescribe `short`, `long` y `cover`, y fija `title`, `cat` y `color` a sus valores actuales. No toca `sort_order`.
- La fila pasa a `cover = 'cover-duelo-pixel'`.
- Portada `.cover-duelo-pixel` en `app/globals.css`, diseñada con `/frontend-design`.
- La portada es procedural en CSS: fondo azul noche con líneas de barrido tenues, una red central discontinua, una pala cian a la izquierda, una pala magenta a la derecha y una pelota cuadrada amarilla con una estela de tres cuadrados que se desvanecen en diagonal hacia la pala cian.
- Borrado de `.cover-duelo` y `.cover-duelo::after` en `app/globals.css`, tras comprobar que ningún otro juego ni componente la usa.
- Al terminar, `/juegos/duelo-pixel/jugar` sigue mostrando la arena mock con guardado simulado, porque aún no hay motor en `ENGINES`.

**Fuera de alcance (para futuras specs):**

- El motor, los controles y el guardado real: van en `specs/game-jam/duelo-pixel/02-motor-y-leaderboard.md`.
- Partida local a dos jugadores: el leaderboard es de un jugador anónimo.
- Borrar o reemplazar otros mocks (`gloton`, `ranaria`, `invasores`).
- Tocar las copias de `.cover-duelo` en `resources/templates/`: son material de referencia, no código de la app.
- Imágenes, fuentes o sonidos externos para la portada.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y tests automatizados.

## Modelo de datos

Estado actual de la fila, consultado con `select` el 2026-12-14:

| Campo        | Valor                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | `duelo-pixel`                                                                                                                                           |
| `title`      | `DUELO PIXEL`                                                                                                                                           |
| `short`      | `Dos paletas. Una pelota. Reflejos máximos.`                                                                                                            |
| `long`       | `El duelo más puro: dos paletas verticales se enfrentan por rebotar una pelota luminosa. Modo solitario contra la CPU o partida local a dos jugadores.` |
| `cat`        | `VERSUS`                                                                                                                                                |
| `color`      | `cyan`                                                                                                                                                  |
| `cover`      | `cover-duelo`                                                                                                                                           |
| `sort_order` | `8`                                                                                                                                                     |

`public.scores` no tiene filas con `game_id = 'duelo-pixel'` en esa misma consulta.

Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_pixel.sql`:

```sql
update public.games
set
  title = 'DUELO PIXEL',
  short = 'Devuelve la pelota a una CPU que aprende y alarga el rally.',
  long = 'Tu pala a la izquierda, la CPU a la derecha y una pelota de píxel que acelera con cada golpe. Cada devolución suma puntos y un rally largo los multiplica hasta por ocho. Golpea con el borde de la pala para buscar ángulos que la CPU no lea: cada tres puntos que le ganas, aprende y reacciona mejor. Encaja cinco puntos y se acabó.',
  cat = 'VERSUS',
  cover = 'cover-duelo-pixel',
  color = 'cyan'
where id = 'duelo-pixel';
```

- Antes de aplicar, se verifica con `select id, cover, sort_order from public.games where id = 'duelo-pixel';` que la fila existe con `sort_order` 8.
- No hay `delete` ni `insert`: el id, el `sort_order` y cualquier puntuación futura siguen ligados a la misma fila.
- `cat` y `color` cumplen los `check` de `public.games` (`VERSUS` y `cyan`).
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Portada en `app/globals.css`, en el lugar que ocupaba `.cover-duelo` y con la misma estructura que `.cover-culebra` (fondo en la clase y capas en `::before` y `::after`):

```css
.cover-duelo-pixel {
  /* fondo azul noche y líneas de barrido */
}
.cover-duelo-pixel::before {
  /* red central discontinua */
}
.cover-duelo-pixel::after {
  /* palas cian y magenta, pelota amarilla y estela, con drop-shadow */
}
```

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Verificar con `execute_sql` el estado de la fila con `select id, cover, sort_order from public.games where id = 'duelo-pixel';` y las puntuaciones con `select count(*) from public.scores where game_id = 'duelo-pixel';`. Verificar: la primera devuelve 1 fila con `cover-duelo` y `sort_order` 8.
3. Comprobar con `grep` que `cover-duelo` solo aparece en `app/globals.css` dentro de `app/`, `components/` y `lib/`, y que ninguna otra fila de `games` tiene `cover = 'cover-duelo'`. Verificar: no hay más usos.
4. Portada: añadir `.cover-duelo-pixel` en `app/globals.css` con `/frontend-design`, siguiendo la estructura de `.cover-culebra` y la descripción del alcance, y borrar `.cover-duelo` y `.cover-duelo::after`. Verificar: la clase se ve en un elemento de prueba y no altera otras portadas.
5. Migración: crear `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_pixel.sql` con el `update`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y con `get_advisors` de seguridad.
6. Revalidar el tag `games` (o reiniciar el servidor de desarrollo). Verificar: DUELO PIXEL aparece entre RANARIA y CRUCE TEMERARIO con la portada nueva y `/juegos/duelo-pixel/jugar` abre la arena mock.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] `public.games` tiene una sola fila `duelo-pixel` con `title` `DUELO PIXEL`, `cat` `VERSUS`, `color` `cyan` y `cover` `cover-duelo-pixel`.
- [x] El `sort_order` de `duelo-pixel` sigue siendo 8 y el de los demás juegos no cambia.
- [x] `short` y `long` de `duelo-pixel` coinciden con los de la migración, y `long` ya no menciona la partida a dos jugadores.
- [x] La biblioteca muestra DUELO PIXEL en la misma posición que el mock, entre RANARIA y CRUCE TEMERARIO, con la portada `.cover-duelo-pixel`.
- [x] La portada muestra la red central discontinua, la pala cian a la izquierda, la pala magenta a la derecha y la pelota amarilla con su estela, sin imágenes externas.
- [x] `app/globals.css` ya no contiene `.cover-duelo {` ni `.cover-duelo::after`.
- [x] El filtro VERSUS de la biblioteca incluye DUELO PIXEL.
- [x] `/juegos/duelo-pixel` muestra el título, la descripción larga nueva y un top 10 vacío.
- [x] `/juegos/duelo-pixel/jugar` muestra la arena mock y su guardado simulado.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] Los demás juegos, incluidos los mocks `gloton`, `ranaria` e `invasores`, siguen en la biblioteca con su portada y su orden.
- [x] `/juegos/racimo-neon/jugar` sigue cargando su motor real.

## Decisiones

- **Sí:** sustituir el mock `duelo-pixel` conservando su id. La idea registrada por `game-planner` es exactamente este juego y esta ejecución lo fija así.
- **Sí:** `update` en lugar de `delete` + `insert`. El id no cambia, el `unique` de `sort_order` no entra en juego y no hay que tocar la FK de `scores`.
- **No:** `insert ... on conflict (id) do update`. La fila ya existe, y un `update` deja claro que no se crea nada.
- **No:** `max(sort_order) + 1`. El juego debe quedar en la posición del mock, no al final.
- **Sí:** fijar `title`, `cat` y `color` en el `update` aunque no cambien. La migración describe la ficha completa y es idempotente.
- **Sí:** reescribir `short` y `long`. El texto del mock promete una partida local a dos jugadores que no existe.
- **Sí:** portada nueva `.cover-duelo-pixel`. Sigue la convención de los juegos con motor: la clase de portada lleva el id del juego.
- **Sí:** borrar `.cover-duelo`. Tras la migración ninguna fila la usa, y el paso 3 confirma que ningún componente la referencia.
- **Sí:** spec separada para catálogo y portada. Deja un estado intermedio commiteable con la arena mock.
- **Sí:** motor TypeScript con `create`/`destroy` en la spec 02. Esta spec no adelanta código del juego.
- **No:** iframe ni `useEffect` con JS suelto. No comunican puntuación ni vidas y los listeners son difíciles de limpiar.
- **Sí:** HUD en canvas y en plataforma, definido en la spec 02.
- **Sí:** el modal de la plataforma decide el reinicio, también en la spec 02.
- **Sí:** guardado real vía `saveScore` cuando el motor esté en `ENGINES`. Hasta entonces el guardado es simulado.
- **Sí:** `VERSUS` y `cyan`, como el mock y la sugerencia del TO DO. Es el único juego VERSUS de la biblioteca.
- **Sí:** portada en CSS puro con `/frontend-design`. No hay assets en `resources/` para este juego.
- **No:** usar nombres, marcadores ni arte de juegos comerciales del género. El tema admite el género, no la copia.

## Riesgos

| Riesgo                                                                                                           | Mitigación                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| El `update` no encuentra la fila y no cambia nada sin dar error                                                  | El paso 2 confirma que la fila existe. Hay un criterio sobre `cover` y `long`.                                     |
| Borrar `.cover-duelo` deja sin portada a otra tarjeta                                                            | El paso 3 busca usos en `app/`, `components/`, `lib/` y en `games`. Solo `resources/templates/` la copia.          |
| La caché de `games` sigue mostrando la ficha y la portada del mock                                               | Revalidar el tag `games` o reiniciar el servidor de desarrollo (paso 6).                                           |
| `specs/game-jam/duelo-de-orillas/02-motor-y-leaderboard.md` usa `/juegos/duelo-pixel/jugar` como ejemplo de mock | Tras la spec 02 ese criterio debe usar otro mock, p. ej. `/juegos/ranaria/jugar`. Se anota al revisar esa spec.    |
| La portada nueva pisa estilos de otras portadas                                                                  | Todo el CSS va bajo `.cover-duelo-pixel`. Hay un criterio que revisa las demás portadas.                           |
| La portada se parece demasiado a la del mock y no se distingue el cambio                                         | Pelota cuadrada con estela, líneas de barrido y palas con brillo, frente a la composición plana de `.cover-duelo`. |

## Qué **no** entra en esta spec

- Motor, controles, HUD y guardado real.
- Partida local a dos jugadores.
- Borrar o reemplazar otros mocks.
- Assets externos y sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
