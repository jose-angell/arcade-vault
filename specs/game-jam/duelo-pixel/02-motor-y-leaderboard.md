# SPEC GJ duelo-pixel 02 — Juego DUELO PIXEL jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06, `specs/game-jam/duelo-pixel/01-catalogo-y-portada.md`
> **Fecha:** 2026-12-14
> **Objetivo:** Crear DUELO PIXEL, un duelo de palas contra una CPU que aprende en el que cada rally largo multiplica los puntos, como motor TypeScript en el CRT de `/juegos/duelo-pixel/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

Nace del game jam «duelo pixel: pala contra una CPU que aprende; cada rally largo multiplica tus puntos»; desarrolla una sugerencia de game-planner del 2026-12-05 y sustituye al mock `duelo-pixel`.

No hay referencia en `resources/` que portar, así que esta spec define las mecánicas, como hizo SPEC 09. Es un duelo de palas del género, con CPU, multiplicador de rally y progresión propios. La fila de `games` ya la reescribió la spec 01, así que esta spec no toca el catálogo. El resto sigue el patrón de SPEC 08 y SPEC 09 sin ampliar el contrato.

## Alcance

**Entra:**

- Motor `createDueloPixelGame` en `lib/engines/duelo-pixel.ts`, sin globales, con las mecánicas descritas abajo.
- Datos en `lib/engines/duelo-pixel-data.ts`: constantes de geometría, velocidades, tiempos y la función `levelConfig`.
- Campo de juego de 800 × 560 px bajo una franja de HUD de 40 px, con una red central discontinua.
- Pala del jugador a la izquierda, movida con `W`/`S` o ↑/↓ mientras se mantienen.
- Pala de la CPU a la derecha, que predice dónde llegará la pelota con un error acotado, un tiempo de reacción y una velocidad máxima.
- Pelota cuadrada que rebota en los bordes superior e inferior y sale con un ángulo que depende del punto de impacto en la pala.
- La pelota acelera un 6 % con cada golpe de pala hasta un tope.
- Rally: cada devolución del jugador suma puntos con un multiplicador que crece con la longitud del rally, hasta ×8.
- Ganar un punto da un bonus que depende del nivel y del multiplicador.
- La CPU «aprende»: cada 3 puntos que gana el jugador sube el nivel, y con él la velocidad, la reacción y la precisión de la CPU.
- Derrota al encajar 5 puntos.
- Mapeo a `EngineStats`: `score` = puntos, `lives` = puntos que aún puede encajar el jugador (empieza en 5), `level` = versión actual de la CPU.
- Control con `setKey` para la botonera táctil.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ▲ ▼.
- Actualizar `resources/implemented-game.md` con la fila de `duelo-pixel`.

**Fuera de alcance (para futuras specs):**

- Partida local a dos jugadores en el mismo teclado.
- Mover la pala con ratón o arrastrando el dedo sobre el canvas. La botonera cubre el táctil.
- Efectos de pelota (efecto lateral o «spin»), potenciadores y varias pelotas.
- Sonido. No hay audio aportado en `resources/`.
- Modos de juego, partidas a un número fijo de puntos y vidas extra.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Esta spec no cambia la base de datos. La fila de `games` la reescribe la spec 01, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"duelo-pixel": {
  create: createDueloPixelGame,
  controls: [
    { label: "▲", code: "ArrowUp", legend: "↑ W" },
    { label: "▼", code: "ArrowDown", legend: "↓ S MOVER" },
  ],
},
```

La leyenda bajo el CRT queda `↑ W · ↓ S MOVER · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`. Ningún botón recibe la clase `fire`, porque ninguno usa `Space`.

Datos en `lib/engines/duelo-pixel-data.ts`:

