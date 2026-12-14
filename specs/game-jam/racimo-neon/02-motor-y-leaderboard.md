# SPEC GJ racimo-neon 02 — Juego RACIMO NEÓN jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06, `specs/game-jam/racimo-neon/01-catalogo-y-portada.md`
> **Fecha:** 2026-12-13
> **Objetivo:** Crear RACIMO NEÓN, un cañón que dispara esferas de neón para formar racimos de tres o más del mismo color antes de que baje el techo, como motor TypeScript en el CRT de `/juegos/racimo-neon/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

Nace del game jam «racimos de neón: dispara esferas y forma grupos de tres antes de que baje el techo».

No hay referencia en `resources/` que portar, así que esta spec define las mecánicas, como hizo SPEC 09. Es un puzle de disparar esferas del género, con rejilla, ritmo del techo, niveles y estética propios. El resto sigue el patrón de SPEC 08 y SPEC 09 sin ampliar el contrato.

## Alcance

**Entra:**

- Motor `createRacimoNeonGame` en `lib/engines/racimo-neon.ts`, sin globales, con las mecánicas descritas abajo.
- Datos en `lib/engines/racimo-neon-data.ts`: constantes de geometría, tiempos, la paleta `PALETTE` y la función `levelConfig`.
- Campo de juego de 480 px de ancho (x 160..640) con dos paneles laterales de 160 px y una franja de HUD de 40 px arriba.
- Rejilla hexagonal escalonada de esferas de radio 20: filas pares de 12 esferas y filas impares de 11, desplazadas 20 px.
- Techo que baja una fila cada N disparos, arrastrando todo el racimo.
- Cañón en la base que gira con ← → y dispara con espacio. La esfera rebota en las paredes laterales.
- La esfera se engancha a la celda libre más cercana al tocar otra esfera o el techo.
- Un grupo de 3 o más del mismo color conectado a la esfera recién enganchada explota. Las esferas que quedan sin conexión con el techo caen y dan bonus.
- Esfera cargada y esfera siguiente visibles, con intercambio entre ambas con ↓.
- Derrota cuando una esfera cruza la línea límite.
- Vaciar el tablero sube el nivel: más filas iniciales, más colores y techo más rápido.
- Mapeo a `EngineStats`: `score` = puntos, `lives` = 1 fijo, `level` = tablero actual.
- Control con flechas, `A`/`D`/`S` y espacio, y con `setKey` para la botonera táctil.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ◀ ▶ ⇄ FUEGO.
- Actualizar `resources/implemented-game.md` con la fila de `racimo-neon`.

**Fuera de alcance (para futuras specs):**

- Sonido. No hay audio aportado en `resources/`.
- Apuntar con ratón o con el dedo sobre el canvas. La botonera cubre el táctil.
- Guía de trayectoria completa con rebotes.
- Esferas especiales (comodines, bombas, bloques fijos) y tableros diseñados a mano.
- Modos de juego, contrarreloj y vidas extra.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Esta spec no cambia la base de datos. La fila de `games` la crea la spec 01, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"racimo-neon": {
  create: createRacimoNeonGame,
  controls: [
    { label: "◀", code: "ArrowLeft", legend: "← A" },
    { label: "▶", code: "ArrowRight", legend: "→ D APUNTAR" },
    { label: "⇄", code: "ArrowDown", legend: "↓ S CAMBIAR" },
    { label: "FUEGO", code: "Space", legend: "ESPACIO DISPARAR" },
  ],
},
```

La leyenda bajo el CRT queda `← A · → D APUNTAR · ↓ S CAMBIAR · ESPACIO DISPARAR · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`. El botón FUEGO recibe la clase `fire` porque su `code` es `Space`.

Datos en `lib/engines/racimo-neon-data.ts`:

