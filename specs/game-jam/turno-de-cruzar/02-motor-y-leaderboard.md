# SPEC GJ turno-de-cruzar 02 — Juego TURNO DE CRUZAR jugable con leaderboard

> **Estado:** borrador
> **Depende de:** SPEC 05, SPEC 06, `specs/game-jam/turno-de-cruzar/01-catalogo-y-portada.md`
> **Fecha:** 2026-12-12
> **Objetivo:** Crear TURNO DE CRUZAR, un puzle por turnos en el que un caracol cruza carriles con el mínimo de movimientos, como motor TypeScript en el CRT de `/juegos/turno-de-cruzar/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

Rompe el patrón de los motores anteriores en un punto: el mundo no avanza con el tiempo, sino por turnos. El bucle de rAF solo anima las transiciones. Cada nivel se genera al azar y un solucionador por búsqueda en anchura (BFS) garantiza que tiene solución y calcula el «par», el mínimo de turnos. No hay referencia en `resources/`, así que esta spec define las mecánicas. El contrato `GameEngine` no cambia.

## Alcance

**Entra:**

- Motor `createTurnoDeCruzarGame` en `lib/engines/turno-de-cruzar.ts`, sin globales, con las mecánicas descritas abajo.
- Datos y generación en `lib/engines/turno-de-cruzar-data.ts`: constantes, tipos, `generateLevel` y `solveLevel`, como funciones puras sin estado.
- Tablero de 12 columnas de 40 px y hasta 13 filas, a la izquierda del lienzo. Panel de datos a la derecha.
- Cada nivel tiene una fila de salida abajo, una fila de meta arriba y entre 3 y 8 carriles, con una fila segura cada 2 carriles.
- Carriles de carretera con vehículos de 1 a 3 casillas y carriles de río con troncos de 2 a 4 casillas, en cintas cíclicas de 12 casillas.
- Cada acción del caracol (mover o esperar) es un turno. Tras cada turno, cada carril avanza una casilla en su sentido. Los carriles lentos avanzan cada 2 turnos.
- Un vehículo sobre el caracol lo aplasta. El agua sin tronco lo ahoga. Un tronco que lo saca del tablero lo ahoga.
- Cada nivel generado tiene solución garantizada y su par calculado por BFS.
- Puntos al superar un nivel según los turnos usados frente al par, multiplicados por el nivel, con bonus por cruce perfecto.
- Silueta tenue de la posición de cada vehículo y tronco en el turno siguiente.
- Control con flechas, WASD y Espacio (esperar), con `setKey`.
- Mapeo a `EngineStats`: `score` = puntos, `lives` = vidas reales (empieza en 3), `level` = nivel actual.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ▲ ◀ ▼ ▶ ESPERAR.
- Actualizar `resources/implemented-game.md` con la fila de `turno-de-cruzar`.

**Fuera de alcance (para futuras specs):**

- Deshacer turnos, niveles diseñados a mano, semillas compartidas y modo diario.
- Carriles de velocidad 2 o más casillas por turno.
- Límite de tiempo por nivel o por turno.
- Sonido. No hay audio aportado en `resources/`.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Esta spec no cambia la base de datos. La fila de `games` la crea la spec 01, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"turno-de-cruzar": {
  create: createTurnoDeCruzarGame,
  controls: [
    { label: "▲", code: "ArrowUp", legend: "↑ W" },
    { label: "◀", code: "ArrowLeft", legend: "← A" },
    { label: "▼", code: "ArrowDown", legend: "↓ S" },
    { label: "▶", code: "ArrowRight", legend: "→ D MOVER" },
    { label: "ESPERAR", code: "Space", legend: "ESPACIO ESPERAR" },
  ],
},
```

La leyenda bajo el CRT queda `↑ W · ← A · ↓ S · → D MOVER · ESPACIO ESPERAR · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`.

Datos en `lib/engines/turno-de-cruzar-data.ts`:

```ts
export const COLS = 12;
export const CELL = 40;
export const BOARD_X = 40;
export const MAX_LANES = 8;
export const PERIOD = 24; // mcm de 12 casillas y carriles lentos cada 2 turnos
export const START_COL = 5;
export const TURN_ANIM_MS = 120;
export const DEATH_MS = 600;
export type RowKind = "safe" | "road" | "river";
export type Row = { kind: RowKind; cells: boolean[]; dir: 1 | -1; every: 1 | 2 };
export type Level = { rows: Row[]; par: number }; // rows[0] = salida, última = meta
```