```ts
export const W = 800;
export const H = 600;
export const HUD_H = 40;
export const FIELD_TOP = 40;
export const FIELD_BOTTOM = 600;
export const PADDLE_W = 12;
export const PADDLE_H = 90;
export const PLAYER_X = 36; // borde izquierdo; cara de golpeo en x = 48
export const CPU_X = 752; // borde izquierdo y cara de golpeo
export const PLAYER_SPEED = 480; // px/s
export const BALL = 12; // lado de la pelota cuadrada
export const SERVE_SPEED = 360; // px/s
export const SPEED_UP = 1.06; // por golpe de pala
export const MAX_SPEED = 900; // px/s
export const MAX_BOUNCE = 60; // grados respecto a la horizontal
export const SERVE_ANGLE = 25; // grados, saque aleatorio en ±25°
export const SUBSTEP = 6; // px por subpaso de la pelota
export const ANGLE_ERR = 60; // px de error extra de la CPU con tiros a 90°
export const START_LIVES = 5;
export const POINTS_PER_LEVEL = 3;
export const MAX_MULT = 8;
export const SERVE_MS = 1000;
export const BANNER_MS = 1600;
export function levelConfig(level: number) {
  const l = Math.min(level, 7);
  return {
    cpuSpeed: 280 + 40 * (l - 1), // px/s
    reactMs: 240 - 30 * (l - 1),
    errBase: 70 - 6 * (l - 1), // px
  };
}
```

Progresión que resulta de `levelConfig`:

| Nivel | Velocidad CPU | Reacción | Error base |
| ----- | ------------- | -------- | ---------- |
| 1     | 280 px/s      | 240 ms   | 70 px      |
| 2     | 320 px/s      | 210 ms   | 64 px      |
| 3     | 360 px/s      | 180 ms   | 58 px      |
| 4     | 400 px/s      | 150 ms   | 52 px      |
| 5     | 440 px/s      | 120 ms   | 46 px      |
| 6     | 480 px/s      | 90 ms    | 40 px      |
| 7+    | 520 px/s      | 60 ms    | 34 px      |

Estado del motor:

```ts
type Ball = { x: number; y: number; vx: number; vy: number; speed: number };
// playerY, cpuY (borde superior de cada pala), up, down, ball: Ball, trail[],
// cpuTarget, cpuReactT, cpuErr, rally, score, lives, level, pointsWon,
// phase: "serve" | "playing" | "over", serveT, banner: boolean, flashT, hitT
```

Reglas de movimiento:

- Las palas empiezan centradas (`y = 275`) y se acotan a `FIELD_TOP..FIELD_BOTTOM − PADDLE_H`.
- La pala del jugador se mueve a `PLAYER_SPEED` en la dirección `down − up`. Si se mantienen las dos teclas, no se mueve.
- La pelota se describe por su esquina superior izquierda y avanza en subpasos de como mucho `SUBSTEP` px.
- Si el borde superior de la pelota baja de `FIELD_TOP` o el inferior pasa de `FIELD_BOTTOM`, se recoloca dentro y se invierte `vy`.

Golpe de pala:

- El jugador golpea cuando, en un subpaso, el borde izquierdo de la pelota pasa de `≥ 48` a `< 48` y la pelota se solapa en vertical con su pala. La pelota se recoloca en `x = 48`.
- La CPU golpea cuando el borde derecho de la pelota pasa de `≤ 752` a `> 752` con solape vertical. La pelota se recoloca en `x = 740`.
- Si la pelota ya ha cruzado la cara de golpeo, no hay golpe y sigue hasta salir.
- `offset = (centroPelota − centroPala) / 51`, acotado a −1..1, donde 51 es `PADDLE_H / 2 + BALL / 2`.
- El ángulo de salida es `θ = offset × MAX_BOUNCE`. El centro de la pala devuelve en horizontal y los extremos a 60°.
- `speed = min(speed × SPEED_UP, MAX_SPEED)`. Después, `vx = ±speed × cos θ` (hacia el rival) y `vy = speed × sin θ`.

Saque y puntos:

- En la fase `serve` la pelota está quieta en `(394, 314)`, parpadea y las palas se pueden mover. Dura `SERVE_MS`, o `BANNER_MS` si acaba de subir el nivel.
- Al terminar `serve`, la pelota sale siempre hacia el jugador a `SERVE_SPEED` con un ángulo aleatorio en ±`SERVE_ANGLE`.
- Si el borde derecho de la pelota queda por debajo de `x = 0`, el punto es de la CPU. Si su borde izquierdo supera `x = 800`, el punto es del jugador.

Puntuación, vidas y niveles:

