# SPEC 08 — Juego ROMPEMUROS jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-01
> **Objetivo:** Portar `resources/04-arkanoid` a un motor TypeScript que se monta en el CRT de `/juegos/rompemuros/jugar`, alimenta el HUD de la plataforma y guarda puntuaciones reales en el leaderboard de Supabase.

## Alcance

**Entra:**

- Motor `createRompemurosGame` en `lib/engines/rompemuros.ts`, sin globales, con las mismas mecánicas, constantes y aspecto que `resources/04-arkanoid/game.js`.
- Datos del juego en `lib/engines/rompemuros-data.ts`: `LEVELS` (los 5 patrones de `levels.js`), `SPRITES`, `EXPLOSION_FRAMES` y `EXPLOSION_DURATION` de `assets/spritesheet.js`.
- Los 5 niveles con sus multiplicadores de velocidad 1.00, 1.10, 1.21, 1.33 y 1.46.
- Animación de explosión de 4 frames y 150 ms al romper un bloque.
- Sonidos `ball-bounce.mp3` al rebotar en paredes y paleta, y `break-sound.mp3` al romper un bloque.
- Control con ← →, con `setKey` y con el ratón sobre el canvas.
- Al completar el nivel 5 la partida termina con victoria.
- Mapeo a `EngineStats`: `score` = 10 por bloque, `lives` = vidas reales (empieza en 3), `level` = nivel actual (1..5).
- Assets en `public/games/rompemuros/`: `spritesheet-breakout.png`, `ball-bounce.mp3` y `break-sound.mp3` (sin los `.DS_Store`).
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ◀ ▶.
- Migración `supabase/migrations/<versión asignada por Supabase>_juego_rompemuros.sql`: borra la fila `bloque-buster` e inserta `rompemuros` con el `sort_order` 1.
- Portada `.cover-rompemuros` en `app/globals.css` y borrado de `.cover-bricks`.

**Fuera de alcance (para futuras specs):**

- El overlay PAUSA del original con los botones 1–5 para saltar de nivel. La pausa la muestra la plataforma, y saltar de nivel falsearía el leaderboard.
- La pausa con P/Escape dentro del motor. Ya la gestiona `GamePlayer`.
- Control táctil arrastrando sobre el canvas. La botonera ◀ ▶ cubre el táctil.
- Niveles nuevos, power-ups, bloques resistentes y ciclo infinito tras el nivel 5.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Migración (hereda el `sort_order` del mock `bloque-buster`, que tiene 0 puntuaciones):

```sql
delete from public.games where id = 'bloque-buster';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'rompemuros',
  'ROMPEMUROS',
  'Rebota la pelota y pulveriza cinco muros de neón.',
  'Desliza la paleta y devuelve la pelota contra muros de bloques de colores. Cada uno de los cinco niveles dibuja un patrón distinto y acelera la pelota un 10 %. Tienes tres vidas para derribarlos todos.',
  'ARCADE',
  'cover-rompemuros',
  'cyan',
  1
);
```