```ts
export const W = 800;
export const H = 600;
export const HUD_H = 40;
export const FIELD_LEFT = 160;
export const FIELD_RIGHT = 640;
export const R = 20;
export const ROW_H = Math.sqrt(3) * R; // ≈ 34,64 px
export const COLS_EVEN = 12;
export const COLS_ODD = 11;
export const GRID_ROWS = 14;
export const CEIL_Y0 = 40;
export const LIMIT_Y = 500;
export const CANNON = { x: 400, y: 556 };
export const MAX_ANGLE = 75; // grados desde la vertical
export const AIM_SPEED = 100; // grados por segundo
export const SHOT_SPEED = 900; // px/s
export const SUBSTEP = 5; // px por subpaso del proyectil
export const HIT_DIST = 34; // px entre centros para enganchar
export const BANNER_MS = 1500;
export const PALETTE = ["#00f0ff", "#ff2bd6", "#ffe600", "#39ff14", "#ff8a00", "#9d4dff"];
export function levelConfig(level: number) {
  return {
    rows: Math.min(8, 4 + level),
    colors: Math.min(6, 3 + level),
    shotsPerDrop: Math.max(4, 9 - level),
  };
}
```

Progresión que resulta de `levelConfig`:

| Nivel | Filas iniciales | Colores | Disparos por bajada |
| ----- | --------------- | ------- | ------------------- |
| 1     | 5               | 4       | 8                   |
| 2     | 6               | 5       | 7                   |
| 3     | 7               | 6       | 6                   |
| 4     | 8               | 6       | 5                   |
| 5+    | 8               | 6       | 4                   |

Estado del motor:

```ts
type Shot = { x: number; y: number; vx: number; vy: number; color: number };
// grid: number[][] (GRID_ROWS filas; -1 = vacía), ceilY, angle, aimLeft, aimRight,
// loaded, next, shot: Shot | null, shotsLeft, score, level,
// phase: "playing" | "banner" | "over", bannerT, pops[], falling[], shakeT
```

Geometría:

- La celda `(r, c)` tiene centro `x = FIELD_LEFT + R + c * 2R` en filas pares y `x = FIELD_LEFT + 2R + c * 2R` en filas impares.
- Su centro vertical es `y = ceilY + R + r * ROW_H`.
- Vecinas de `(r, c)`: `(r, c ± 1)`. En filas pares, `(r ± 1, c − 1)` y `(r ± 1, c)`. En filas impares, `(r ± 1, c)` y `(r ± 1, c + 1)`. Se descartan las que salen de la rejilla.
- Con `ceilY = 40` caben 13 filas (0..12) por encima de `LIMIT_Y`.

Reglas:

