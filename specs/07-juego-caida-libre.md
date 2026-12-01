# SPEC 07 — Juego CAÍDA LIBRE jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-11-30
> **Objetivo:** Portar `resources/03-tetris` a un motor TypeScript que se monta en el CRT de `/juegos/caida-libre/jugar`, alimenta el HUD de la plataforma y guarda puntuaciones reales en el leaderboard de Supabase.

## Alcance

**Entra:**

- Motor `createCaidaLibreGame` en `lib/engines/caida-libre.ts`, sin globales, con las mismas mecánicas, constantes y aspecto que `resources/03-tetris/game.js`.
- Las 8 piezas del original, incluida la «tuerca» (anillo hueco 3×3 gris), con la misma probabilidad cada una.
- Rotación horaria con kicks `[0, -1, 1, -2, 2]`, pieza fantasma al 20 %, vista previa de la siguiente pieza, bajada suave y caída instantánea.
- Autorepeat en el motor para mover y bajar, igual en teclado y en botonera táctil.
- Lienzo lógico 800×600: tablero 300×600 a escala 1:1 y panel dibujado en el canvas con SCORE, LINES, LEVEL y NEXT.
- Mapeo a `EngineStats`: `score` real (con tope), `lives` fijo en 1 y `level` real. LINES solo se ve en el panel del canvas.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ◀ ▶ ↻ ▼ CAÍDA.
- Migración `supabase/migrations/<versión asignada por Supabase>_juego_caida_libre.sql`: borra la fila `caida` e inserta `caida-libre` con el `sort_order` 2.
- Portada `.cover-caida-libre` en `app/globals.css` y borrado de `.cover-tetro`.

**Fuera de alcance (para futuras specs):**

- El botón de tema claro/oscuro del original y su clave `tetris-theme` en `localStorage`. Se usa siempre el tema oscuro.
- El botón Reiniciar del overlay. Lo sustituye JUGAR DE NUEVO del modal de la plataforma.
- El overlay PAUSA dibujado en el canvas. La pausa la muestra la plataforma (EN PAUSA).
- Sonido, animación de limpieza de líneas y modos de juego nuevos.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Migración (herencia del `sort_order` del mock `caida`, que tiene 0 puntuaciones):

```sql
delete from public.games where id = 'caida';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'caida-libre',
  'CAÍDA LIBRE',
  'Encaja las piezas antes de que el techo te aplaste.',
  'Piezas geométricas descienden desde la oscuridad, y entre ellas una tuerca hueca. Rótalas, encástralas y limpia líneas para sobrevivir. La velocidad aumenta sin piedad cada 10 líneas.',
  'PUZZLE',
  'cover-caida-libre',
  'magenta',
  2
);
```

