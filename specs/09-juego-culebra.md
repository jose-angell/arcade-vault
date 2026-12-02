# SPEC 09 — Juego CULEBRA jugable con leaderboard

> **Estado:** implementado
> **Depende de:** SPEC 05, SPEC 06
> **Fecha:** 2026-12-01
> **Objetivo:** Crear CULEBRA, una serpiente que come frutas sobre una rejilla, como motor TypeScript en el CRT de `/juegos/culebra/jugar`, con HUD real y leaderboard en Supabase.

## Por qué existe

`resources/snake-assets` solo trae un atlas de frutas, sin `game.js`. No hay original que portar, así que esta spec define las mecánicas en lugar de copiarlas. El resto sigue el patrón de SPEC 05 y SPEC 08 sin ampliar el contrato.

## Alcance

**Entra:**

- Motor `createCulebraGame` en `lib/engines/culebra.ts`, sin globales, con las mecánicas descritas abajo.
- Datos en `lib/engines/culebra-data.ts`: `FRUIT_FRAMES` con los 22 recortes de `resources/snake-assets/sprites.js` y las constantes del tablero y la velocidad.
- Tablero de 20×15 celdas de 40 px, que llena el lienzo 800×600 sin letterbox.
- Serpiente inicial de 3 celdas en el centro, avanzando hacia la derecha desde el primer frame.
- Movimiento por pasos fijos: 150 ms en el nivel 1, 10 ms menos por nivel y un mínimo de 60 ms.
- Una fruta en pantalla, en una celda libre al azar, con un recorte al azar de `FRUIT_FRAMES`.
- Comer una fruta alarga la serpiente una celda y suma 10 × nivel.
- El nivel sube cada 5 frutas.
- Chocar con una pared o con el propio cuerpo termina la partida.
- Llenar las 300 celdas termina la partida con victoria.
- Control con flechas y WASD, con `setKey` y con una cola de hasta 2 giros que ignora el giro de 180°.
- Mapeo a `EngineStats`: `score` = puntos, `lives` = 1 fijo, `level` = 1 + frutas / 5 (entero).
- Asset `public/games/culebra/fruits.png`, copiado de `resources/snake-assets/fruits.png`.
- Registro en `ENGINES` (`lib/engines/index.ts`) con los `controls` ▲ ◀ ▼ ▶.
- Migración `supabase/migrations/<versión asignada por Supabase>_juego_culebra.sql`: borra la fila `serpentina` e inserta `culebra` con el `sort_order` 3.
- Portada `.cover-culebra` en `app/globals.css` y borrado de `.cover-snake`.

**Fuera de alcance (para futuras specs):**

- Sonido. Los assets no traen audio.
- Filas plana y fotográfica de `fruits.png`.
- Frutas con valores distintos, obstáculos, bordes atravesables y modos de juego.
- Varias vidas y reaparición tras chocar.
- Control táctil por deslizamiento. La botonera ▲ ◀ ▼ ▶ cubre el táctil.
- Cambios en `GamePlayer`, `saveScore`, el salón o el detalle: ya son genéricos.
- Anti-trampas, autenticación y puntuaciones por jugador.
- Tests automatizados.

## Modelo de datos

Migración (hereda el `sort_order` del mock `serpentina`, que tiene 0 puntuaciones):

```sql
delete from public.games where id = 'serpentina';

insert into public.games (id, title, short, long, cat, cover, color, sort_order)
values (
  'culebra',
  'CULEBRA',
  'Come fruta, crece y no te muerdas la cola.',
  'Guía a la culebra por la rejilla y devora la fruta que aparece. Cada bocado la alarga una celda, y cada cinco frutas sube el nivel y acelera el paso. Un choque contra la pared o contra tu cuerpo y se acabó.',
  'ARCADE',
  'cover-culebra',
  'green',
  3
);
```

- El `delete` va antes del `insert` por el `unique` de `sort_order`.
- Antes de aplicar, se verifica con `select` que `serpentina` tiene 0 filas en `scores` (la FK no tiene cascada).
- El esquema no cambia, así que no se regenera `lib/supabase/database.types.ts`.

Registro en `lib/engines/index.ts`:

```ts
culebra: {
  create: createCulebraGame,
  controls: [
    { label: "▲", code: "ArrowUp", legend: "↑ W" },
    { label: "◀", code: "ArrowLeft", legend: "← A" },
    { label: "▼", code: "ArrowDown", legend: "↓ S" },
    { label: "▶", code: "ArrowRight", legend: "→ D GIRAR" },
  ],
},
```

La leyenda bajo el CRT queda `↑ W · ← A · ↓ S · → D GIRAR · P PAUSA`. `controlsLegend` (`components/touch-controls.tsx`) añade `P PAUSA`.

Datos en `lib/engines/culebra-data.ts`:

