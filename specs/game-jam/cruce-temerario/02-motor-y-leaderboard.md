# SPEC GJ cruce-temerario 02 — Juego CRUCE TEMERARIO jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06, `specs/game-jam/cruce-temerario/01-catalogo-y-portada.md`
> **Fecha:** 2026-12-12
> **Objetivo:** Crear CRUCE TEMERARIO, un erizo que cruza vía, carretera y río hasta cuatro madrigueras, como motor TypeScript en el CRT de `/juegos/cruce-temerario/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

No hay referencia en `resources/` que portar, así que esta spec define las mecánicas, como hizo SPEC 09. Es el juego de cruzar carriles del género, con disposición, personaje y estética propios: una vía de tren antes de la carretera, cuatro madrigueras en un seto y barriles que se hunden. El resto sigue el patrón de SPEC 08 y SPEC 09 sin ampliar el contrato.

## Alcance

**Entra:**

- Motor `createCruceTemerarioGame` en `lib/engines/cruce-temerario.ts`, sin globales, con las mecánicas descritas abajo.
- Datos en `lib/engines/cruce-temerario-data.ts`: constantes de rejilla, tiempos y la tabla `LANES` de carriles.
- Rejilla de 20×15 celdas de 40 px que llena el lienzo 800×600.
- Fila 0: HUD. Fila 1: seto con 4 madrigueras. Filas 2–6: río. Fila 7: mediana de hierba. Filas 8–11: carretera. Fila 12: vía de tren. Fila 13: acera de salida. Fila 14: barra de tiempo.
- El erizo salta una celda por pulsación, con una animación de 100 ms.
- Coches, camiones, tractores y motos en 4 carriles que matan al contacto.
- Un tren con aviso de semáforo que cruza la fila 12 cada 7–10 s.
- Troncos y barriles en 5 carriles de río que arrastran al erizo. Los barriles se hunden de forma periódica.
- Caer al agua, quedarse sobre un barril hundido, salir por un borde del río o agotar el tiempo de 30 s cuesta una vida.
- Llenar las 4 madrigueras sube el nivel y acelera todo un 12 % hasta un máximo de ×2.
- Animación de muerte «papilla» de 700 ms antes de reaparecer.
- Control con flechas y WASD, con `setKey` y con un salto en cola durante la animación.
- Mapeo a `EngineStats`: `score` = puntos, `lives` = vidas reales (empieza en 3), `level` = nivel actual.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ▲ ◀ ▼ ▶.
- Actualizar `resources/implemented-game.md` con la fila de `cruce-temerario`.

**Fuera de alcance (para futuras specs):**

- Sonido. No hay audio aportado en `resources/`.
- Bonus de insectos en las madrigueras, vidas extra y enemigos dentro del río.
- Control táctil por deslizamiento. La botonera ▲ ◀ ▼ ▶ cubre el táctil.
- Borrar o reemplazar el mock `ranaria`.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Esta spec no cambia la base de datos. La fila de `games` la crea la spec 01, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"cruce-temerario": {
  create: createCruceTemerarioGame,
  controls: [
    { label: "▲", code: "ArrowUp", legend: "↑ W" },
    { label: "◀", code: "ArrowLeft", legend: "← A" },
    { label: "▼", code: "ArrowDown", legend: "↓ S" },
    { label: "▶", code: "ArrowRight", legend: "→ D SALTAR" },
  ],
},
```

La leyenda bajo el CRT queda `↑ W · ← A · ↓ S · → D SALTAR · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`.

Datos en `lib/engines/cruce-temerario-data.ts`:

```ts
export const COLS = 20;
export const ROWS = 15;
export const CELL = 40;
export const START = { col: 10, row: 13 };
export const HOME_COLS = [2, 7, 12, 17];
export const HOP_MS = 100;
export const ATTEMPT_S = 30;
export const DEATH_MS = 700;
export const SPEED_STEP = 0.12;
export const MAX_MULT = 2;
export type LaneKind = "river" | "road";
export type LaneDef = {
  row: number;
  kind: LaneKind;
  len: number;
  period: number;
  speed: number;
  sinks?: boolean;
};
export const LANES: LaneDef[] = [/* tabla de abajo */];
```