En un carril, `cells[i] = true` significa vehículo (carretera) o tronco (río). En las filas seguras, `cells` está vacío.

Generación (`generateLevel(level)`):

- Carriles: `Math.min(MAX_LANES, 2 + level)`.
- Filas de abajo arriba: salida, y después grupos de 2 carriles separados por una fila segura, y por último la meta. Con 8 carriles salen 13 filas.
- Desde el nivel 3, cada carril es de río con probabilidad 0,4. Si no, es de carretera.
- Desde el nivel 4, cada carril es lento (`every = 2`) con probabilidad 0,3.
- El sentido alterna entre carriles consecutivos. El del primero es aleatorio.
- Carretera: entre 2 y 4 vehículos de 1 a 3 casillas sin solaparse, con al menos 5 casillas libres y un hueco cíclico de 3 casillas seguidas.
- Río: entre 2 y 3 troncos de 2 a 4 casillas, separados por al menos una casilla de agua y con al menos 3 casillas de agua.
- `solveLevel` calcula el par. Si no hay solución, se regenera hasta 50 veces. Si las 50 fallan, se genera con un carril menos.

Solucionador (`solveLevel(rows)`):

- BFS sobre estados `(fila, columna, t % PERIOD)` desde `(0, START_COL, 0)`, con las 5 acciones y las mismas reglas de turno del motor.
- Como mucho hay 13 × 12 × 24 = 3.744 estados, así que la búsqueda es instantánea.
- Devuelve el número mínimo de turnos hasta la fila de meta, o `null` si no se alcanza.

Estado del motor:

```ts
// level: Level, levelNum, t (turnos desde el inicio del intento), turns,
// player: { row, col }, prev (posiciones para interpolar), animT, queued: string | null,
// score, lives, phase: "idle" | "anim" | "dying" | "cleared" | "over", phaseT, bannerText
```

Reglas de un turno:

