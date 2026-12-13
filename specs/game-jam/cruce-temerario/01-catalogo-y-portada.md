# SPEC GJ cruce-temerario 01 — CRUCE TEMERARIO: catálogo y portada

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-12
> **Objetivo:** Dar de alta CRUCE TEMERARIO en el catálogo de Supabase, al final de la biblioteca y con su portada `.cover-cruce-temerario`, todavía sin motor.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

Es el juego de cruzar carriles del jam: un erizo nocturno cruza una vía de tren, una carretera rural y un río para llegar a las madrigueras del seto. Esta spec solo lo da de alta en el catálogo. El motor llega en `specs/game-jam/cruce-temerario/02-motor-y-leaderboard.md`.

El catálogo ya tiene el mock `ranaria` (ARCADE, green) con un concepto parecido. Esta spec no lo borra: el game jam solo añade juegos al final y nunca reemplaza mocks.

## Alcance

**Entra:**

- Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_cruce_temerario.sql`, donde `AAAAMMDDHHMMSS` es la versión que asigna Supabase al aplicarla con `apply_migration`.
- La migración solo hace un `insert` en `public.games`, sin borrar ningún mock.
- `sort_order` calculado como `(select coalesce(max(sort_order), -1) + 1 from public.games)`, para quedar el último de la biblioteca.
- Portada `.cover-cruce-temerario` en `app/globals.css`, diseñada con `/frontend-design`.
- La portada es procedural en CSS: franja de asfalto con la línea discontinua amarilla, franja de río azul noche con un tronco, y la silueta redonda de un erizo con púas en ámbar.
- Al terminar, `/juegos/cruce-temerario/jugar` muestra la arena mock con guardado simulado, porque aún no hay motor en `ENGINES`.

**Fuera de alcance (para futuras specs):**

- El motor, los controles y el guardado real: van en `specs/game-jam/cruce-temerario/02-motor-y-leaderboard.md`.
- Borrar o reemplazar el mock `ranaria` u otro mock.
- Imágenes, fuentes o sonidos externos para la portada.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y tests automatizados.

## Modelo de datos

Migración `supabase/migrations/AAAAMMDDHHMMSS_juego_cruce_temerario.sql`:

```sql
insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'cruce-temerario',
  'CRUCE TEMERARIO',
  'Cruza vía, carretera y río sin acabar hecho papilla.',
  'Guía a un erizo noctámbulo desde la acera hasta las cuatro madrigueras del seto. Esquiva el tren, los tractores y las motos, y salta de tronco en tronco sin caer al agua ni quedarte en unos barriles que se hunden. Cada seto completo acelera la noche.',
  'ARCADE',
  'cover-cruce-temerario',
  'yellow',
  (select coalesce(max(sort_order), -1) + 1 from public.games)
);
```

- Antes de aplicar, se verifica con `select id from public.games where id = 'cruce-temerario';` que el id no existe.
- No hay `delete`: ningún mock se borra.
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Portada en `app/globals.css`, con la misma estructura que `.cover-culebra` (fondo en la clase y capas en `::before` y `::after`):

```css
.cover-cruce-temerario {
  /* asfalto y río en franjas horizontales */
}
.cover-cruce-temerario::before {
  /* línea discontinua amarilla y tronco */
}
.cover-cruce-temerario::after {
  /* erizo ámbar con drop-shadow */
}
```

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Verificar con `execute_sql` y `select id from public.games where id = 'cruce-temerario';` que el id no existe. Verificar: la consulta devuelve 0 filas.
3. Portada: añadir `.cover-cruce-temerario` en `app/globals.css` con `/frontend-design`, siguiendo la estructura de `.cover-culebra` y la descripción del alcance. Verificar: la clase se ve en un elemento de prueba y no altera otras portadas.
4. Migración: crear `supabase/migrations/AAAAMMDDHHMMSS_juego_cruce_temerario.sql` con el `insert`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y con `get_advisors` de seguridad.
5. Revalidar el tag `games` (o reiniciar el servidor de desarrollo). Verificar: CRUCE TEMERARIO aparece el último en `/biblioteca` y `/juegos/cruce-temerario/jugar` abre la arena mock.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] `public.games` tiene una fila `cruce-temerario` con `cat` `ARCADE`, `color` `yellow` y `cover` `cover-cruce-temerario`.
- [x] El `sort_order` de `cruce-temerario` es mayor que el de cualquier otro juego.
- [x] La biblioteca muestra CRUCE TEMERARIO en la última posición con la portada `.cover-cruce-temerario`.
- [x] La portada muestra asfalto con línea discontinua amarilla, río con tronco y un erizo ámbar, sin imágenes externas.
- [x] `/juegos/cruce-temerario` muestra el título, la descripción larga y un top 10 vacío.
- [x] `/juegos/cruce-temerario/jugar` muestra la arena mock y su guardado simulado.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] Los demás juegos, incluido el mock `ranaria`, siguen en la biblioteca con su portada y su orden.
- [x] `/juegos/rompemuros/jugar` sigue cargando su motor real.

## Decisiones

- **Sí:** añadir al final del catálogo con `max(sort_order) + 1`. No choca con el `unique` de `sort_order` y no reordena la biblioteca.
- **No:** reemplazar el mock `ranaria`. El game jam solo añade juegos y el usuario decidirá después si retira el mock.
- **Sí:** spec separada para catálogo y portada. Deja un estado intermedio commiteable con la arena mock.
- **Sí:** motor TypeScript con `create`/`destroy` en la spec 02. Esta spec no adelanta código del juego.
- **No:** iframe ni `useEffect` con JS suelto. No comunican puntuación ni vidas y los listeners son difíciles de limpiar.
- **Sí:** HUD en canvas y en plataforma, definido en la spec 02.
- **Sí:** el modal de la plataforma decide el reinicio, también en la spec 02.
- **Sí:** guardado real vía `saveScore` cuando el motor esté en `ENGINES`. Hasta entonces el guardado es simulado.
- **Sí:** color `yellow`. Distingue el juego del mock `ranaria`, que es `green`, y evoca las farolas y la línea de la carretera.
- **Sí:** portada en CSS puro con `/frontend-design`. No hay assets en `resources/` para este juego.
- **No:** usar ranas, nenúfares ni el nombre de un juego comercial. El tema admite el género, no la copia.

## Riesgos

| Riesgo                                                                     | Mitigación                                                                                                                        |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| El MCP de Supabase no respondía el 2026-12-12 al redactar la spec          | El id se comprobó contra `implemented-game.md`, el TO DO y `specs/game-jam/`. El paso 2 lo confirma con `select` antes de migrar. |
| Otro juego se añade antes y cambia el `max(sort_order)`                    | El `sort_order` se calcula en la propia migración, no se fija a mano.                                                             |
| Dos juegos de cruzar carriles conviven en la biblioteca (`ranaria` y este) | Título, color y portada distintos. Retirar `ranaria` queda para una spec propia.                                                  |
| La portada nueva pisa estilos de otras portadas                            | Todo el CSS va bajo `.cover-cruce-temerario`. Hay un criterio que revisa las demás portadas.                                      |
| La caché de `games` no muestra la fila nueva                               | Revalidar el tag `games` o reiniciar el servidor de desarrollo (paso 5).                                                          |

## Qué **no** entra en esta spec

- Motor, controles, HUD y guardado real.
- Borrar o reemplazar mocks.
- Assets externos y sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
