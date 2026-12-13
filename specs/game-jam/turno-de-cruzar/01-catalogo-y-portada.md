# SPEC GJ turno-de-cruzar 01 — TURNO DE CRUZAR: catálogo y portada

> **Estado:** borrador
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-12
> **Objetivo:** Dar de alta TURNO DE CRUZAR en el catálogo de Supabase, al final de la biblioteca y con su portada `.cover-turno-de-cruzar`, todavía sin motor.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

Es la variación de puzle del jam: un caracol cruza carriles por turnos, y el tráfico solo avanza cuando él actúa. Esta spec solo lo da de alta en el catálogo. El motor llega en `specs/game-jam/turno-de-cruzar/02-motor-y-leaderboard.md`.

## Alcance

**Entra:**

- Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_turno_de_cruzar.sql`, donde `AAAAMMDDHHMMSS` es la versión que asigna Supabase al aplicarla con `apply_migration`.
- La migración solo hace un `insert` en `public.games`, sin borrar ningún mock.
- `sort_order` calculado como `(select coalesce(max(sort_order), -1) + 1 from public.games)`, para quedar el último de la biblioteca.
- Portada `.cover-turno-de-cruzar` en `app/globals.css`, diseñada con `/frontend-design`.
- La portada es procedural en CSS, con estética de plano técnico: cuadrícula cyan fina sobre azul marino, tres fichas rectangulares de vehículo con flechas de sentido y la espiral de un caracol en la casilla inferior.
- Al terminar, `/juegos/turno-de-cruzar/jugar` muestra la arena mock con guardado simulado, porque aún no hay motor en `ENGINES`.

**Fuera de alcance (para futuras specs):**

- El motor, los controles y el guardado real: van en `specs/game-jam/turno-de-cruzar/02-motor-y-leaderboard.md`.
- Borrar o reemplazar mocks.
- Imágenes, fuentes o sonidos externos para la portada.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y tests automatizados.

## Modelo de datos

Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_turno_de_cruzar.sql`:

```sql
insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'turno-de-cruzar',
  'TURNO DE CRUZAR',
  'El tráfico solo avanza cuando tú mueves. Cruza en el mínimo de turnos.',
  'Un caracol tiene que cruzar carreteras y ríos sobre un tablero cuadriculado. Cada paso o cada espera es un turno, y en cada turno los coches y los troncos avanzan una casilla. Cruza con los turnos justos para cobrar el bonus perfecto y no acabes aplastado ni en el agua.',
  'PUZZLE',
  'cover-turno-de-cruzar',
  'cyan',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
```

- Antes de aplicar, se verifica con `select id from public.games where id = 'turno-de-cruzar';` que el id no existe.
- No hay `delete`: ningún mock se borra.
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Portada en `app/globals.css`, con la misma estructura que `.cover-culebra`:

```css
.cover-turno-de-cruzar {
  /* cuadrícula cyan sobre azul marino */
}
.cover-turno-de-cruzar::before {
  /* fichas de vehículo con flechas */
}
.cover-turno-de-cruzar::after {
  /* espiral del caracol con drop-shadow cyan */
}
```

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Verificar con `execute_sql` y `select id from public.games where id = 'turno-de-cruzar';` que el id no existe. Verificar: la consulta devuelve 0 filas.
3. Portada: añadir `.cover-turno-de-cruzar` en `app/globals.css` con `/frontend-design`, siguiendo la estructura de `.cover-culebra` y la descripción del alcance. Verificar: la clase se ve en un elemento de prueba y no altera otras portadas.
4. Migración: crear `supabase/migrations/AAAAMMDDHHMMSS_juego_turno_de_cruzar.sql` con el `insert`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y con `get_advisors` de seguridad.
5. Revalidar el tag `games` (o reiniciar el servidor de desarrollo). Verificar: TURNO DE CRUZAR aparece el último en `/biblioteca` y `/juegos/turno-de-cruzar/jugar` abre la arena mock.

## Criterios de aceptación

- [ ] `npm run build` y `npm run lint` terminan sin errores.
- [ ] `public.games` tiene una fila `turno-de-cruzar` con `cat` `PUZZLE`, `color` `cyan` y `cover` `cover-turno-de-cruzar`.
- [ ] El `sort_order` de `turno-de-cruzar` es mayor que el de cualquier otro juego.
- [ ] La biblioteca muestra TURNO DE CRUZAR en la última posición con la portada `.cover-turno-de-cruzar`.
- [ ] La portada muestra una cuadrícula cyan, fichas de vehículo con flechas y un caracol, sin imágenes externas.
- [ ] El filtro PUZZLE de la biblioteca incluye TURNO DE CRUZAR.
- [ ] `/juegos/turno-de-cruzar` muestra el título, la descripción larga y un top 10 vacío.
- [ ] `/juegos/turno-de-cruzar/jugar` muestra la arena mock y su guardado simulado.
- [ ] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [ ] Los demás juegos siguen en la biblioteca con su portada y su orden.
- [ ] `/juegos/caida-libre/jugar` sigue cargando su motor real.

## Decisiones

- **Sí:** añadir al final del catálogo con `max(sort_order) + 1`. No choca con el `unique` de `sort_order` y no reordena la biblioteca.
- **No:** reemplazar un mock. El game jam solo añade juegos.
- **Sí:** spec separada para catálogo y portada. Deja un estado intermedio commiteable con la arena mock.
- **Sí:** motor TypeScript con `create`/`destroy` en la spec 02. Esta spec no adelanta código del juego.
- **No:** iframe ni `useEffect` con JS suelto. No comunican puntuación ni vidas y los listeners son difíciles de limpiar.
- **Sí:** HUD en canvas y en plataforma, definido en la spec 02.
- **Sí:** el modal de la plataforma decide el reinicio, también en la spec 02.
- **Sí:** guardado real vía `saveScore` cuando el motor esté en `ENGINES`. Hasta entonces el guardado es simulado.
- **Sí:** categoría `PUZZLE` y color `cyan`. Lo separa del juego de acción del jam (`cruce-temerario`, ARCADE, yellow) y del duelo (`duelo-de-orillas`, VERSUS, magenta).
- **Sí:** estética de plano técnico. Refuerza que es un puzle de cálculo y no de reflejos.

## Riesgos

| Riesgo                                                            | Mitigación                                                                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| El MCP de Supabase no respondía el 2026-12-12 al redactar la spec | El id se comprobó contra `implemented-game.md`, el TO DO y `specs/game-jam/`. El paso 2 lo confirma con `select` antes de migrar. |
| Otro juego se añade antes y cambia el `max(sort_order)`           | El `sort_order` se calcula en la propia migración, no se fija a mano.                                                             |
| La portada nueva pisa estilos de otras portadas                   | Todo el CSS va bajo `.cover-turno-de-cruzar`. Hay un criterio que revisa las demás portadas.                                      |
| La caché de `games` no muestra la fila nueva                      | Revalidar el tag `games` o reiniciar el servidor de desarrollo (paso 5).                                                          |

## Qué **no** entra en esta spec

- Motor, controles, HUD y guardado real.
- Borrar o reemplazar mocks.
- Assets externos y sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