- `rally` cuenta las devoluciones del jugador en el punto actual y vuelve a 0 al terminar cada punto.
- Cada devolución del jugador incrementa `rally` y suma `10 × mult`, con `mult = min(MAX_MULT, 1 + floor(rally / 3))`.
- El multiplicador queda así: rally 1–2 → ×1, 3–5 → ×2, 6–8 → ×3 y 21 o más → ×8.
- Punto del jugador: suma `100 × level × mult`, con el `mult` del rally y el `level` anteriores al punto. Después `pointsWon` sube en 1.
- Si `pointsWon` es múltiplo de `POINTS_PER_LEVEL`, `level` sube en 1 y el siguiente saque muestra el banner.
- Punto de la CPU: `lives` baja en 1. Si llega a 0, la partida termina. Si no, empieza otro saque.
- La puntuación se acota con `Math.min(score, 10_000_000)`.

CPU:

- Cuando el jugador devuelve la pelota, la CPU elige `cpuErr` al azar en ±`errMax`, con `errMax = errBase + ANGLE_ERR × |sin θ|` y `θ` el ángulo de esa devolución.
- Tras la devolución espera `reactMs` sin cambiar de objetivo.
- Al acabar la espera, predice la `y` del centro de la pelota en `x = 740`, reflejando la trayectoria en los bordes del campo, y fija `cpuTarget = predicción + cpuErr`.
- Mientras la pelota va hacia el jugador o está en `serve`, `cpuTarget = 320` (centro del campo) y la CPU se mueve a la mitad de `cpuSpeed`.
- La CPU mueve el centro de su pala hacia `cpuTarget` a `cpuSpeed` como mucho, con una zona muerta de 4 px.
- Con un `cpuErr` mayor que 51 en valor absoluto, la CPU falla aunque llegue a tiempo. En el nivel 1 eso ocurre en un 27 % de los tiros planos, y a partir del nivel 7 solo con tiros angulados.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Estética de neón dibujada en canvas sin assets: fondo `#0a0a18`, líneas de barrido tenues y líneas cian de 2 px en `y = 40` y `y = 598`.
- Red central: segmentos blancos tenues de 4 × 12 px separados 12 px en `x = 398`.
- Pala del jugador cian y pala de la CPU magenta, ambas con `shadowBlur`. La pala que golpea se ilumina en blanco durante 120 ms.
- Pelota: cuadrado amarillo de 12 px con una estela de sus 6 posiciones anteriores, cada una más transparente.
- Bajo la franja del HUD, `TÚ` a la izquierda junto a 5 cuadrados de 10 px, rellenos los que quedan de `lives` y huecos los perdidos, y `CPU v` + `level` a la derecha.
- Al perder un punto, el borde izquierdo del campo destella en rojo 300 ms. Al ganarlo, el borde derecho destella en cian.
- Banner en el centro durante el saque tras subir de nivel: `LA CPU APRENDE` y debajo `NIVEL N`.
- HUD del canvas en la franja superior: `Score: N` a la izquierda, `RALLY N · xM` en el centro y `Nivel: N` a la derecha. `xM` crece un instante cuando sube el multiplicador.
- Overlay final en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `rally` y el multiplicador solo se dibujan en el canvas. `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y pone `up` y `down` a `false`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`.
- `preventDefault` en ↑, ↓, `W` y `S` mientras se juega.
- `KeyW` y `KeyS` equivalen a `ArrowUp` y `ArrowDown`. `setKey` con `down = true` o `false` actualiza el movimiento mantenido.
- Sin reinicio por tecla.
- `destroy` cancela el rAF y quita los listeners de teclado.
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Datos: crear `lib/engines/duelo-pixel-data.ts` con las constantes y `levelConfig` tipados. Verificar: `npm run lint` pasa.
3. Esqueleto: crear `lib/engines/duelo-pixel.ts` con el fondo, la red, los bordes, las dos palas centradas, la pelota en el punto de saque, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/duelo-pixel/jugar` muestra el campo con las palas cian y magenta y la pelota amarilla.
4. Entrada: movimiento mantenido con ↑/↓, `W`/`S` y `setKey`, con los filtros de `input`/`textarea` y `preventDefault`. Verificar: la pala del jugador sube y baja sin salir del campo.
5. Pelota: saque hacia el jugador, subpasos, rebote en bordes, golpe con ángulo según el impacto, aceleración con tope y detección de punto por cada lado. Verificar: un golpe con el centro de la pala devuelve en horizontal y uno con el extremo sale inclinado.
6. CPU: espera de reacción, predicción con reflejos, error acotado según nivel y ángulo, vuelta al centro y velocidad máxima. Verificar: en el nivel 1 la CPU devuelve la mayoría de tiros planos y falla algunos.
7. Reglas: `rally`, multiplicador, puntos por devolución y por punto ganado, vidas, subida de nivel cada 3 puntos y `onStats`. Verificar: el HUD de la plataforma refleja puntuación, vidas y nivel.
8. Aspecto y game over: estela, destellos, iluminación de pala, indicador de vidas, `CPU v` + nivel, banner `LA CPU APRENDE`, HUD del canvas, overlay de GAME OVER y `onGameOver`. Verificar: al encajar el quinto punto se abre el modal con la misma puntuación.
9. Añadir la fila `duelo-pixel` (DUELO PIXEL, VERSUS, cyan) a `resources/implemented-game.md`. Verificar: la tabla tiene una fila más que antes.
10. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/duelo-pixel`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] En `/juegos/duelo-pixel/jugar` el CRT muestra la franja del HUD, la red central, la pala cian a la izquierda, la pala magenta a la derecha y la pelota amarilla.
- [x] Mantener ↑ o ↓ (o `W`/`S`, o ▲ ▼ en la botonera) mueve la pala del jugador, que nunca sale del campo.
- [x] Mantener ↑ y ↓ a la vez deja la pala quieta.
- [x] Cada saque sale hacia la pala del jugador tras una pausa de 1 s con la pelota parpadeando en el centro.
- [x] La pelota rebota en los bordes superior e inferior y nunca sale por ellos.
- [x] Un golpe con el centro de la pala devuelve la pelota en horizontal y uno con el extremo la devuelve inclinada hacia ese lado.
- [x] La pelota va más rápida tras cada golpe de pala y nunca supera 900 px/s.
- [x] Una pelota que ya ha cruzado la cara de la pala no rebota desde detrás.
- [x] La CPU sigue la pelota con retraso visible en el nivel 1 y falla algún tiro plano.
- [x] A partir del nivel 7 la CPU sigue devolviendo tiros planos, pero los tiros con el extremo de la pala la superan alguna vez.
- [x] La primera y la segunda devolución de un punto suman exactamente 10 cada una, y la tercera suma exactamente 20.
- [x] El HUD del canvas muestra `RALLY N · xM` y el multiplicador nunca pasa de ×8.
- [x] Ganar un punto en el nivel 1 con un rally de 2 devoluciones suma exactamente 100 además de las devoluciones.
- [x] Encajar un punto resta una vida, vacía un cuadrado junto a `TÚ` y pone el rally a 0.
- [x] Tras ganar 3 puntos, el nivel pasa a 2, el saque muestra `LA CPU APRENDE` / `NIVEL 2` y el texto de la derecha pasa a `CPU v2`.
- [x] Encajar el quinto punto termina la partida.
- [x] Al perder, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas, y Vidas empieza con 5 ♥.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] Un movimiento mantenido al pausar no sigue moviendo la pala al reanudar.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, 5 vidas, nivel 01, las palas centradas y un saque nuevo.
- [x] Escribir en el input de iniciales del modal (incluidas W y S) no mueve la pala.
- [x] Las flechas no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ▲ ▼ y funciona manteniendo cada botón. En escritorio no aparece. La leyenda `↑ W · ↓ S MOVER · P PAUSA` se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/duelo-pixel` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de DUELO PIXEL en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los juegos mock (p. ej. `/juegos/gloton/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/duelo-pixel/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** mecánicas definidas en esta spec. No hay referencia en `resources/`.
- **Sí:** sustituir el mock `duelo-pixel` conservando su id y su `sort_order`, como hizo la spec 01. No se añade al final del catálogo.
- **No:** partida a dos jugadores. El leaderboard es de un jugador anónimo y una puntuación compartida no tendría dueño.
- **Sí:** pala del jugador a la izquierda y CPU a la derecha. Es la disposición que pide el tema.
- **Sí:** `W`/`S` y ↑/↓ con movimiento mantenido a 480 px/s. La pala cruza el campo en algo más de 1 s y llega a tiros rápidos sin ser brusca.
- **Sí:** palas de 90 px. Ocupan un sexto del campo, que deja margen para fallar sin hacer los puntos eternos.
- **Sí:** ángulo de salida según el punto de impacto, hasta 60°. Es la habilidad central: el jugador elige el ángulo con la posición de la pala.
- **Sí:** aceleración del 6 % por golpe con tope de 900 px/s. El tope llega tras unos 16 golpes, así que los rallies largos se vuelven tensos sin hacer la pelota invisible.
- **Sí:** subpasos de 6 px. A 900 px/s y con `dt` de 50 ms la pelota no atraviesa una pala de 12 px.
- **Sí:** golpe solo al cruzar la cara de la pala. Evita rebotes desde detrás o desde el canto que confunden al jugador.
- **Sí:** saque siempre hacia el jugador. Cada punto empieza con una devolución suya, que es lo que puntúa.
- **Sí:** CPU con predicción, reacción, velocidad máxima y error. Son cuatro palancas simples que se ajustan por nivel sin aprendizaje real.
- **Sí:** error que crece con el ángulo del tiro (`ANGLE_ERR`). Garantiza que se le puede ganar en cualquier nivel y premia golpear con el extremo de la pala.
- **No:** reducir el error de la CPU dentro de un rally largo. Con el error mínimo por debajo de 51 px la CPU sería imbatible en tiros planos y los rallies largos dejarían de compensar.
- **Sí:** «aprende» como subida de versión cada 3 puntos ganados, con `CPU v` + nivel y el banner `LA CPU APRENDE`. Hace visible el tema sin estado oculto.
- **Sí:** dificultad estabilizada en el nivel 7. A partir de ahí la CPU es rápida pero sigue fallando tiros angulados.
- **Sí:** multiplicador `1 + floor(rally / 3)` hasta ×8. Cada tres devoluciones se nota el premio y el tope evita puntuaciones desbocadas.
- **Sí:** 10 × multiplicador por devolución y 100 × nivel × multiplicador por punto ganado. Ganar el punto tras un rally largo es el gran premio, y el nivel premia sobrevivir a una CPU mejor.
- **Sí:** `lives` = 5 puntos encajables. Da partidas de unos minutos y usa `EngineStats` sin ampliarlo.
- **Sí:** `level` = versión de la CPU. Coincide con lo que muestra el canvas.
- **No:** mover la pala con ratón o con el dedo. La spec pide teclado y botonera.
- **No:** nombres, marcadores ni arte de juegos comerciales del género. El título, la paleta, la CPU por versiones y el multiplicador son propios.
- **No:** sonido. No hay audio aportado.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                                                       | Mitigación                                                                                                                 |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners                              | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                                           |
| `onStats` en cada frame provoca re-render a 60 fps                                           | Emitir solo cuando cambia score, lives o level. `rally` y el multiplicador solo se dibujan en el canvas.                   |
| W o S tecleadas en el modal mueven la pala                                                   | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio.                       |
| `dt` gigante al volver de una pestaña oculta hace que la pelota atraviese una pala           | Tope de 50 ms, subpasos de 6 px, auto-pausa y reinicio de `lastTime` en `resume`.                                          |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`                                      | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                                |
| La CPU es imbatible o demasiado torpe                                                        | Error mínimo por ángulo y tabla de `levelConfig` fijada en la spec. Hay criterios para el nivel 1 y el nivel 7+.           |
| La predicción con reflejos falla y la CPU se va al lado contrario                            | Fórmula de reflejo en los bordes del campo fijada en la spec y comprobada en el paso 6.                                    |
| Rallies infinitos de tiros planos que inflan la puntuación                                   | Multiplicador con tope ×8, puntuación acotada a 10.000.000 y CPU que devuelve con ángulo según su propio error.            |
| Un movimiento mantenido desde la botonera queda activo al soltar fuera del botón             | `touch-controls.tsx` ya envía `down = false` en `pointerleave` y `pointercancel`, y la pausa pone `up` y `down` a `false`. |
| Las ideas o specs que usan `/juegos/duelo-pixel/jugar` como ejemplo de mock quedan obsoletas | El criterio de mocks de esta spec usa `/juegos/gloton/jugar`. La spec 01 anota el caso de `duelo-de-orillas`.              |
| Parecido excesivo con un juego comercial del género                                          | Título, paleta, CPU por versiones, multiplicador de rally y portada propios. Sin nombres ni arte de terceros.              |

## Qué **no** entra en esta spec

- Partida local a dos jugadores.
- Control con ratón o táctil sobre el canvas.
- Efectos de pelota, potenciadores, varias pelotas y sonido.
- Modos de juego, partidas a puntos fijos y vidas extra.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