```ts
export const COLS = 20;
export const ROWS = 15;
export const CELL = 40;
export const FRUITS_PER_LEVEL = 5;
export const BASE_STEP_MS = 150;
export const STEP_DEC_MS = 10;
export const MIN_STEP_MS = 60;
export const FRUIT_FRAMES: { x: number; y: number; w: number; h: number }[] = [
  { x: 34, y: 136, w: 110, h: 160 },
  // … los 22 recortes de sprites.js, en el mismo orden
];
```

Estado del motor:

```ts
type Cell = { x: number; y: number };
// snake: Cell[] (cabeza en [0]), dir y dirQueue (máx. 2), fruit: Cell,
// fruitFrame: number, fruits, score, level, acc (ms acumulados), over, won
```

Reglas:

- Cada paso mueve la cabeza una celda en `dir`, tomando antes el primer giro de `dirQueue`.
- Un giro opuesto a la última dirección encolada (o a `dir`) se descarta.
- Si la nueva cabeza sale de 0..19 × 0..14 o cae sobre el cuerpo, la partida termina. La cola que se va a retirar en ese paso no cuenta como cuerpo.
- Si la cabeza cae en la fruta, la serpiente no retira la cola, suma `10 * level`, incrementa `fruits` y recalcula `level = 1 + Math.floor(fruits / 5)`.
- La fruta nueva se coloca en una celda libre al azar. Si no queda ninguna, la partida termina con victoria.
- Paso actual: `Math.max(MIN_STEP_MS, BASE_STEP_MS - STEP_DEC_MS * (level - 1))`.

Convenciones del motor:

- Lienzo lógico 800×600 a escala 1:1, sin letterbox. Todo el dibujo usa las constantes y `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, nunca `canvas.width`.
- Tablero ajedrezado oscuro de dos tonos. Serpiente en bloques verdes con 2 px de separación. Cabeza más clara con dos ojos orientados según `dir`.
- La fruta se dibuja desde `fruits.png` escalada a 36 px de alto, con su proporción y centrada en la celda. `imageSmoothingEnabled = false` para mantener el pixel-art.
- La imagen se carga con `new Image()` desde `/games/culebra/fruits.png`. Hasta que carga, la fruta se dibuja como un cuadrado rojo, y `destroy` anula `onload`.
- La lógica avanza con un acumulador de pasos fijos. El dibujo va a la frecuencia de rAF.
- HUD del canvas en una franja translúcida sobre la fila superior: `Score: N` a la izquierda y `Nivel: N` a la derecha.
- Overlays finales en monospace sobre `rgba(0,0,0,0.6)`: `GAME OVER` / `PUNTAJE: N` al perder y `¡TABLERO COMPLETO!` / `PUNTAJE: N` al ganar.
- `dt` con tope de 50 ms y `lastTime` reiniciado en `resume`.
- `onStats` solo cuando cambia `score` o `level` (`lives` siempre 1). `onGameOver` una sola vez.
- En pausa o game over no procesa entrada y vacía `dirQueue`.
- Ignora eventos de teclado cuyo `target` sea `input` o `textarea`.
- `preventDefault` en flechas y WASD mientras se juega.
- `setKey` solo actúa en `down = true`. `KeyW/A/S/D` equivalen a `ArrowUp/Left/Down/Right`.
- Sin reinicio por tecla.
- `destroy` cancela el rAF, quita los listeners de teclado y anula `onload`.
- Puntuación entera. El máximo teórico es menor de 30.000, dentro de 0..10.000.000.

## Plan de implementación

1. Leer en `node_modules/next/dist/docs/` las guías de componentes cliente y Cache Components, como exige `AGENTS.md`.
2. Asset: copiar `resources/snake-assets/fruits.png` a `public/games/culebra/fruits.png`. Verificar: `/games/culebra/fruits.png` responde 200 en el servidor de desarrollo.
3. Portada: añadir `.cover-culebra` en `app/globals.css` con `/frontend-design`, partiendo del estilo de `.cover-snake` en verde. Verificar: la clase se ve en un elemento de prueba.
4. Migración: verificar con `select` que `serpentina` tiene 0 puntuaciones, crear `supabase/migrations/<versión asignada por Supabase>_juego_culebra.sql`, aplicarla con `apply_migration` y renombrar el archivo a la versión asignada. Borrar `.cover-snake` de `app/globals.css`. Verificar con `list_migrations`, `get_advisors` y la biblioteca: CULEBRA aparece en tercera posición con su portada y ya no existe SERPENTINA.
5. Datos: crear `lib/engines/culebra-data.ts` con las constantes y `FRUIT_FRAMES` tipados. Verificar: `npm run lint` pasa.
6. Esqueleto del motor: crear `lib/engines/culebra.ts` con la carga de `fruits.png`, el dibujo del tablero, la serpiente inicial y una fruta, el bucle con rAF y el ciclo de vida (`pause`, `resume`, `restart`, `end`, `destroy`). Registrarlo en `lib/engines/index.ts` con sus `controls`. Verificar: `/juegos/culebra/jugar` muestra el tablero, la serpiente y una fruta del atlas.
7. Movimiento y entrada: acumulador de pasos, `dirQueue`, flechas, WASD y `setKey`, con los filtros de `input`/`textarea` y `preventDefault`. Verificar: la serpiente avanza y gira con teclado y con la botonera emulada.
8. Reglas: comer, crecer, puntuación, nivel, velocidad, colisiones con pared y cuerpo, recolocación de la fruta y `onStats`. Verificar: el HUD de la plataforma refleja score y nivel.
9. HUD del canvas, overlays de GAME OVER y de victoria, y `onGameOver`. Verificar: al chocar se abre el modal con la misma puntuación final.
10. Revalidar el tag `games` (o reiniciar el servidor de desarrollo) y guardar una puntuación con `TEST_01`. Verificar: la fila aparece en el salón y en `/juegos/culebra`.

## Criterios de aceptación

- [x] `npm run build` y `npm run lint` terminan sin errores.
- [x] La biblioteca muestra CULEBRA en tercera posición con portada `.cover-culebra`, y ya no existe SERPENTINA. `/juegos/serpentina` da 404.
- [x] `get_advisors` de seguridad no reporta avisos nuevos tras la migración.
- [x] En `/juegos/culebra/jugar` el CRT muestra un tablero de 20×15 celdas, una serpiente de 3 celdas avanzando a la derecha y una fruta pixel-art de `fruits.png`.
- [x] La serpiente avanza una celda cada 150 ms en el nivel 1.
- [x] Flechas, WASD y la botonera ▲ ◀ ▼ ▶ giran la serpiente.
- [x] Pulsar la dirección opuesta a la de avance no la invierte ni termina la partida.
- [x] Dos giros pulsados dentro del mismo paso se aplican ambos, en pasos consecutivos.
- [x] Comer una fruta alarga la serpiente una celda y suma exactamente 10 × nivel.
- [x] La fruta nueva nunca aparece sobre la serpiente.
- [x] Tras 5 frutas el nivel pasa a 02 y el paso baja a 140 ms. A partir del nivel 10 el paso se queda en 60 ms.
- [x] Chocar con cualquiera de las cuatro paredes termina la partida.
- [x] Chocar con el propio cuerpo termina la partida. Avanzar a la celda que deja la cola en ese paso no la termina.
- [x] Al chocar, el canvas dibuja GAME OVER / PUNTAJE: N y se abre el modal con la misma puntuación.
- [x] Las frutas se dibujan nítidas (sin suavizado) y sin deformarse.
- [x] El canvas es nítido con `devicePixelRatio` 2 y llena el `.crt-screen` sin deformarse.
- [x] El HUD de la plataforma (Puntuación, Vidas, Nivel) coincide con el del canvas, y Vidas muestra un solo ♥.
- [x] PAUSA congela el juego y REANUDAR continúa sin saltos. `P` y `Esc` hacen lo mismo.
- [x] Un giro pulsado en pausa no se aplica al reanudar.
- [x] Cambiar de pestaña o de ventana pausa el juego automáticamente.
- [x] FIN abre el modal con la puntuación actual y el juego deja de responder a teclas.
- [x] JUGAR DE NUEVO empieza una partida con 0 puntos, nivel 01 y la serpiente de 3 celdas en el centro.
- [x] Escribir en el input de iniciales del modal (incluidas W, A, S y D) no mueve la serpiente.
- [x] Las flechas no hacen scroll de la página mientras se juega.
- [x] Con emulación táctil aparece la botonera ▲ ◀ ▼ ▶ y funciona. En escritorio no aparece. La leyenda se ve bajo el CRT.
- [x] Al salir con SALIR y volver a entrar hay una sola instancia, también en dev con Strict Mode, y sin errores en consola.
- [x] Guardar con iniciales `TEST_01` muestra ▸ PUNTUACIÓN GUARDADA_ y la fila aparece en el salón y en `/juegos/culebra` sin reiniciar el servidor.
- [x] Tras guardar, el récord y las partidas de CULEBRA en la tarjeta y el detalle reflejan la nueva fila.
- [x] Los demás juegos mock (p. ej. `/juegos/gloton/jugar`) siguen con la arena mock y el guardado simulado.
- [x] La consola no muestra errores de hidratación en `/juegos/culebra/jugar`.

## Decisiones

- **Sí:** motor TypeScript con `create`/`destroy`, registrado en `ENGINES`. Sin globales, limpia rAF y listeners y se comunica con la plataforma.
- **No:** iframe o HTML suelto. No comunica puntuación ni vidas.
- **No:** pegar el JS en un `useEffect`. Globales y listeners difíciles de limpiar.
- **Sí:** reemplazar el mock `serpentina` con el id propio `culebra`. Evita dos serpientes en la biblioteca y el mock no tiene puntuaciones.
- **Sí:** mecánicas definidas en esta spec. La referencia solo aporta el atlas de frutas.
- **Sí:** tablero de 20×15 celdas de 40 px. Llena 800×600 exacto y las frutas se leen bien.
- **No:** bordes atravesables. Las paredes que matan son la regla clásica del género y simplifican la colisión.
- **Sí:** `lives` fijo en 1. Una sola vida es la regla del género y no hace falta ampliar `EngineStats`.
- **No:** varias vidas con reaparición. Cambiaría la longitud o la posición de forma arbitraria.
- **Sí:** nivel cada 5 frutas con paso de 150 a 60 ms. Da progresión visible en el HUD y una dificultad acotada.
- **Sí:** 10 × nivel por fruta. Premia aguantar a velocidades altas.
- **No:** valor distinto por fruta. Añade una tabla sin cambiar el juego.
- **Sí:** fila pixel-art de `fruits.png` con fruta al azar. Es la fila que ya mapea `sprites.js`.
- **No:** usar los nombres de `sprites.js`. No coinciden con los dibujos (p. ej. `banana` recorta una manzana), así que `FRUIT_FRAMES` es una lista sin nombres.
- **Sí:** serpiente dibujada con bloques y ojos. Los assets no traen sprite de serpiente.
- **Sí:** cola de 2 giros e ignorar el giro de 180°. Evita perder pulsaciones rápidas y suicidios por doble tecla.
- **Sí:** flechas y WASD. Cubre las dos manos habituales sin coste.
- **No:** sonido. No hay archivos de audio en los assets.
- **Sí:** victoria al llenar el tablero. Es el único final posible y deja la puntuación lista para guardar.
- **Sí:** HUD en canvas y en plataforma.
- **Sí:** el modal de la plataforma decide el fin de partida y el reinicio. Ninguna tecla del juego reinicia.
- **Sí:** guardado real vía `saveScore`, que valida contra `ENGINES`. Sin cambios en la capa de datos.
- **Sí:** aspecto propio en pixel-art, sin recolorear con el neón de la plataforma.

## Riesgos

| Riesgo                                                                            | Mitigación                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Strict Mode monta el efecto dos veces y duplica rAF o listeners                   | `destroy()` cancela el rAF y quita los listeners. Hay un criterio de aceptación.                                                                                                                                                                                                                 |
| `onStats` en cada frame provoca re-render a 60 fps                                | Emitir solo cuando cambia score o level.                                                                                                                                                                                                                                                         |
| W, A, S o D tecleadas en el modal mueven la serpiente                             | Ignorar eventos con `target` `input`/`textarea` y no procesar entrada en game over. Hay un criterio de aceptación.                                                                                                                                                                               |
| `dt` gigante al volver de una pestaña oculta ejecuta muchos pasos de golpe        | Tope de 50 ms, auto-pausa y reinicio de `lastTime` en `resume`.                                                                                                                                                                                                                                  |
| El bitmap mide 800 × dpr y el dibujo usa `canvas.width`                           | El motor usa las constantes 800×600 y `setTransform(dpr…)`.                                                                                                                                                                                                                                      |
| El suavizado emborrona el pixel-art al escalar de 160 a 36 px                     | `imageSmoothingEnabled = false` tras cada `setTransform`.                                                                                                                                                                                                                                        |
| `fruits.png` (3790×442) tarda en cargar                                           | Cuadrado rojo como fruta hasta `onload`.                                                                                                                                                                                                                                                         |
| `fruits.png` procede de un juego de terceros, según el comentario de `sprites.js` | Se usa como asset aportado por el usuario. El nombre, la serpiente y el tablero son propios. Revisar la licencia antes de publicar.                                                                                                                                                              |
| Borrar `serpentina` rompe referencias o falla por FK                              | Fuera de las migraciones, `serpentina` y `cover-snake` solo aparecen en `app/globals.css`, en `resources/templates/` (referencia, no se toca) y como ejemplo de mock en los criterios de `specs/07` y `specs/08`. `serpentina` tiene 0 filas en `scores`, comprobado con `select` el 2026-12-01. |

## Qué **no** entra en esta spec

- Sonido, filas plana y fotográfica de `fruits.png` y valores distintos por fruta.
- Obstáculos, bordes atravesables, varias vidas y modos de juego.
- Control táctil por deslizamiento.
- Cambios en la plataforma genérica (`GamePlayer`, `saveScore`, salón, detalle).
- Autenticación, anti-trampas y tests.

Cada uno, si llega, va en su propia spec.