- El `delete` va antes del `insert` por el `unique` de `sort_order`.
- Antes de aplicar, se verifica con `select` que `bloque-buster` tiene 0 filas en `scores` (la FK no tiene cascada).
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
rompemuros: {
  create: createRompemurosGame,
  controls: [
    { label: "◀", code: "ArrowLeft", legend: "← → / RATÓN" },
    { label: "▶", code: "ArrowRight", legend: "MOVER" },
  ],
},
```

La leyenda bajo el CRT queda `← → / RATÓN · MOVER · P PAUSA`. `controlsLegend` añade `P PAUSA`.

Constantes que se portan sin cambios desde `game.js`:

- `PADDLE_SPEED = 400` px/s. Paleta `{ y: 560, w: 81, h: 14 }`. Pelota de 16×16.
- `BASE_BALL_VX = 200`, `BASE_BALL_VY = -300`, multiplicadas por `LEVELS[n].speed`.
- Bloques de 64×24 en una rejilla de 10×6, con origen en `x = 80` e `y = 80`.
- Rebote en la paleta si `vy > 0` y el borde inferior de la pelota está entre `paddle.y` y `paddle.y + paddle.h + 8`. Solo invierte `vy`, sin ángulo.
- Colisión AABB con como máximo un bloque por frame, que invierte `vy`.
- Al perder la pelota (`y > 600`) se resta una vida y la pelota sale de nuevo desde la paleta con la velocidad del nivel.
- Al vaciar un nivel se carga el siguiente y la pelota se recoloca sobre la paleta.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes 800×600 y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- El spritesheet se carga con `new Image()` desde `/games/rompemuros/spritesheet-breakout.png`. Hasta que carga solo se dibuja el fondo negro, y `destroy` anula `onload`.
- El ratón se escucha con `mousemove` en el canvas y se mapea a la X lógica con `(clientX - rect.left) * 800 / rect.width`. Se ignora en pausa o en game over.
- El sonido usa `cloneNode().play()` como el original, con las copias activas guardadas en un `Set`. `pause` y `destroy` pausan y vacían el `Set`. Las promesas rechazadas de `play()` se ignoran.
- HUD del canvas igual que el original: `Score: N` a la izquierda, `Nivel: N` en el centro y una pelota por vida a la derecha.
- Overlays finales en monospace sobre fondo `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N` al perder y `¡COMPLETASTE EL JUEGO!` / `PUNTAJE: N` al ganar. El de victoria usa una fuente más pequeña para caber en 800 px.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `onGameOver` una sola vez, tanto al perder como al ganar.
- En pausa o game over no procesa entrada y vacía las teclas.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`.
- `preventDefault` en ← → mientras se juega.
- Sin reinicio por tecla.
- `destroy` cancela el rAF, quita los listeners de teclado y de ratón y detiene el audio.
- Puntuación entera, como máximo 2.080 (208 bloques), dentro de 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Assets: copiar `spritesheet-breakout.png`, `ball-bounce.mp3` y `break-sound.mp3` de `resources/04-arkanoid/assets/` a `public/games/rompemuros/`. Verificar: `/games/rompemuros/spritesheet-breakout.png` responde 200 en el servidor de desarrollo.
3. Portada: añadir `.cover-rompemuros` en `app/globals.css` con `/frontend-design`, partiendo del estilo de `.cover-bricks` en cyan. Verificar: la clase se ve en un elemento de prueba.
4. Migración: verificar con `select` que `bloque-buster` tiene 0 puntuaciones, crear `supabase/migrations/<versión asignada por Supabase>_juego_rompemuros.sql`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Borrar `.cover-bricks` de `app/globals.css`. Verificar con `list_migrations`, `get_advisors` y la biblioteca: ROMPEMUROS aparece primero con su portada y ya no existe BLOQUE BUSTER.
5. Datos: crear `lib/engines/rompemuros-data.ts` con `LEVELS`, `SPRITES`, `EXPLOSION_FRAMES` y `EXPLOSION_DURATION` tipados. Verificar: `npm run lint` pasa.
6. Esqueleto del motor: crear `lib/engines/rompemuros.ts` con carga del spritesheet, dibujo de bloques, paleta y pelota, bucle con rAF y ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/rompemuros/jugar` muestra el nivel 1 con sprites.
7. Física y entrada: movimiento con ← →, `setKey` y ratón, y rebotes en las paredes y la paleta. Añadir los filtros de `input`/`textarea` y `preventDefault`. Verificar: la paleta se mueve con teclado, ratón y botonera emulada, y la pelota rebota.
8. Reglas: colisión con bloques, puntuación, vidas, paso de nivel con su velocidad, victoria tras el nivel 5 y `onStats`. Verificar: el HUD de la plataforma refleja score, vidas y nivel.
9. Explosiones y sonido: animación de 4 frames y los dos sonidos, con el `Set` de copias activas que se pausa en `pause` y `destroy`. Verificar: no suena nada en pausa ni tras salir.
10. HUD del canvas, overlays de GAME OVER y victoria, y `onGameOver`. Verificar: se abre el modal con la misma puntuación final.
11. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/rompemuros`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] La biblioteca muestra ROMPEMUROS en primera posición con portada `.cover-rompemuros`, y ya no existe BLOQUE BUSTER. `/juegos/bloque-buster` da 404.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] En `/juegos/rompemuros/jugar` el CRT muestra el juego en canvas con el mismo aspecto y mecánicas que `resources/04-arkanoid`.
- [x] El nivel 1 muestra la parrilla completa de 10×6 bloques con los sprites del spritesheet.
- [x] Romper un bloque suma exactamente 10 puntos, reproduce `break-sound.mp3` y muestra la explosión de 4 frames.
- [x] La pelota rebota en las paredes izquierda, derecha y superior y en la paleta, y suena `ball-bounce.mp3`.
- [x] La paleta se mueve con ← →, con el ratón sobre el canvas y con la botonera ◀ ▶, y no sale de los límites 0..800.
- [x] Si la pelota cae por debajo del canvas se pierde una vida y la pelota sale de nuevo desde la paleta.
- [x] Al vaciar un nivel se carga el siguiente con su patrón, y la pelota es un 10 % más rápida que en el anterior.
- [x] Al perder la tercera vida, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] Al vaciar el nivel 5, el canvas dibuja ¡COMPLETASTE EL JUEGO! / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] No existe overlay de selección de nivel y `P` no se gestiona dentro del motor.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El ratón mueve la paleta a la posición correcta también con `devicePixelRatio` 2 y con el CRT redimensionado.
- [x] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] En pausa no suena ningún sonido y el ratón no mueve la paleta.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas y al ratón.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, 3 vidas y nivel 01.
- [x] Escribir en el input de iniciales del modal no mueve la paleta.
- [x] ← → no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ◀ ▶ y funciona. En escritorio no aparece. La leyenda se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, sin errores en consola y sin sonidos residuales.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/rompemuros` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de ROMPEMUROS en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los demás juegos mock (p. ej. `/juegos/serpentina/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/rompemuros/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe con el HTML original. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** reemplazar el mock `bloque-buster` con el id propio `rompemuros`. Evita dos rompebloques en la biblioteca y el mock no tiene puntuaciones.
- **No:** llamar al juego "Arkanoid". Es una marca comercial, y el catálogo usa nombres propios.
- **Sí:** `lives` y `level` reales. El original tiene 3 vidas y 5 niveles, así que encaja en `EngineStats` sin ampliarlo.
- **Sí:** terminar la partida al completar el nivel 5 con `onGameOver`. Es el final del original y deja la puntuación lista para guardar.
- **No:** ciclo infinito de niveles. Cambia la mecánica original.
- **No:** overlay de pausa con salto de nivel. Permitiría falsear el leaderboard y la plataforma ya muestra la pausa.
- **Sí:** control con ratón además de ← →. Es la entrada principal del original.
- **Sí:** sonido, con las copias activas en un `Set`. Así `pause` y `destroy` pueden callarlo.
- **Sí:** datos en `lib/engines/rompemuros-data.ts`. Separa las tablas de sprites y niveles de la lógica y mantiene los pasos pequeños.
- **Sí:** lienzo 800×600 a escala 1:1. El original ya mide 800×600.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.
- **Sí:** aspecto original con el spritesheet, sin recolorear con el neón de la plataforma.

