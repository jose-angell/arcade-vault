# SPEC GJ racimo-neon 01 — RACIMO NEÓN: catálogo y portada

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-13
> **Objetivo:** Dar de alta RACIMO NEÓN en el catálogo de Supabase, al final de la biblioteca y con su portada `.cover-racimo-neon`, todavía sin motor.

## Por qué existe

Nace del game jam «racimos de neón: dispara esferas y forma grupos de tres antes de que baje el techo».

Es un puzle de disparar esferas: un cañón orientable lanza esferas de neón contra un racimo que cuelga de un techo que baja. Esta spec solo lo da de alta en el catálogo. El motor llega en `specs/game-jam/racimo-neon/02-motor-y-leaderboard.md`.

La idea ya figuraba en `resources/game-suggestions-todo.md` como sugerencia de `game-planner` del 2026-12-05. Este game jam la desarrolla con un único juego en lugar de tres, por indicación expresa de esta ejecución.

## Alcance

**Entra:**

- Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_racimo_neon.sql`, donde `AAAAMMDDHHMMSS` es la versión que asigna Supabase al aplicarla con `apply_migration`.
- La migración solo hace un `insert` en `public.games`, sin borrar ningún mock.
- `sort_order` calculado como `(select coalesce(max(sort_order), -1) + 1 from public.games)`, para quedar el último de la biblioteca.
- Portada `.cover-racimo-neon` en `app/globals.css`, diseñada con `/frontend-design`.
- La portada es procedural en CSS: fondo violeta muy oscuro, una barra de techo metálica arriba, un racimo de esferas cian, magenta y amarillo en filas escalonadas colgando de ella, una línea límite roja discontinua y la silueta de un cañón cian abajo en el centro.
- Al terminar, `/juegos/racimo-neon/jugar` muestra la arena mock con guardado simulado, porque aún no hay motor en `ENGINES`.

**Fuera de alcance (para futuras specs):**

- El motor, los controles y el guardado real: van en `specs/game-jam/racimo-neon/02-motor-y-leaderboard.md`.
- Borrar o reemplazar cualquier mock (`gloton`, `ranaria`, `invasores`, `duelo-pixel`).
- Imágenes, fuentes o sonidos externos para la portada.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y tests automatizados.

## Modelo de datos

Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_racimo_neon.sql`:

```sql
insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'racimo-neon',
  'RACIMO NEÓN',
  'Junta tres esferas del mismo color antes de que baje el techo.',
  'Apunta el cañón, rebota en las paredes y engancha esferas de neón al racimo que cuelga del techo. Junta tres o más del mismo color para hacerlas estallar y deja caer todo lo que se quede sin apoyo. Cada pocos disparos el techo baja una fila: si una esfera cruza la línea roja, se acabó.',
  'PUZZLE',
  'cover-racimo-neon',
  'cyan',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
```

- Antes de aplicar, se verifica con `select id from public.games where id = 'racimo-neon';` que el id no existe.
- No hay `delete`: ningún mock se borra.
- `cat` y `color` cumplen los `check` de `public.games` (`PUZZLE` y `cyan`).
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Portada en `app/globals.css`, con la misma estructura que `.cover-culebra` (fondo en la clase y capas en `::before` y `::after`):

