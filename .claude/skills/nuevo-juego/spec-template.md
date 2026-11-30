<!-- Borra este comentario al rellenar la plantilla. La forma y la calidad del documento las manda `.claude/skills/spec/template.md` (skill /spec). Esta plantilla solo añade el contenido fijo de los juegos. -->

# SPEC NN — Juego <NOMBRE> jugable con leaderboard

> **Estado:** borrador
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** <YYYY-MM-DD>
> **Objetivo:** <Una frase: portar/crear <NOMBRE> como motor TypeScript en el CRT de `/juegos/<id>/jugar`, con HUD real y leaderboard en Supabase.>

## Por qué existe

<Opcional: omite esta sección si no se rompe ningún patrón. Úsala, por ejemplo, si se amplía el contrato `EngineStats` o el juego no encaja en el lienzo 4:3. Explica el porqué, no el qué.>

## Alcance

**Entra:**

- Motor `create<Nombre>Game` en `lib/engines/<id>.ts`, sin globales, <con las mismas mecánicas, constantes y aspecto que `resources/<carpeta>/game.js` | con las mecánicas descritas abajo>.
- Registro en `ENGINES` (`lib/engines/index.ts`) con sus `controls` para la leyenda y la botonera táctil.
- Migración `supabase/migrations/<version>_juego_<id>.sql`: nueva fila en `games` y borrado del mock `<mock>`.
- Portada `.cover-<id>` en `app/globals.css` y borrado de `.cover-<mock>`.
- Mapeo a `EngineStats`: <score = …, lives = …, level = …>.
- <Mecánicas específicas, una por línea.>
- <Assets en `public/games/<id>/`, si los hay.>

**Fuera de alcance (para futuras specs):**

- <Lo que el original hace y no se porta.>
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, auth y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Entrada nueva en `games` (migración), heredando el `sort_order` de `<mock>`:

```sql
delete from public.games where id = '<mock>';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values ('<id>', '<TITULO>', '<short>', '<long>', '<CAT>', 'cover-<id>', '<color>', <sort_order>);
```

- El `delete` va antes del `insert` por el `unique` de `sort_order`.
- Antes de aplicar, verificar con `select` que `<mock>` no tiene filas en `scores` (FK sin cascada).
- Esquema sin cambios: no hay que regenerar `database.types.ts`.

Registro:

```ts
// lib/engines/index.ts
<id>: {
  create: create<Nombre>Game,
  controls: [
    { label: "…", code: "…", legend: "…" },
  ],
},
```

Contrato del motor (`lib/engines/types.ts`, sin cambios): `pause`, `resume`, `restart`, `end`, `setKey`, `destroy`, y callbacks `onStats` y `onGameOver`.

Convenciones del motor:

- Lienzo lógico 800×600, <letterbox | campo reescalado>.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia algún valor; `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y vacía `justPressed`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`.
- `preventDefault` en las teclas de juego mientras se juega.
- Overlay en game over: `GAME OVER` / `PUNTAJE: N`, sin reinicio por tecla.
- `destroy` cancela el rAF y quita todos los listeners (y audio, si lo hay).
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Migración: crear `supabase/migrations/<version>_juego_<id>.sql`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Verificar con `list_migrations` y `get_advisors`.
3. Portada: crear `.cover-<id>` y borrar `.cover-<mock>` en `app/globals.css` (usar `/frontend-design`). Verificar: la biblioteca muestra el juego con su portada.
4. Motor: crear `lib/engines/<id>.ts` cumpliendo el contrato. <Port fiel de `game.js`: instancia aislada, sin globales, clases cerradas sobre el `ctx`.>
5. Registrar el motor en `lib/engines/index.ts`. Verificar: `/juegos/<id>/jugar` monta el canvas y el HUD de la plataforma se actualiza.
6. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) para ver la fila nueva. Verificar: guardar una puntuación y ver la fila en el salón y en `/juegos/<id>`.

## Criterios de aceptación

- [ ] `npm run build` y `npm run lint` terminan sin errores.
- [ ] La biblioteca muestra <TITULO> con portada `.cover-<id>` y ya no existe <MOCK>. `/juegos/<mock>` da 404.
- [ ] En `/juegos/<id>/jugar` el CRT muestra el juego en canvas <con el mismo aspecto y mecánicas que `resources/<carpeta>`>.
- [ ] <Criterio de mecánica 1, verificable.>
- [ ] <Criterio de mecánica 2, verificable.>
- [ ] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [ ] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas.
- [ ] Al terminar la partida, el canvas dibuja GAME OVER y se abre el modal con la misma puntuación final.
- [ ] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [ ] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [ ] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [ ] JUGAR DE NUEVO empieza una partida desde cero.
- [ ] Escribir en el input de iniciales del modal no afecta al juego.
- [ ] Las teclas del juego no hacen scroll de la página.
- [ ] Con emulación táctil aparece la botonera y funciona; en escritorio no aparece. La leyenda se ve bajo el CRT.
- [ ] Al salir y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [ ] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_, y la fila aparece en el salón y en `/juegos/<id>` sin reiniciar el servidor.
- [ ] Tras guardar, el récord y las partidas del juego en la tarjeta y el detalle reflejan la nueva fila.
- [ ] Los demás juegos mock (p. ej. `/juegos/caida/jugar`) siguen con la arena mock y guardado simulado.
- [ ] La consola no muestra errores de hidratación en `/juegos/<id>/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners, y se comunica con la plataforma.
- **No:** iframe con el HTML original. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** reemplazar el mock `<mock>` con un id propio. Evita dos juegos equivalentes en la biblioteca.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.
- **Sí:** aspecto original, sin recolorear con el neón de la plataforma.
- <Decisiones propias de este juego, con una frase de justificación.>

## Riesgos

| Riesgo                                                                           | Mitigación                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners                  | `destroy()` cancela el rAF y quita todos los listeners. Hay un criterio de aceptación.                  |
| `onStats` en cada frame provoca re-render a 60 fps                               | Emitir solo cuando cambia score, lives o level.                                                         |
| Las teclas del juego interfieren con el input del modal                          | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over.                     |
| `dt` gigante al volver de una pestaña oculta                                     | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`.                                         |
| Borrar `<mock>` rompe referencias o falla por FK si tiene puntuaciones           | Verificar con `grep` y con un `select` en `scores` antes de aplicar la migración. <Resultado del grep.> |
| <Riesgo propio, p. ej. proporción del original distinta de 4:3 o assets pesados> | <Mitigación.>                                                                                           |

## Qué **no** entra en esta spec

- <Lo no portado del original.>
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