- Al empezar un tablero, `ceilY = CEIL_Y0`, `shotsLeft = shotsPerDrop` y se rellenan las filas `0..rows − 1`.
- Cada celda nueva copia, con probabilidad 0,45, el color de una vecina ya generada (izquierda o fila superior). Si no, toma un color al azar entre los `colors` primeros de `PALETTE`.
- `loaded` y `next` se eligen al azar entre los colores que quedan en el tablero.
- Mientras se mantiene ← o →, `angle` cambia `AIM_SPEED * dt` y se acota a ±`MAX_ANGLE`. El ángulo 0 apunta hacia arriba.
- Espacio dispara `loaded` desde `CANNON` con `vx = sin(angle) * SHOT_SPEED` y `vy = −cos(angle) * SHOT_SPEED`. Solo hay un proyectil en vuelo, y durante el vuelo espacio no hace nada.
- Tras disparar, `next` pasa a `loaded` y se genera un `next` nuevo.
- ↓ intercambia `loaded` y `next` si no hay proyectil en vuelo. No consume disparo.
- El proyectil avanza en subpasos de como mucho `SUBSTEP` px. Si su centro sale de `FIELD_LEFT + R..FIELD_RIGHT − R`, se refleja contra la pared y se invierte `vx`.
- El proyectil se engancha cuando su centro queda a menos de `HIT_DIST` del centro de una esfera o cuando su borde superior toca `ceilY`.
- Al engancharse ocupa la celda vacía más cercana a su centro entre la celda bajo el proyectil y sus 6 vecinas, con fila mínima 0.
- Tras enganchar, se busca por relleno el grupo del mismo color conectado a la esfera nueva. Si tiene 3 o más esferas, todas explotan y suman `10 × level` cada una.
- Tras una explosión, se recorren las esferas conectadas a la fila 0. Las que no lo están caen y suman `30 × level` cada una.
- Si el tablero queda vacío, se suman `1000 × level`, sube el nivel, se genera el tablero siguiente y el juego entra en `banner` durante `BANNER_MS` con `NIVEL N`. En `banner` se puede apuntar, pero no disparar.
- Si el tablero no queda vacío, `shotsLeft` baja en 1 con cada disparo, haya explosión o no. Al llegar a 0, `ceilY` aumenta `ROW_H`, `shotsLeft` vuelve a `shotsPerDrop` y el techo tiembla 200 ms.
- Después de resolver explosiones, caídas y bajada del techo, si alguna esfera tiene `y + R > LIMIT_Y`, la partida termina.
- Si `loaded` o `next` tienen un color que ya no queda en el tablero, se vuelven a sortear entre los colores presentes.
- La puntuación se acota con `Math.min(score, 10_000_000)`.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Estética de neón dibujada en canvas sin assets: fondo violeta muy oscuro con rejilla tenue, paredes del campo en cian con `shadowBlur`, paneles laterales más oscuros.
- Techo: placa metálica gris oscura desde `y = 40` hasta `ceilY` con borde inferior cian brillante.
- Esferas: círculo con `radialGradient` del color de `PALETTE`, brillo blanco arriba a la izquierda y halo suave del mismo color.
- Línea límite roja discontinua en `y = LIMIT_Y`. Parpadea cuando alguna esfera está a menos de `ROW_H` de cruzarla.
- Cañón: base semicircular cian en `CANNON` y tubo de 50 px orientado según `angle`, con la esfera `loaded` en la base.
- Guía de puntería: puntos blancos tenues a lo largo de 140 px en la dirección del cañón, sin calcular rebotes.
- Panel izquierdo: texto `TECHO` y `shotsLeft` casillas que se vacían con cada disparo. La última casilla se dibuja en rojo.
- Panel derecho: texto `SIGUIENTE` y la esfera `next`.
- Explosión: anillo del color de la esfera que se expande y se desvanece en 250 ms. Caída: las esferas sueltas caen con gravedad de 1800 px/s² y se borran al salir por abajo. Son solo visuales y no bloquean la entrada.
- HUD del canvas en la franja superior: `Score: N` a la izquierda y `Nivel: N` a la derecha.
- Overlay final en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score` o `level` (`lives` siempre 1). `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y pone `aimLeft` y `aimRight` a `false`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`, y los `keydown` con `repeat` de espacio y ↓.
- `preventDefault` en flechas, `A`, `D`, `S` y espacio mientras se juega.
- `KeyA/D/S` equivalen a `ArrowLeft/Right/Down`. `setKey` con `down = true` o `false` actualiza el giro mantenido. Espacio y ↓ solo actúan en `down = true`.
- Sin reinicio por tecla.
- `destroy` cancela el rAF y quita los listeners de teclado.
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Datos: crear `lib/engines/racimo-neon-data.ts` con las constantes, `PALETTE` y `levelConfig` tipados. Verificar: `npm run lint` pasa.
3. Esqueleto: crear `lib/engines/racimo-neon.ts` con el fondo, las paredes, el techo, la línea límite, un tablero generado de nivel 1, el cañón y los paneles, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/racimo-neon/jugar` muestra 5 filas escalonadas de esferas de 4 colores y el cañón.
4. Entrada y disparo: giro mantenido con flechas, `A`/`D` y `setKey`, disparo con espacio, intercambio con ↓, vuelo por subpasos y rebote en paredes, con los filtros de `input`/`textarea`, `repeat` y `preventDefault`. Verificar: la esfera sale en la dirección del cañón y rebota en ambas paredes.
5. Enganche: detección por `HIT_DIST` y por techo, y elección de la celda vacía más cercana. Verificar: la esfera disparada queda alineada en la rejilla hexagonal sin solaparse.
6. Reglas: grupos de 3 o más, caída de esferas sueltas, puntos, bajada del techo cada `shotsPerDrop` disparos, re-sorteo de colores, tablero vacío y niveles con `onStats`. Verificar: el HUD de la plataforma refleja score y nivel, y el techo baja tras 8 disparos en el nivel 1.
7. Aspecto y game over: halos, explosiones, caídas, temblor del techo, parpadeo de la línea límite, banner `NIVEL N`, HUD del canvas, overlay de GAME OVER y `onGameOver`. Verificar: al cruzar la línea límite se abre el modal con la misma puntuación.
8. Añadir la fila `racimo-neon` (RACIMO NEÓN, PUZZLE, cyan) a `resources/implemented-game.md`. Verificar: la tabla tiene una fila más que antes.
9. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/racimo-neon`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] En `/juegos/racimo-neon/jugar` el CRT muestra el campo de 480 px entre dos paneles, el techo, 5 filas escalonadas de esferas de 4 colores, la línea límite roja y el cañón.
- [x] Las filas pares tienen 12 esferas y las impares 11, desplazadas media esfera.
- [x] Mantener ← o → (o `A`/`D`, o ◀ ▶ en la botonera) gira el cañón, que no pasa de 75° a cada lado de la vertical.
- [x] Espacio o FUEGO dispara la esfera cargada en la dirección del cañón. Pulsarlo con una esfera en vuelo no dispara otra.
- [x] Mantener espacio pulsado no encadena disparos.
- [x] La esfera en vuelo rebota en las paredes laterales y nunca sale del campo.
- [x] Al tocar otra esfera o el techo, la esfera queda encajada en una celda de la rejilla sin solaparse con otra.
- [x] ↓, `S` o ⇄ intercambian la esfera cargada y la siguiente sin contar como disparo.
- [x] Encajar una esfera que forma un grupo de 3 o más del mismo color hace explotar todo el grupo y suma exactamente 10 × nivel por esfera.
- [x] Un grupo de 2 del mismo color no explota.
- [x] Las esferas que quedan sin conexión con el techo tras una explosión caen y suman exactamente 30 × nivel cada una.
- [x] En el nivel 1, el techo baja una fila tras 8 disparos, y el panel `TECHO` muestra los disparos restantes.
- [x] Al bajar el techo, todo el racimo baja con él la misma distancia.
- [x] La esfera cargada y la siguiente siempre tienen un color presente en el tablero.
- [x] Vaciar el tablero suma 1000 × nivel, muestra `NIVEL N` y empieza un tablero con más filas y colores según la tabla de `levelConfig`.
- [x] En el nivel 2 el techo baja cada 7 disparos, y a partir del nivel 5 cada 4.
- [x] Una esfera que cruza la línea límite termina la partida, salvo que esa misma jugada la haga explotar o caer.
- [x] Al perder, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas, y Vidas muestra un solo ♥.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] Un giro mantenido al pausar no sigue girando al reanudar.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, nivel 01, el techo arriba y un tablero nuevo de 5 filas.
- [x] Escribir en el input de iniciales del modal (incluidas A, D, S y espacios) no mueve el cañón ni dispara.
- [x] Las flechas y el espacio no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ◀ ▶ ⇄ FUEGO y funciona, también manteniendo ◀ o ▶. En escritorio no aparece. La leyenda `← A · → D APUNTAR · ↓ S CAMBIAR · ESPACIO DISPARAR · P PAUSA` se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/racimo-neon` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de RACIMO NEÓN en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los juegos mock (p. ej. `/juegos/gloton/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/racimo-neon/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** mecánicas definidas en esta spec. No hay referencia en `resources/`.
- **Sí:** añadir el juego al final del catálogo sin reemplazar mocks, como hizo la spec 01.
- **Sí:** campo de 480 px (12 esferas de 40 px) centrado con paneles laterales de 160 px. Mantiene esferas grandes y legibles en el 4:3 y deja sitio para `TECHO` y `SIGUIENTE`.
- **Sí:** radio 20 y alto de fila `√3 × R`. Es el empaquetado hexagonal exacto, así las esferas vecinas se tocan sin huecos ni solapes.
- **Sí:** filas pares de 12 y filas impares de 11. Ninguna esfera sobresale de las paredes del campo.
- **Sí:** techo que baja y arrastra el racimo, en lugar de añadir filas nuevas arriba. Es lo que pide el tema y hace visible la amenaza.
- **Sí:** línea límite en `y = 500`. Caben 13 filas con el techo arriba y quedan 100 px libres para el cañón y la puntería.
- **Sí:** derrota comprobada después de resolver la jugada. Premia salvar una situación límite con una explosión.
- **Sí:** cañón con ±75° y 100°/s. Permite rebotes útiles sin tiros casi horizontales y cruza el arco entero en 1,5 s.
- **Sí:** guía de puntería corta, sin rebotes. Ayuda a apuntar sin resolver el puzle por el jugador.
- **Sí:** proyectil a 900 px/s en subpasos de 5 px. Cruza el campo en menos de medio segundo sin atravesar esferas.
- **Sí:** `HIT_DIST` de 34 px, algo menos que el diámetro. Deja colar la esfera por huecos justos, que es donde está la habilidad.
- **Sí:** intercambio entre cargada y siguiente con ↓. Añade decisión sin añadir reglas nuevas.
- **Sí:** colores de `loaded` y `next` solo entre los presentes en el tablero. Evita disparos imposibles de aprovechar al final de un tablero.
- **Sí:** generación con 45 % de copia de una vecina. Crea manchas de color jugables sin diseñar tableros a mano.
- **Sí:** 10 × nivel por esfera explotada y 30 × nivel por esfera que cae. Premia más cortar racimos que explotar por la vía directa.
- **Sí:** 1000 × nivel por tablero vacío. Marca el cambio de nivel como hito.
- **Sí:** niveles por tablero vacío, con más filas, más colores y techo más rápido según `levelConfig`. Cumple el tema y la dificultad se estabiliza en el nivel 5.
- **Sí:** `lives` fijo en 1. El techo ya da margen de error y no hace falta ampliar `EngineStats`.
- **Sí:** `A`, `D` y `S` como alternativas. Coincide con CULEBRA y CRUCE TEMERARIO.
- **No:** apuntar con ratón o con el dedo. La spec pide teclado y botonera, y el apuntado táctil sobre el canvas pertenece a otra spec.
- **No:** nombres, mascotas, sonidos ni tableros de juegos comerciales del género. El título, la paleta y las reglas de nivel son propios.
- **No:** sonido. No hay audio aportado.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                                                 | Mitigación                                                                                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners                        | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                                           |
| `onStats` en cada frame provoca re-render a 60 fps                                     | Emitir solo cuando cambia score o level. `shotsLeft` y el ángulo solo se dibujan en el canvas.                             |
| A, D, S o espacio tecleados en el modal mueven el cañón o disparan                     | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio.                       |
| `dt` gigante al volver de una pestaña oculta hace que el proyectil atraviese el racimo | Tope de 50 ms, subpasos de 5 px, auto-pausa y reinicio de `lastTime` en `resume`.                                          |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`                                | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                                |
| El enganche elige una celda ocupada o fuera de la rejilla                              | Solo se consideran celdas vacías y válidas entre la celda bajo el proyectil y sus 6 vecinas. Hay un criterio de no solape. |
| Las vecinas de filas pares e impares se calculan al revés y fallan los grupos          | Fórmulas de vecindad fijadas en la spec y criterio de grupo de 3 frente a grupo de 2.                                      |
| Un giro mantenido desde la botonera queda activo al soltar fuera del botón             | `touch-controls.tsx` ya envía `down = false` en `pointerleave` y `pointercancel`, y la pausa pone el giro a `false`.       |
| `shadowBlur` en todas las esferas baja los fps                                         | Halo dibujado con un `radialGradient` precalculado por color en lugar de `shadowBlur` por esfera.                          |
| Parecido excesivo con un juego comercial del género                                    | Título, paleta, techo con contador, paneles y progresión propios. Sin nombres, personajes ni arte de terceros.             |

## Qué **no** entra en esta spec

- Sonido, esferas especiales y tableros diseñados a mano.
- Apuntado con ratón o táctil sobre el canvas y guía de trayectoria completa.
- Modos de juego, contrarreloj y vidas extra.
- Borrar o reemplazar mocks.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