- El `delete` va antes del `insert` por el `unique` de `sort_order`.
- Antes de aplicar, se verifica con `select` que `caida` tiene 0 filas en `scores` (la FK no tiene cascada).
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"caida-libre": {
  create: createCaidaLibreGame,
  controls: [
    { label: "◀", code: "ArrowLeft", legend: "←" },
    { label: "▶", code: "ArrowRight", legend: "→ MOVER" },
    { label: "↻", code: "ArrowUp", legend: "↑ ROTAR" },
    { label: "▼", code: "ArrowDown", legend: "↓ BAJAR" },
    { label: "CAÍDA", code: "Space", legend: "ESPACIO CAÍDA" },
  ],
},
```

La leyenda bajo el CRT resulta `← → MOVER · ↑ ROTAR · ↓ BAJAR · ESPACIO CAÍDA · P PAUSA` (`controlsLegend` añade `P PAUSA`).

Constantes que se portan sin cambios desde `game.js`:

- `COLS = 10`, `ROWS = 20`, `BLOCK = 30`.
- `LINE_SCORES = [0, 100, 300, 500, 800]`, multiplicado por el nivel.
- Bajada suave: +1 punto por fila. Caída instantánea: +2 puntos por celda recorrida.
- Nivel: `floor(lines / 10) + 1`.
- Intervalo de caída: `max(100, 1000 - (level - 1) * 90)` ms.
- Paleta de 8 colores y las 8 matrices de piezas.

Convenciones del motor:

- Lienzo lógico 800×600. El tablero se dibuja en `x = 150` y el panel en `x = 480`, con el panel de 170 px de ancho. Sin escalado ni letterbox: el contenido ocupa 650 px de 800 y queda centrado.
- Colores del original: fondo `#0f0f17`, tablero `#1a1a25`, borde `#2a2a3a`, rejilla `#22222e` y etiquetas `#555570`.
- Autorepeat de ◀ ▶ ▼: primera acción al pulsar, repetición a los 170 ms y luego cada 50 ms. Rotar y caída actúan una sola vez por pulsación. Se ignora `e.repeat`.
- `X` rota igual que ↑, solo con teclado.
- `score` se limita con `Math.min(score, 10_000_000)`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `onGameOver` se llama una sola vez.
- El game over ocurre cuando la pieza recién generada colisiona. El canvas dibuja `GAME OVER` / `PUNTAJE: N`, sin reinicio por tecla.
- En pausa o game over no procesa entrada y vacía `justPressed`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`.
- `preventDefault` en ← → ↑ ↓ y Espacio mientras se juega.
- `destroy` cancela el rAF y quita todos los listeners y temporizadores.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Portada: añadir `.cover-caida-libre` en `app/globals.css` con `/frontend-design`, reutilizando el estilo de `.cover-tetro` en magenta. Verificar: la clase se ve en un elemento de prueba en la biblioteca.
3. Migración: crear `supabase/migrations/<versión asignada por Supabase>_juego_caida_libre.sql`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Borrar `.cover-tetro` de `app/globals.css`. Verificar con `list_migrations`, `get_advisors` y la biblioteca: aparece CAÍDA LIBRE en la posición 2 con su portada y ya no existe CAÍDA.
4. Esqueleto del motor: crear `lib/engines/caida-libre.ts` con tablero, piezas, colisión, rotación, caída por intervalo y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/caida-libre/jugar` muestra el tablero y las piezas caen.
5. Entrada: teclado, `setKey` y autorepeat de ◀ ▶ ▼, rotar con ↑ y `X`, caída con Espacio, y los filtros de `input`/`textarea` y `preventDefault`. Verificar: se mueve y rota con teclado y con la botonera táctil emulada.
6. Líneas y puntuación: limpieza de líneas, nivel, velocidad, tope del score y `onStats`. Verificar: el HUD de la plataforma sube con las líneas y el nivel pasa a 02 tras 10 líneas.
7. Aspecto: pieza fantasma, panel con SCORE, LINES, LEVEL y NEXT, y GAME OVER con `onGameOver`. Verificar: se abre el modal con la misma puntuación final.
8. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/caida-libre`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] La biblioteca muestra CAÍDA LIBRE en segunda posición con portada `.cover-caida-libre`, y ya no existe CAÍDA. `/juegos/caida` da 404.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] En `/juegos/caida-libre/jugar` el CRT muestra el juego en canvas con el mismo aspecto y mecánicas que `resources/03-tetris`.
- [x] El tablero tiene 10 columnas por 20 filas y aparecen las 8 piezas, incluida la tuerca hueca gris.
- [x] ↑ y `X` rotan la pieza en sentido horario y la pieza se desplaza hasta 2 columnas si choca con la pared.
- [x] Mantener ◀, ▶ o ▼ mueve la pieza una vez al pulsar, empieza a repetir a los 170 ms y sigue cada 50 ms, tanto con teclado como con la botonera táctil.
- [x] Espacio deja caer la pieza al instante y suma 2 puntos por celda recorrida. ▼ suma 1 punto por fila.
- [x] La pieza fantasma se dibuja al 20 % en la posición final de la pieza actual.
- [x] Limpiar 1, 2, 3 y 4 líneas suma 100, 300, 500 y 800 puntos multiplicados por el nivel.
- [x] El nivel sube cada 10 líneas y el intervalo de caída sigue `max(100, 1000 - (level - 1) * 90)` ms.
- [x] El panel del canvas muestra SCORE, LINES, LEVEL y NEXT, y NEXT coincide con la pieza que aparece a continuación.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El HUD de la plataforma muestra Puntuación igual al SCORE del canvas, Vidas `♥` y Nivel con dos dígitos (`01`).
- [x] Al colisionar la pieza recién generada, el canvas dibuja GAME OVER y se abre el modal con la misma puntuación final.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, 0 líneas y nivel 01.
- [x] Escribir en el input de iniciales del modal no mueve ni rota la pieza.
- [x] Las flechas y Espacio no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ◀ ▶ ↻ ▼ CAÍDA y funciona. En escritorio no aparece. La leyenda se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/caida-libre` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de CAÍDA LIBRE en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los demás juegos mock (p. ej. `/juegos/serpentina/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/caida-libre/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe con el HTML original. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** reemplazar el mock `caida` con el id propio `caida-libre`. Evita dos juegos de bloques en la biblioteca y el mock no tiene puntuaciones que migrar.
- **No:** reutilizar el id `caida`. El motor registrado debe tener un id propio, como se hizo con `rocas` y `asteroides`.
- **Sí:** `lives = 1` fijo. Tetris no tiene vidas y así no se toca el contrato `EngineStats`.
- **No:** ampliar `EngineStats` con `lines`. Obligaría a cambiar `types.ts` y `GamePlayer` por un dato que el panel del canvas ya muestra.
- **Sí:** tablero 300×600 a escala 1:1 con panel en el canvas. Cabe en la altura de 600 px sin escalar y reproduce el `index.html` original.
- **Sí:** portar la tuerca. Es la pieza propia de este original.
- **Sí:** autorepeat en el motor. La botonera táctil no tiene autorepeat del sistema y así teclado y táctil se comportan igual.
- **Sí:** tope `Math.min(score, 10_000_000)`. Garantiza el rango del CHECK de `scores` y de `saveScore`.
- **No:** tema claro/oscuro. La plataforma tiene su propio tema y el toggle del original no encaja en el CRT.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                                          | Mitigación                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF, listeners o temporizadores | `destroy()` cancela el rAF y quita todos los listeners y temporizadores. Hay un criterio de aceptación.                                                    |
| `onStats` en cada frame provoca re-render a 60 fps                              | Emitir solo cuando cambia score, lives o level.                                                                                                            |
| Las teclas del juego interfieren con el input del modal                         | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over.                                                                        |
| `dt` gigante al volver de una pestaña oculta                                    | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`.                                                                                            |
| El autorepeat queda activo al pausar o terminar con una tecla pulsada           | Al pausar, terminar o destruir se vacían `keys` y `justPressed` y se cancelan los temporizadores de repetición.                                            |
| Borrar `caida` rompe referencias o falla por FK                                 | Fuera de las specs ya implementadas, `caida` y `cover-tetro` solo aparecen en la migración seed y en `app/globals.css`. `caida` tiene 0 filas en `scores`. |
| El tablero ocupa 650 de 800 px y puede verse descentrado                        | Tablero en `x = 150` y panel en `x = 480`. Se ajustan los márgenes al ver el resultado en el CRT.                                                          |

## Qué **no** entra en esta spec

- Tema claro/oscuro, botón Reiniciar y overlay PAUSA del original.
- Sonido, animación de limpieza de líneas y modos nuevos.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
