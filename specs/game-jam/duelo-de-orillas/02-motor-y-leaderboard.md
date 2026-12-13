# SPEC GJ duelo-de-orillas 02 — Juego DUELO DE ORILLAS jugable con leaderboard

> **Estado:** borrador
> **Depende de:** SPEC 05, SPEC 06, `specs/game-jam/duelo-de-orillas/01-catalogo-y-portada.md`
> **Fecha:** 2026-12-12
> **Objetivo:** Crear DUELO DE ORILLAS, una carrera de cruces entre tu gelatina y una CPU sobre el mismo campo de carreteras y río, como motor TypeScript en el CRT de `/juegos/duelo-de-orillas/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

Nace del game jam «cruzar la carretera y el río sin convertirte en papilla».

Es el primer motor VERSUS de la plataforma. El rival es una CPU dentro del motor, porque la plataforma solo admite un jugador anónimo por partida. La puntuación sigue siendo solo la del jugador humano, y las rondas perdidas cuestan vidas para encajar en `EngineStats` sin ampliarlo. No hay referencia en `resources/`, así que esta spec define las mecánicas.

## Alcance

**Entra:**

- Motor `createDueloDeOrillasGame` en `lib/engines/duelo-de-orillas.ts`, sin globales, con las mecánicas descritas abajo.
- Datos en `lib/engines/duelo-de-orillas-data.ts`: constantes de rejilla, de la CPU y la tabla `LANES`.
- Rejilla de 20×15 celdas de 40 px, simétrica de arriba abajo.
- Fila 0: HUD. Fila 1: orilla norte. Filas 2–4: carretera norte. Fila 5: mediana. Filas 6–9: río. Fila 10: mediana. Filas 11–13: carretera sur. Fila 14: orilla sur.
- Gelatina del jugador (cyan) que sale de la orilla sur y cruza hacia la norte.
- Gelatina de la CPU (magenta) que sale de la orilla norte y cruza hacia la sur.
- Las dos saltan una celda por salto, con una animación de 100 ms, y no pueden ocupar la misma celda.
- Vehículos en 6 carriles que matan al contacto y troncos en 4 carriles de río que arrastran.
- Caer al agua o salir por un borde del río mata. La gelatina muerta reaparece en su orilla tras una animación «papilla» de 600 ms.
- Cada llegada a la orilla contraria es un cruce. Gana la ronda quien complete antes 3 cruces.
- Ganar una ronda sube la ronda, que acelera el tráfico un 10 % y afina a la CPU. Perder una ronda cuesta una vida y repite la misma ronda.
- CPU con decisiones periódicas, comprobación de seguridad por predicción y una probabilidad de error que baja con la ronda.
- Control con flechas y WASD, con `setKey` y con un salto en cola durante la animación.
- Mapeo a `EngineStats`: `score` = puntos del jugador, `lives` = vidas reales (empieza en 3), `level` = ronda actual.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ▲ ◀ ▼ ▶.
- Actualizar `resources/implemented-game.md` con la fila de `duelo-de-orillas`.

**Fuera de alcance (para futuras specs):**

- Dos jugadores humanos en el mismo teclado o en red.
- Empujones, objetos o poderes entre las gelatinas.
- Barriles que se hunden, tren o límite de tiempo.
- Sonido. No hay audio aportado en `resources/`.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Esta spec no cambia la base de datos. La fila de `games` la crea la spec 01, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
"duelo-de-orillas": {
  create: createDueloDeOrillasGame,
  controls: [
    { label: "▲", code: "ArrowUp", legend: "↑ W" },
    { label: "◀", code: "ArrowLeft", legend: "← A" },
    { label: "▼", code: "ArrowDown", legend: "↓ S" },
    { label: "▶", code: "ArrowRight", legend: "→ D SALTAR" },
  ],
},
```

La leyenda bajo el CRT queda `↑ W · ← A · ↓ S · → D SALTAR · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`.

Datos en `lib/engines/duelo-de-orillas-data.ts`:

```ts
export const COLS = 20;
export const ROWS = 15;
export const CELL = 40;
export const PLAYER_START = { col: 5, row: 14 };
export const CPU_START = { col: 14, row: 1 };
export const CROSSINGS_TO_WIN = 3;
export const HOP_MS = 100;
export const DEATH_MS = 600;
export const BANNER_MS = 1500;
export const SPEED_STEP = 0.1;
export const MAX_MULT = 2;
export const CPU_BASE_MS = 450,
  CPU_STEP_MS = 30,
  CPU_MIN_MS = 150;
export const CPU_BASE_ERR = 0.15,
  CPU_ERR_STEP = 0.02,
  CPU_MIN_ERR = 0.03;
export const CPU_LOOKAHEAD_MS = [0, 100, 200, 350];
export type LaneDef = {
  row: number;
  kind: "river" | "road";
  len: number;
  period: number;
  speed: number;
};
export const LANES: LaneDef[] = [/* tabla de abajo */];
```

