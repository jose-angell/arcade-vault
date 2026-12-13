# SPEC GJ duelo-de-orillas 01 — DUELO DE ORILLAS: catálogo y portada

> **Estado:** borrador
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-12
> **Objetivo:** Dar de alta DUELO DE ORILLAS en el catálogo de Supabase, al final de la biblioteca y con su portada `.cover-duelo-de-orillas`, todavía sin motor.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

Es la variación competitiva del jam: dos gelatinas, tú y una CPU, cruzan el mismo campo en sentidos opuestos y gana la ronda quien complete antes tres cruces. Esta spec solo lo da de alta en el catálogo. El motor llega en `specs/game-jam/duelo-de-orillas/02-motor-y-leaderboard.md`.

## Alcance

**Entra:**

- Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_de_orillas.sql`, donde `AAAAMMDDHHMMSS` es la versión que asigna Supabase al aplicarla con `apply_migration`.
- La migración solo hace un `insert` en `public.games`, sin borrar ningún mock.
- `sort_order` calculado como `(select coalesce(max(sort_order), -1) + 1 from public.games)`, para quedar el último de la biblioteca.
- Portada `.cover-duelo-de-orillas` en `app/globals.css`, diseñada con `/frontend-design`.
- La portada es procedural en CSS: franja de río magenta oscuro entre dos franjas de asfalto, una gelatina cyan abajo y una gelatina magenta arriba, enfrentadas en diagonal y con brillo neón.
- Al terminar, `/juegos/duelo-de-orillas/jugar` muestra la arena mock con guardado simulado, porque aún no hay motor en `ENGINES`.

**Fuera de alcance (para futuras specs):**

- El motor, la CPU, los controles y el guardado real: van en `specs/game-jam/duelo-de-orillas/02-motor-y-leaderboard.md`.
- Borrar o reemplazar mocks, incluido `duelo-pixel`.
- Imágenes, fuentes o sonidos externos para la portada.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y tests automatizados.

## Modelo de datos

Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_de_orillas.sql`:

```sql
insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'duelo-de-orillas',
  'DUELO DE ORILLAS',
  'Tú contra la CPU: cruza el campo antes que ella sin quedar hecho papilla.',
  'Dos gelatinas salen de orillas opuestas y cruzan el mismo campo de carreteras y río. Cada llegada a la orilla contraria es un cruce, y gana la ronda quien complete tres. Pierdes una vida por cada ronda que gane la CPU, que se vuelve más rápida y más fina en cada ronda.',
  'VERSUS',
  'cover-duelo-de-orillas',
  'magenta',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
```

- Antes de aplicar, se verifica con `select id from public.games where id = 'duelo-de-orillas';` que el id no existe.
- No hay `delete`: ningún mock se borra.
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Portada en `app/globals.css`, con la misma estructura que `.cover-culebra`:

```css
.cover-duelo-de-orillas {
  /* asfalto, río magenta oscuro y asfalto en franjas */
}
.cover-duelo-de-orillas::before {
  /* gelatina cyan abajo a la izquierda */
}
.cover-duelo-de-orillas::after {
  /* gelatina magenta arriba a la derecha */
}
```

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Verificar con `execute_sql` y `select id from public.games where id = 'duelo-de-orillas';` que el id no existe. Verificar: la consulta devuelve 0 filas.
3. Portada: añadir `.cover-duelo-de-orillas` en `app/globals.css` con `/frontend-design`, siguiendo la estructura de `.cover-culebra` y la descripción del alcance. Verificar: la clase se ve en un elemento de prueba y no altera otras portadas.
4. Migración: crear `supabase/migrations/AAAAMMDDHHMMSS_juego_duelo_de_orillas.sql` con el `insert`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y con `get_advisors` de seguridad.
5. Revalidar el tag `games` (o reiniciar el servidor de desarrollo). Verificar: DUELO DE ORILLAS aparece el último en `/biblioteca` y `/juegos/duelo-de-orillas/jugar` abre la arena mock.

## Criterios de aceptación

- [ ] `npm run build` y `npm run lint` terminan sin errores.
- [ ] `public.games` tiene una fila `duelo-de-orillas` con `cat` `VERSUS`, `color` `magenta` y `cover` `cover-duelo-de-orillas`.
- [ ] El `sort_order` de `duelo-de-orillas` es mayor que el de cualquier otro juego.
- [ ] La biblioteca muestra DUELO DE ORILLAS en la última posición con la portada `.cover-duelo-de-orillas`.
- [ ] La portada muestra dos franjas de asfalto, un río y dos gelatinas (cyan y magenta), sin imágenes externas.
- [ ] El filtro VERSUS de la biblioteca incluye DUELO DE ORILLAS.
- [ ] `/juegos/duelo-de-orillas` muestra el título, la descripción larga y un top 10 vacío.
- [ ] `/juegos/duelo-de-orillas/jugar` muestra la arena mock y su guardado simulado.
- [ ] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [ ] Los demás juegos, incluido el mock `duelo-pixel`, siguen en la biblioteca con su portada y su orden.
- [ ] `/juegos/culebra/jugar` sigue cargando su motor real.

## Decisiones

- **Sí:** añadir al final del catálogo con `max(sort_order) + 1`. No choca con el `unique` de `sort_order` y no reordena la biblioteca.
- **No:** reemplazar un mock. El game jam solo añade juegos.
- **Sí:** spec separada para catálogo y portada. Deja un estado intermedio commiteable con la arena mock.
- **Sí:** motor TypeScript con `create`/`destroy` en la spec 02. Esta spec no adelanta código del juego.
- **No:** iframe ni `useEffect` con JS suelto. No comunican puntuación ni vidas y los listeners son difíciles de limpiar.
- **Sí:** HUD en canvas y en plataforma, definido en la spec 02.
- **Sí:** el modal de la plataforma decide el reinicio, también en la spec 02.
- **Sí:** guardado real vía `saveScore` cuando el motor esté en `ENGINES`. Hasta entonces el guardado es simulado.
- **Sí:** categoría `VERSUS` y color `magenta`. Lo separa de los otros dos juegos del jam (ARCADE yellow y PUZZLE cyan).
- **Sí:** gelatinas como protagonistas. Encajan con el «sin convertirte en papilla» del tema y se dibujan con dos formas simples.

## Riesgos

| Riesgo                                                            | Mitigación                                                                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| El MCP de Supabase no respondía el 2026-12-12 al redactar la spec | El id se comprobó contra `implemented-game.md`, el TO DO y `specs/game-jam/`. El paso 2 lo confirma con `select` antes de migrar. |
| Otro juego se añade antes y cambia el `max(sort_order)`           | El `sort_order` se calcula en la propia migración, no se fija a mano.                                                             |
| Confusión con el mock `duelo-pixel` por el prefijo «duelo»        | Título, portada y descripción distintos. Los ids no colisionan.                                                                   |
| La portada nueva pisa estilos de otras portadas                   | Todo el CSS va bajo `.cover-duelo-de-orillas`. Hay un criterio que revisa las demás portadas.                                     |
| La caché de `games` no muestra la fila nueva                      | Revalidar el tag `games` o reiniciar el servidor de desarrollo (paso 5).                                                          |

## Qué **no** entra en esta spec

- Motor, CPU, controles, HUD y guardado real.
- Borrar o reemplazar mocks.
- Assets externos y sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