```css
.cover-racimo-neon {
  /* fondo violeta oscuro, barra de techo y línea límite roja */
}
.cover-racimo-neon::before {
  /* racimo de esferas con radial-gradient en filas escalonadas */
}
.cover-racimo-neon::after {
  /* cañón cian con drop-shadow */
}
```

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Verificar con `execute_sql` y `select id from public.games where id = 'racimo-neon';` que el id no existe. Verificar: la consulta devuelve 0 filas.
3. Portada: añadir `.cover-racimo-neon` en `app/globals.css` con `/frontend-design`, siguiendo la estructura de `.cover-culebra` y la descripción del alcance. Verificar: la clase se ve en un elemento de prueba y no altera otras portadas.
4. Migración: crear `supabase/migrations/AAAAMMDDHHMMSS_juego_racimo_neon.sql` con el `insert`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y con `get_advisors` de seguridad.
5. Revalidar el tag `games` (o reiniciar el servidor de desarrollo). Verificar: RACIMO NEÓN aparece el último en `/biblioteca` y `/juegos/racimo-neon/jugar` abre la arena mock.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] `public.games` tiene una fila `racimo-neon` con `title` `RACIMO NEÓN`, `cat` `PUZZLE`, `color` `cyan` y `cover` `cover-racimo-neon`.
- [x] El `sort_order` de `racimo-neon` es mayor que el de cualquier otro juego.
- [x] La biblioteca muestra RACIMO NEÓN en la última posición con la portada `.cover-racimo-neon`.
- [x] La portada muestra la barra de techo, un racimo de esferas cian, magenta y amarillo en filas escalonadas, una línea roja discontinua y un cañón cian, sin imágenes externas.
- [x] El filtro PUZZLE de la biblioteca incluye RACIMO NEÓN junto a CAÍDA LIBRE.
- [x] `/juegos/racimo-neon` muestra el título, la descripción larga y un top 10 vacío.
- [x] `/juegos/racimo-neon/jugar` muestra la arena mock y su guardado simulado.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] Los demás juegos, incluidos los mocks, siguen en la biblioteca con su portada y su orden.
- [x] `/juegos/caida-libre/jugar` sigue cargando su motor real.

## Decisiones

- **Sí:** añadir al final del catálogo con `max(sort_order) + 1`. No choca con el `unique` de `sort_order` y no reordena la biblioteca.
- **No:** reemplazar un mock. Ningún mock es un puzle de disparar esferas y el game jam solo añade juegos.
- **Sí:** spec separada para catálogo y portada. Deja un estado intermedio commiteable con la arena mock.
- **Sí:** motor TypeScript con `create`/`destroy` en la spec 02. Esta spec no adelanta código del juego.
- **No:** iframe ni `useEffect` con JS suelto. No comunican puntuación ni vidas y los listeners son difíciles de limpiar.
- **Sí:** HUD en canvas y en plataforma, definido en la spec 02.
- **Sí:** el modal de la plataforma decide el reinicio, también en la spec 02.
- **Sí:** guardado real vía `saveScore` cuando el motor esté en `ENGINES`. Hasta entonces el guardado es simulado.
- **Sí:** id `racimo-neon`, título `RACIMO NEÓN`, `PUZZLE` y `cyan`, tal como figuran en el TO DO. Es la sugerencia ya registrada y esta ejecución la fija así.
- **Sí:** color `cyan`. El otro PUZZLE del catálogo, CAÍDA LIBRE, es `magenta`, así que se distinguen en la biblioteca.
- **Sí:** portada en CSS puro con `/frontend-design`. No hay assets en `resources/` para este juego.
- **No:** usar nombres, mascotas ni arte de juegos comerciales del género. El tema admite el género, no la copia.

## Riesgos

| Riesgo                                                        | Mitigación                                                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Otro juego se añade antes y cambia el `max(sort_order)`       | El `sort_order` se calcula en la propia migración, no se fija a mano.                                                |
| Otra spec del game jam ocupa el id `racimo-neon` antes        | El catálogo no tenía `racimo-neon` al consultarlo con `select` el 2026-12-13. El paso 2 lo confirma antes de migrar. |
| La portada nueva pisa estilos de otras portadas               | Todo el CSS va bajo `.cover-racimo-neon`. Hay un criterio que revisa las demás portadas.                             |
| Muchos `radial-gradient` en la portada pesan en la biblioteca | Limitar el racimo a tres filas de esferas en un único `background` de `::before`.                                    |
| La caché de `games` no muestra la fila nueva                  | Revalidar el tag `games` o reiniciar el servidor de desarrollo (paso 5).                                             |

## Qué **no** entra en esta spec

- Motor, controles, HUD y guardado real.
- Borrar o reemplazar mocks.
- Assets externos y sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