Tabla `LANES` (velocidades de la ronda 1 en px/s; positivo hacia la derecha):

| Fila | Tipo  | Objeto       | `len` | `period` | `speed` |
| ---- | ----- | ------------ | ----- | -------- | ------- |
| 2    | calle | coche        | 60    | 260      | +100    |
| 3    | calle | camión       | 120   | 380      | −60     |
| 4    | calle | moto         | 40    | 300      | +150    |
| 6    | río   | tronco medio | 160   | 300      | −60     |
| 7    | río   | tronco largo | 200   | 360      | +80     |
| 8    | río   | tronco corto | 120   | 260      | −100    |
| 9    | río   | tronco medio | 160   | 320      | +70     |
| 11   | calle | moto         | 40    | 300      | −150    |
| 12   | calle | camión       | 120   | 380      | +60     |
| 13   | calle | coche        | 60    | 260      | −100    |

Estado del motor:

```ts
type Critter = {
  x: number;
  row: number;
  hop: { fromX: number; fromY: number; toX: number; toY: number; t: number } | null;
  dead: number; // ms restantes de animación «papilla», 0 si vive
  crossings: number;
};
// player: Critter, cpu: Critter, queued: string | null, cpuTimer,
// lanes: { def, offset }[], score, lives, round, bestRow,
// phase: "banner" | "playing" | "over", bannerT, bannerText
```

Reglas:

- Multiplicador de ronda: `mult = Math.min(MAX_MULT, 1 + SPEED_STEP * (round - 1))`.
- Cada carril guarda un `offset` que avanza `speed * mult * dt`. Cada objeto `i` está en `x = mod(offset + i * period, span) - len`, con `span` el menor múltiplo de `period` que cubre `800 + len`.
- En tierra, una gelatina ocupa una columna entera. En el río, `x` es continua y se suma la velocidad del tronco que la sostiene. Al saltar del río a tierra, `x` se redondea a la columna más cercana.
- Un salto no puede salir de las columnas 0..19. El jugador no baja de la fila 14 y la CPU no sube de la fila 1.
- Un salto cuyo destino está a menos de 40 px de la otra gelatina (o de su destino si está saltando) se cancela sin moverse.
- Un vehículo que solapa el hitbox de una gelatina (28 px de ancho centrado) la mata, también a mitad de salto.
- Aterrizar en el río sin tronco bajo el centro, o ser arrastrada fuera de 0..800, mata.
- Una gelatina muerta queda 600 ms como charco y reaparece en su orilla de salida. La del jugador reinicia `bestRow`.
- El jugador suma +10 cada vez que alcanza una fila más cercana a la orilla norte que `bestRow` en este intento.
- Llegar a la orilla contraria suma un cruce y devuelve la gelatina a su orilla de salida. Cada cruce del jugador suma `100 * round`.
- Con 3 cruces, la ronda termina. Si gana el jugador, suma `500 * round` y `round` sube en 1. Si gana la CPU, `lives` baja en 1 y `round` no cambia.
- Con 0 vidas la partida termina. Si no, empieza una fase `banner` de 1,5 s con `RONDA N`, los cruces a 0 y las dos gelatinas quietas en su salida. El tráfico sigue moviéndose.
- La puntuación se acota con `Math.min(score, 10_000_000)`.

CPU:

- Decide cada `Math.max(CPU_MIN_MS, CPU_BASE_MS - CPU_STEP_MS * (round - 1))` ms, solo si vive, no está saltando y la fase es `playing`.
- Candidatas en orden: avanzar (hacia la fila 14), esperar, lateral izquierda, lateral derecha y retroceder.
- Una candidata es segura si, en cada instante de `CPU_LOOKAHEAD_MS`, la posición prevista (con el arrastre del tronco) no solapa un vehículo con 8 px de margen y, en el río, queda sobre un tronco dentro de 20..780.
- La CPU elige la primera candidata segura. Si ninguna lo es, espera.
- Con probabilidad `Math.max(CPU_MIN_ERR, CPU_BASE_ERR - CPU_ERR_STEP * (round - 1))` por decisión, avanza sin comprobar.
- La CPU usa la misma función de salto y de colisión que el jugador.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Estética neón nocturna, dibujada en canvas sin assets: orillas de baldosa oscura, asfalto con líneas discontinuas blancas, medianas con bordillo magenta y río violeta oscuro con reflejos.
- Gelatinas: cuadrados redondeados de 30 px con un leve bamboleo de escala, dos ojos y brillo. Jugador cyan, CPU magenta.
- Vehículos como rectángulos de colores con faros en el lado de avance. Troncos marrones con vetas.
- Animación «papilla»: charco del color de la gelatina que se expande y se desvanece en 600 ms.
- HUD del canvas en la fila 0: `Score: N` a la izquierda, marcador `TÚ N · N CPU` con 3 puntos por lado en el centro y `Ronda: N` más una gelatina pequeña por vida a la derecha.
- Banners centrados de 1,5 s: `¡RONDA GANADA!` o `RONDA PERDIDA`, seguidos de `RONDA N`.
- Overlay final en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N`.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score`, `lives` o `level`. `onGameOver` una sola vez.
- En pausa, en `banner` o en game over no procesa entrada del jugador y vacía `queued`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`, y los `keydown` con `repeat`.
- `preventDefault` en flechas y WASD mientras se juega.
- `setKey` solo actúa en `down = true`. `KeyW/A/S/D` equivalen a `ArrowUp/Left/Down/Right`.
- Sin reinicio por tecla.
- `destroy` cancela el rAF y quita los listeners de teclado.
- Puntuación entera en 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Datos: crear `lib/engines/duelo-de-orillas-data.ts` con las constantes, `LaneDef` y `LANES` tipados. Verificar: `npm run lint` pasa.
3. Esqueleto: crear `lib/engines/duelo-de-orillas.ts` con el dibujo estático de las 15 filas, las dos gelatinas en su salida, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/duelo-de-orillas/jugar` muestra el campo y las dos gelatinas.
4. Entrada y salto del jugador: flechas, WASD y `setKey`, animación de 100 ms, salto en cola, límites y bloqueo por la otra gelatina, con los filtros de `input`/`textarea` y `preventDefault`. Verificar: la gelatina cyan salta con teclado y con la botonera emulada.
5. Tráfico y río: carriles con `offset`, colisión con vehículos, arrastre de troncos, agua y bordes, y animación «papilla» con reaparición. Verificar: la gelatina cyan muere al tocar un coche o caer al agua y reaparece en la orilla sur.
6. CPU: temporizador de decisión, candidatas, comprobación por predicción y probabilidad de error. Verificar: la CPU completa cruces sola y a veces muere.
7. Reglas: cruces, rondas, puntos, vidas, multiplicador, fase `banner` y `onStats`. Verificar: el HUD de la plataforma refleja score, vidas y ronda.
8. HUD del canvas, banners, overlay de GAME OVER y `onGameOver`. Verificar: al perder la tercera ronda se abre el modal con la misma puntuación.
9. Añadir la fila `duelo-de-orillas` (DUELO DE ORILLAS, VERSUS, magenta) a `resources/implemented-game.md`. Verificar: la tabla incluye la fila nueva.
10. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/duelo-de-orillas`.

## Criterios de aceptación

- [ ] `npm run build` y `npm run lint` terminan sin errores.
- [ ] En `/juegos/duelo-de-orillas/jugar` el CRT muestra las 15 filas descritas: HUD, orilla norte, 3 carriles, mediana, 4 carriles de río, mediana, 3 carriles y orilla sur.
- [ ] La gelatina cyan empieza en la columna 5 de la fila 14 y la magenta en la columna 14 de la fila 1.
- [ ] Cada pulsación de flecha, WASD o botón de la botonera mueve la gelatina cyan exactamente una celda.
- [ ] Mantener pulsada una tecla no encadena saltos.
- [ ] La gelatina cyan no sale por los laterales ni baja de la orilla sur.
- [ ] Las dos gelatinas nunca ocupan la misma celda, y un salto hacia la otra se cancela.
- [ ] Tocar un vehículo, caer al agua o ser arrastrada fuera del río mata a cualquiera de las dos gelatinas y muestra la animación «papilla».
- [ ] Una gelatina muerta reaparece en su orilla de salida tras 600 ms.
- [ ] Sobre un tronco, la gelatina se desplaza con él.
- [ ] La CPU cruza el campo sola, salta a troncos y espera ante el tráfico.
- [ ] En las primeras rondas la CPU muere alguna vez por error.
- [ ] Llegar a la orilla norte suma un cruce al jugador y `100 × ronda` puntos, y lo devuelve a la orilla sur.
- [ ] Avanzar a una fila nueva del intento suma exactamente 10 puntos, y volver a ella tras retroceder no suma.
- [ ] Completar 3 cruces antes que la CPU suma `500 × ronda`, muestra `¡RONDA GANADA!` y sube la ronda en 1.
- [ ] En la ronda 2 el tráfico va un 10 % más rápido que en la ronda 1.
- [ ] Si la CPU completa 3 cruces antes, se muestra `RONDA PERDIDA`, se pierde una vida y la ronda no cambia.
- [ ] Durante el banner `RONDA N` las gelatinas no se mueven y el marcador vuelve a `TÚ 0 · 0 CPU`.
- [ ] Al perder la tercera vida, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [ ] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [ ] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas, y Nivel muestra la ronda.
- [ ] PAUSA congela el juego, incluida la CPU, y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [ ] Un salto pulsado en pausa no se aplica al reanudar.
- [ ] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [ ] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [ ] JUGAR DE NUEVO empieza una partida con 0 puntos, 3 vidas, ronda 01 y el marcador a 0.
- [ ] Escribir en el input de iniciales del modal (incluidas W, A, S y D) no mueve la gelatina.
- [ ] Las flechas no hacen scroll de la página mientras se juega.
- [ ] Con emulación táctil aparece la botonera ▲ ◀ ▼ ▶ y funciona. En escritorio no aparece. La leyenda `↑ W · ← A · ↓ S · → D SALTAR · P PAUSA` se ve bajo el CRT.
- [ ] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [ ] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/duelo-de-orillas` sin reiniciar el servidor.
- [ ] Tras guardar, el récord y las partidas de DUELO DE ORILLAS en la tarjeta y el detalle reflejan la nueva fila.
- [ ] Los juegos mock (p. ej. `/juegos/gloton/jugar` y `/juegos/duelo-pixel/jugar`) siguen con la arena mock y el guardado simulado.
- [ ] La consola no muestra errores de hidratación en `/juegos/duelo-de-orillas/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** mecánicas definidas en esta spec. No hay referencia en `resources/`.
- **Sí:** añadir el juego al final del catálogo sin reemplazar mocks, como hizo la spec 01.
- **Sí:** rival CPU dentro del motor. La plataforma solo tiene un jugador anónimo y el leaderboard guarda una puntuación por partida.
- **No:** dos jugadores humanos. No hay forma de atribuir la puntuación y necesitaría otra botonera.
- **Sí:** sentidos opuestos sobre el mismo campo. Las gelatinas se cruzan y se estorban, lo que crea el duelo.
- **Sí:** bloqueo sin daño entre gelatinas. Añade táctica sin reglas de empuje.
- **Sí:** perder una ronda cuesta una vida y repite la ronda. Encaja en `EngineStats` sin ampliarlo y mantiene la dificultad ligada al progreso.
- **Sí:** `level` = ronda. Es la medida de progreso del jugador.
- **Sí:** CPU por predicción simple con error decreciente. Es barata, legible y su dificultad se ajusta con dos constantes.
- **No:** CPU con búsqueda de caminos completa. Sería imbatible y subiría el esfuerzo.
- **Sí:** campo simétrico sin barriles ni tren. Iguala las condiciones de los dos rivales y mantiene el esfuerzo en M.
- **Sí:** solo puntúa el jugador. La puntuación de la CPU solo decide la ronda.
- **No:** sonido. No hay audio aportado.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.

## Riesgos

| Riesgo                                                             | Mitigación                                                                                                            |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners    | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                                      |
| `onStats` en cada frame provoca re-render a 60 fps                 | Emitir solo cuando cambia score, lives o level. El marcador de cruces solo se dibuja en el canvas.                    |
| W, A, S o D tecleadas en el modal mueven la gelatina               | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio.                  |
| `dt` gigante al volver de una pestaña oculta descoloca a la CPU    | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`. El temporizador de la CPU usa el mismo `dt`.          |
| La CPU es imbatible o demasiado torpe                              | Intervalo y error en constantes de `duelo-de-orillas-data.ts`, ajustables sin tocar la lógica.                        |
| Las dos gelatinas se bloquean mutuamente para siempre en un carril | La CPU prueba laterales y retroceso cuando avanzar no es posible, y el tráfico cambia la situación en pocos segundos. |
| La CPU y el jugador usan reglas de colisión distintas              | Una sola función de salto y de colisión compartida por las dos gelatinas.                                             |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`            | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                           |

## Qué **no** entra en esta spec

- Dos jugadores humanos, empujones y poderes.
- Barriles que se hunden, tren y límite de tiempo.
- Sonido.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