- Una carretera o un río ocupan la columna `c` en el turno `t` si `cells[mod(c - dir * Math.floor(t / every), 12)]` es `true`.
- Una acción que saca al caracol por los laterales o por debajo de la salida se descarta y no gasta turno.
- 1. El caracol se mueve a la casilla destino, o se queda si espera. Si cae sobre un vehículo del turno `t` muere aplastado. Si cae al agua del turno `t` muere ahogado.
- 2. `t` y `turns` suben en 1. Los carriles que toca mover en este turno avanzan.
- 3. Si el caracol está en un río y su carril se ha movido, se desplaza una columna con el tronco. Si sale de 0..11, muere ahogado.
- 4. Si ahora hay un vehículo sobre el caracol, muere aplastado.
- 5. Si el caracol está en la fila de meta, el nivel se supera.
- Superar un nivel suma `Math.max(100, 1000 - 100 * (turns - par)) * levelNum`. Si `turns === par`, suma además `500 * levelNum` y muestra `¡PERFECTO!`.
- Tras 1 s en `cleared`, se genera el nivel siguiente y el caracol vuelve a la salida con `t = 0` y `turns = 0`.
- Al morir, el juego entra en `dying` 600 ms. Después se resta una vida. Con 0 vidas la partida termina. Si no, se repite el mismo nivel con `t = 0` y `turns = 0`.
- La puntuación se acota con `Math.min(score, 10_000_000)`.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Tablero en `x = 40..520`, centrado en vertical. Panel en `x = 560..780`.
- Estética de plano técnico, dibujada en canvas sin assets: fondo azul marino, cuadrícula cyan fina, carreteras gris pizarra, ríos azul medio, vehículos como fichas de colores con una flecha de sentido y troncos marrones con vetas.
- Cada carril muestra una flecha de sentido a ambos lados del tablero. Los carriles lentos llevan además la marca `½`.
- La posición de vehículos y troncos en el turno siguiente se dibuja como contorno al 25 % de opacidad.
- Caracol: concha en espiral cyan claro y cuerpo verde pálido, mirando hacia el último movimiento.
- Animación «papilla»: la concha se agrieta y salpica manchas verdes durante 600 ms.
- Cada turno interpola caracol y carriles durante 120 ms. Una acción pulsada durante la animación se guarda en `queued` (como mucho una).
- Panel del canvas: `NIVEL`, `TURNOS`, `PAR`, `VIDAS` y `PUNTOS`, en monospace.
- Banner centrado de 1 s al superar un nivel: `NIVEL SUPERADO` o `¡PERFECTO!`.
- Overlay final en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y vacía `queued`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`, y los `keydown` con `repeat`.
- `preventDefault` en flechas, WASD y Espacio mientras se juega.
- `setKey` solo actúa en `down = true`. `KeyW/A/S/D` equivalen a `ArrowUp/Left/Down/Right`.
- Sin reinicio por tecla.
- `destroy` cancela el rAF y quita los listeners de teclado.
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Datos: crear `lib/engines/turno-de-cruzar-data.ts` con las constantes y los tipos `RowKind`, `Row` y `Level`. Verificar: `npm run lint` pasa.
3. Solucionador: añadir `solveLevel` con la regla de ocupación y las 5 acciones. Verificar: con un nivel escrito a mano de un solo carril vacío, el par es 2.
4. Generador: añadir `generateLevel` con las reglas de carriles, sentidos, lentos y huecos, y el reintento hasta 50 veces. Verificar: generar 200 niveles del 1 al 10 en la consola del navegador no devuelve ninguno sin par.
5. Esqueleto: crear `lib/engines/turno-de-cruzar.ts` con el dibujo del tablero, el panel, el caracol en la salida, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/turno-de-cruzar/jugar` muestra un nivel 1 con su par en el panel.
6. Turnos y entrada: flechas, WASD, Espacio y `setKey`, resolución de un turno y animación de 120 ms con `queued`, con los filtros de `input`/`textarea` y `preventDefault`. Verificar: cada pulsación avanza los carriles una casilla y TURNOS sube en 1.
7. Reglas: aplastado, ahogado, arrastre del tronco, meta, puntos, vidas, paso de nivel y `onStats`. Verificar: el HUD de la plataforma refleja score, vidas y nivel.
8. Ayudas visuales: flechas de sentido, marca `½` y contornos del turno siguiente. Verificar: el contorno coincide con la posición tras pulsar Espacio.
9. Animación «papilla», banners, overlay de GAME OVER y `onGameOver`. Verificar: al perder la última vida se abre el modal con la misma puntuación.
10. Añadir la fila `turno-de-cruzar` (TURNO DE CRUZAR, PUZZLE, cyan) a `resources/implemented-game.md`. Verificar: la tabla incluye la fila nueva.
11. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/turno-de-cruzar`.

## Criterios de aceptación

- [ ] `npm run build` y `npm run lint` terminan sin errores.
- [ ] En `/juegos/turno-de-cruzar/jugar` el CRT muestra el tablero de 12 columnas a la izquierda y el panel `NIVEL`, `TURNOS`, `PAR`, `VIDAS` y `PUNTOS` a la derecha.
- [ ] El nivel 1 tiene 3 carriles, todos de carretera, y una fila segura tras los 2 primeros.
- [ ] Desde el nivel 6 los niveles tienen 8 carriles y 13 filas.
- [ ] Sin pulsar nada, ningún vehículo ni tronco se mueve.
- [ ] Cada acción (mover o esperar) sube TURNOS en 1 y avanza una casilla cada carril normal.
- [ ] Un carril marcado con `½` avanza una casilla cada 2 turnos.
- [ ] Una acción hacia un lateral o por debajo de la salida no gasta turno.
- [ ] Mantener pulsada una tecla no encadena turnos.
- [ ] Un vehículo que ocupa la casilla del caracol lo aplasta y muestra la animación «papilla».
- [ ] Moverse al agua ahoga al caracol. Sobre un tronco, el caracol avanza con él.
- [ ] Un tronco que saca al caracol del tablero lo ahoga.
- [ ] Los contornos tenues muestran exactamente dónde estarán vehículos y troncos tras el siguiente turno.
- [ ] Ningún nivel generado deja de tener solución, y el PAR del panel es alcanzable.
- [ ] Cruzar en exactamente PAR turnos suma `1500 × nivel` y muestra `¡PERFECTO!`.
- [ ] Cruzar con k turnos de más suma `max(100, 1000 − 100 × k) × nivel`.
- [ ] Morir resta una vida y repite el mismo nivel con TURNOS a 0.
- [ ] Al perder la tercera vida, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [ ] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [ ] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas.
- [ ] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [ ] Una acción pulsada en pausa no se aplica al reanudar.
- [ ] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [ ] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [ ] JUGAR DE NUEVO empieza una partida con 0 puntos, 3 vidas y un nivel 01 nuevo.
- [ ] Escribir en el input de iniciales del modal (incluidas W, A, S, D y espacios) no mueve el caracol ni gasta turnos.
- [ ] Las flechas y Espacio no hacen scroll de la página mientras se juega.
- [ ] Con emulación táctil aparece la botonera ▲ ◀ ▼ ▶ ESPERAR y funciona. En escritorio no aparece. La leyenda `↑ W · ← A · ↓ S · → D MOVER · ESPACIO ESPERAR · P PAUSA` se ve bajo el CRT.
- [ ] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [ ] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/turno-de-cruzar` sin reiniciar el servidor.
- [ ] Tras guardar, el récord y las partidas de TURNO DE CRUZAR en la tarjeta y el detalle reflejan la nueva fila.
- [ ] Los juegos mock (p. ej. `/juegos/gloton/jugar`) siguen con la arena mock y el guardado simulado.
- [ ] La consola no muestra errores de hidratación en `/juegos/turno-de-cruzar/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** mecánicas definidas en esta spec. No hay referencia en `resources/`.
- **Sí:** añadir el juego al final del catálogo sin reemplazar mocks, como hizo la spec 01.
- **Sí:** mundo por turnos. Convierte el tema en un puzle de cálculo y lo separa del juego de reflejos del jam.
- **Sí:** niveles generados con BFS. Garantiza solución y da un par objetivo sin diseñar niveles a mano.
- **No:** niveles diseñados a mano. Subirían el esfuerzo a L y se agotarían.
- **Sí:** cintas cíclicas de 12 casillas y carriles lentos cada 2 turnos. El estado del mundo se repite cada 24 turnos y la BFS queda acotada.
- **No:** carriles de 2 casillas por turno. Obligan a comprobar casillas atravesadas y complican la BFS.
- **Sí:** contornos del turno siguiente. El juego es determinista y la información visible hace justo el puzle.
- **No:** deshacer turnos. Haría trivial el par y quitaría sentido a las vidas.
- **Sí:** `lives` y `level` reales. Tres vidas y niveles infinitos encajan en `EngineStats` sin ampliarlo.
- **Sí:** la acción inválida no gasta turno. Un toque en el borde no debe castigar.
- **Sí:** archivo `turno-de-cruzar-data.ts` con generador y solucionador puros. Separa la lógica de niveles del dibujo y mantiene los pasos pequeños.
- **No:** sonido. No hay audio aportado.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                                | Mitigación                                                                                                    |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners       | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                              |
| `onStats` en cada frame provoca re-render a 60 fps                    | Emitir solo cuando cambia score, lives o level. TURNOS y PAR solo se dibujan en el canvas.                    |
| Teclas del modal (W, A, S, D, espacio) mueven el caracol              | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio.          |
| `dt` gigante al volver de una pestaña oculta salta la animación       | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`. La lógica es por turnos y no depende de `dt`. |
| El solucionador y el motor aplican reglas distintas y el par es falso | Una sola función de ocupación y de resolución de turno en `turno-de-cruzar-data.ts`, usada por los dos.       |
| El generador no encuentra nivel con solución y bloquea el hilo        | Máximo 50 intentos y después un carril menos. Cada BFS recorre como mucho 3.744 estados.                      |
| La repetición de tecla del sistema gasta turnos sin querer            | Ignorar `keydown` con `repeat` y guardar como mucho una acción en cola.                                       |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`               | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                   |

## Qué **no** entra en esta spec

- Deshacer turnos, niveles a mano, semillas y modo diario.
- Carriles rápidos y límites de tiempo.
- Sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