Tabla `LANES` (velocidades del nivel 1 en px/s; positivo hacia la derecha):

| Fila | Tipo  | Objeto       | `len` | `period` | `speed` | Se hunde |
| ---- | ----- | ------------ | ----- | -------- | ------- | -------- |
| 2    | río   | tronco largo | 200   | 360      | +50     | no       |
| 3    | río   | 3 barriles   | 120   | 260      | −70     | sí       |
| 4    | río   | tronco medio | 160   | 300      | +90     | no       |
| 5    | río   | 2 barriles   | 80    | 220      | −60     | sí       |
| 6    | río   | tronco corto | 120   | 260      | +70     | no       |
| 8    | calle | camión       | 120   | 380      | −60     | no       |
| 9    | calle | coche        | 60    | 240      | +110    | no       |
| 10   | calle | tractor      | 80    | 320      | −45     | no       |
| 11   | calle | moto         | 40    | 300      | +160    | no       |

Tren en la fila 12 (constantes en el mismo archivo):

- `TRAIN_LEN = 640`, `TRAIN_SPEED = 700` px/s, `TRAIN_WARN_S = 1.5`.
- Espera aleatoria entre `TRAIN_MIN_S = 7` y `TRAIN_MAX_S = 10`, dividida por el multiplicador de nivel.
- Dirección aleatoria en cada pasada.

Estado del motor:

```ts
type Hop = { fromX: number; fromY: number; toX: number; toY: number; t: number };
// player: { x, row, hop: Hop | null }, queued: string | null,
// lanes: { def, offset }[], homes: boolean[4], train: { phase, t, x, dir },
// score, lives, level, timeLeft, bestRow, phase: "playing" | "dying" | "over", dyingT, bannerT
```

Reglas:

- Multiplicador de nivel: `mult = Math.min(MAX_MULT, 1 + SPEED_STEP * (level - 1))`.
- Cada carril guarda un `offset` que avanza `speed * mult * dt`. Cada objeto `i` está en `x = mod(offset + i * period, span) - len`, con `span` el menor múltiplo de `period` que cubre `800 + len`.
- En tierra, el erizo ocupa una columna entera (`x = col * 40 + 20`). En el río, `x` es continua y se suma la velocidad del objeto que lo sostiene.
- Una pulsación inicia un salto de una celda. Durante el salto se guarda como mucho un salto más en `queued`.
- Saltar desde el río a tierra redondea `x` a la columna más cercana.
- Saltar a la fila 1 solo se permite si la columna es una de `HOME_COLS` y esa madriguera está libre. Si no, el salto se descarta y el erizo no se mueve.
- No se puede salir de las columnas 0..19 ni bajar de la fila 13.
- Un vehículo o el tren que solapa el hitbox del erizo (28 px de ancho centrado) lo mata, también a mitad de salto.
- Al aterrizar en una fila de río sin objeto bajo el centro del erizo, el erizo se ahoga.
- Los barriles siguen un ciclo de 5 s: 3 s a flote, 0,8 s de aviso parpadeando y 1,2 s hundidos. Cada grupo `i` se desfasa `i * 2.5` s. Estar sobre un grupo hundido ahoga.
- Si el centro del erizo sale de 0..800 en el río, muere.
- El tiempo de cada intento empieza en 30 s. Al llegar a 0, el erizo muere.
- Puntos: +10 cada vez que el erizo alcanza una fila más cercana al seto que `bestRow` en este intento.
- Llegar a una madriguera suma 50 + 5 × segundos enteros restantes, la ocupa y reaparece el erizo en la salida con 30 s.
- Ocupar la cuarta madriguera suma 1000 × nivel, vacía el seto, sube el nivel y muestra `NIVEL N` durante 1,2 s sin parar el juego.
- Al morir, el juego entra en `dying` 700 ms con el tiempo congelado. Después se resta una vida. Con 0 vidas la partida termina. Si no, el erizo reaparece en la salida con 30 s y `bestRow` reiniciado.
- La puntuación se acota con `Math.min(score, 10_000_000)`.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Estética de noche rural, dibujada en canvas sin assets: acera gris, vía con traviesas marrones, asfalto con línea discontinua amarilla, mediana con dos farolas de halo ámbar, río azul noche con reflejos y seto verde oscuro con cuatro arcos negros.
- Erizo: círculo marrón con púas triangulares ámbar, hocico claro y ojo orientado según el último salto. Una madriguera ocupada muestra un erizo dormido.
- Vehículos: rectángulos de colores con faros amarillos en el lado de avance. Tren gris con ventanas iluminadas. Semáforo rojo parpadeante a la izquierda de la vía durante el aviso.
- Animación «papilla»: manchas ámbar que se expanden durante 700 ms donde murió el erizo.
- HUD del canvas en la fila 0: `Score: N` a la izquierda, `Nivel: N` en el centro y un erizo pequeño por vida a la derecha.
- Barra de tiempo en la fila 14 con el texto `TIEMPO`. Es amarilla y pasa a roja por debajo de 8 s.
- Overlay final en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y vacía `queued`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`, y los `keydown` con `repeat`.
- `preventDefault` en flechas y WASD mientras se juega.
- `setKey` solo actúa en `down = true`. `KeyW/A/S/D` equivalen a `ArrowUp/Left/Down/Right`.
- Sin reinicio por tecla.
- `destroy` cancela el rAF y quita los listeners de teclado.
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Datos: crear `lib/engines/cruce-temerario-data.ts` con las constantes, `LaneDef` y `LANES` tipados. Verificar: `npm run lint` pasa.
3. Esqueleto: crear `lib/engines/cruce-temerario.ts` con el dibujo estático de las 15 filas, el erizo en la salida, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/cruce-temerario/jugar` muestra la escena nocturna y el erizo.
4. Entrada y salto: flechas, WASD y `setKey`, animación de 100 ms, salto en cola y límites de la rejilla, con los filtros de `input`/`textarea` y `preventDefault`. Verificar: el erizo salta con teclado y con la botonera emulada.
5. Tráfico: vehículos con `offset`, tren con espera, aviso y pasada, y muerte por solape. Verificar: un coche o el tren matan al erizo y la animación «papilla» se ve.
6. Río: troncos y barriles, arrastre, ciclo de hundimiento, muerte por agua y por borde. Verificar: el erizo viaja sobre un tronco y se ahoga en el agua o en un barril hundido.
7. Reglas: madrigueras, tiempo, puntos, vidas, niveles con multiplicador y `onStats`. Verificar: el HUD de la plataforma refleja score, vidas y nivel.
8. HUD del canvas, barra de tiempo, banner `NIVEL N`, overlay de GAME OVER y `onGameOver`. Verificar: al perder la última vida se abre el modal con la misma puntuación.
9. Añadir la fila `cruce-temerario` (CRUCE TEMERARIO, ARCADE, yellow) a `resources/implemented-game.md`. Verificar: la tabla tiene 5 filas de datos.
10. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/cruce-temerario`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] En `/juegos/cruce-temerario/jugar` el CRT muestra las 15 filas descritas: HUD, seto con 4 madrigueras, 5 carriles de río, mediana, 4 carriles de carretera, vía, acera y barra de tiempo.
- [x] El erizo empieza en la columna 10 de la fila 13.
- [x] Cada pulsación de flecha, WASD o botón de la botonera mueve el erizo exactamente una celda.
- [x] Mantener pulsada una tecla no encadena saltos.
- [x] El erizo no sale por los laterales ni baja de la acera.
- [x] Tocar cualquier vehículo mata al erizo y muestra la animación «papilla».
- [x] El semáforo de la vía parpadea en rojo 1,5 s antes de cada tren, y el tren mata al erizo si lo toca.
- [x] Sobre un tronco, el erizo se desplaza con él.
- [x] Aterrizar en el agua o estar sobre un barril hundido ahoga al erizo.
- [x] Ser arrastrado fuera del borde del río mata al erizo.
- [x] Saltar al seto fuera de una madriguera libre deja al erizo donde estaba, sin morir.
- [x] Entrar en una madriguera suma 50 + 5 × segundos restantes y la muestra ocupada.
- [x] Llenar las 4 madrigueras suma 1000 × nivel, vacía el seto, sube el nivel y el tráfico va un 12 % más rápido.
- [x] Agotar los 30 s del intento cuesta una vida.
- [x] Avanzar a una fila nueva del intento suma exactamente 10 puntos, y volver a ella tras retroceder no suma.
- [x] Al perder la tercera vida, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] Un salto pulsado en pausa no se aplica al reanudar.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, 3 vidas, nivel 01 y el seto vacío.
- [x] Escribir en el input de iniciales del modal (incluidas W, A, S y D) no mueve el erizo.
- [x] Las flechas no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ▲ ◀ ▼ ▶ y funciona. En escritorio no aparece. La leyenda `↑ W · ← A · ↓ S · → D SALTAR · P PAUSA` se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/cruce-temerario` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de CRUCE TEMERARIO en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los juegos mock (p. ej. `/juegos/gloton/jugar` y `/juegos/ranaria/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/cruce-temerario/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** mecánicas definidas en esta spec. No hay referencia en `resources/`.
- **Sí:** añadir el juego al final del catálogo sin reemplazar mocks, como hizo la spec 01.
- **Sí:** vía de tren, 4 madrigueras en un seto y barriles que se hunden. Dan una disposición propia dentro del género.
- **No:** ranas, nenúfares, tortugas ni el nombre de un juego comercial. El título y el erizo son originales.
- **Sí:** rejilla de 20×15 celdas de 40 px. Llena 800×600 exacto y deja una fila para el HUD y otra para el tiempo.
- **Sí:** `lives` y `level` reales. Tres vidas y niveles infinitos encajan en `EngineStats` sin ampliarlo.
- **Sí:** saltar al seto fuera de una madriguera bloquea el salto en vez de matar. Es menos punitivo y diferencia el juego.
- **Sí:** posiciones de los objetos calculadas desde un `offset` por carril. Evita listas de objetos y hace el estado pequeño.
- **Sí:** multiplicador de velocidad con tope ×2. La dificultad crece sin volverse injugable.
- **Sí:** 30 s por intento. Impide esperar sin riesgo en la mediana.
- **No:** sonido. No hay audio aportado.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                                       | Mitigación                                                                                                       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners              | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                                 |
| `onStats` en cada frame provoca re-render a 60 fps                           | Emitir solo cuando cambia score, lives o level. El tiempo restante solo se dibuja en el canvas.                  |
| W, A, S o D tecleadas en el modal mueven el erizo                            | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio.             |
| `dt` gigante al volver de una pestaña oculta teletransporta coches o troncos | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`.                                                  |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`                      | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                      |
| El redondeo al saltar del río a tierra coloca al erizo sobre un coche        | El solape se comprueba en cada frame, también al aterrizar, y la muerte es coherente con lo que se ve.           |
| La repetición de tecla del sistema encadena saltos                           | Ignorar `keydown` con `repeat` y guardar como mucho un salto en cola.                                            |
| A partir de cierto nivel el río no deja huecos alcanzables                   | `period` siempre mayor que `len` en la tabla y multiplicador con tope ×2, que escala igual a todos los carriles. |
| Parecido excesivo con un juego comercial                                     | Personaje, tren, seto con 4 madrigueras, barriles y paleta nocturna propios. Sin nombres ni arte de terceros.    |

## Qué **no** entra en esta spec

- Sonido, insectos de bonus, vidas extra y enemigos en el río.
- Control táctil por deslizamiento.
- Borrar o reemplazar el mock `ranaria`.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