## Riesgos

| Riesgo                                                                            | Mitigación                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF, listeners o audio            | `destroy()` cancela el rAF, quita los listeners y pausa el audio. Hay un criterio de aceptación.                                                                                                                                                                  |
| `onStats` en cada frame provoca re-render a 60 fps                                | Emitir solo cuando cambia score, lives o level.                                                                                                                                                                                                                   |
| Las teclas del juego interfieren con el input del modal                           | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over.                                                                                                                                                                               |
| `dt` gigante al volver de una pestaña oculta hace que la pelota atraviese bloques | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`.                                                                                                                                                                                                   |
| El bitmap mide 800 × dpr y el original usa `canvas.width`                         | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                                                                                                                                                                       |
| El ratón se mapea mal al escalar el CRT                                           | Mapear con `getBoundingClientRect()` a la X lógica. Hay un criterio de aceptación.                                                                                                                                                                                |
| El navegador bloquea `play()` antes de la primera interacción                     | Ignorar el rechazo de la promesa. El juego sigue sin sonido.                                                                                                                                                                                                      |
| Borrar `bloque-buster` rompe referencias o falla por FK                           | Fuera de las migraciones, `bloque-buster` y `cover-bricks` solo aparecen en `app/globals.css`, en `resources/templates/` (referencia, no se toca) y como ejemplo en `specs/01`. `bloque-buster` tiene 0 filas en `scores`, comprobado con `select` el 2026-12-01. |

## Qué **no** entra en esta spec

- Overlay PAUSA con selector de nivel y pausa con P dentro del motor.
- Control táctil por arrastre, niveles nuevos, power-ups y ciclo infinito.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
