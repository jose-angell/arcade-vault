import type { EngineCallbacks, GameEngine } from "./types";
import {
  BASE_STEP_MS,
  CELL,
  COLS,
  FRUIT_FRAMES,
  FRUITS_PER_LEVEL,
  MIN_STEP_MS,
  ROWS,
  STEP_DEC_MS,
} from "./culebra-data";
// Motor CULEBRA: mecánicas definidas en specs/09-juego-culebra.md. Sin globales:
// todo el estado vive dentro de cada instancia creada por createCulebraGame.
const W = COLS * CELL; // 800
const H = ROWS * CELL; // 600
const FRUITS_URL = "/games/culebra/fruits.png";
const FRUIT_DRAW_H = 36;
const SEGMENT_GAP = 2;
const START_LENGTH = 3;
const POINTS_PER_FRUIT = 10; // × nivel
const MAX_SCORE = 10_000_000;
const BOARD_DARK = "#0d1f1a";
const BOARD_LIGHT = "#12291f";
const SNAKE_BODY = "#2ecc71";
const SNAKE_HEAD = "#7dffb0";
const FRUIT_FALLBACK = "#e53935";
const MAX_QUEUED_TURNS = 2;
const DT_CAP_MS = 50;
// Flechas y WASD; la botonera táctil entra por setKey con los códigos de las flechas.
const DIRS: Record<string, Cell> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
};
type Cell = { x: number; y: number };
export function createCulebraGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let snake: Cell[] = []; // cabeza en [0]
  let dir: Cell = { x: 1, y: 0 };
  let dirQueue: Cell[] = []; // giros pendientes, máx. MAX_QUEUED_TURNS
  let acc = 0; // ms acumulados hacia el siguiente paso
  let lastTime: number | null = null;
  let fruit: Cell = { x: 0, y: 0 };
  let fruitFrame = 0;
  let fruits = 0; // frutas comidas en la partida
  let score = 0;
  let level = 1;
  let over = false;
  let won = false; // victoria: tablero lleno
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
  let lastStats: { score: number; level: number } | null = null;
  // lives es siempre 1: la partida termina al primer choque.
  function emitStats() {
    const s = Math.min(score, MAX_SCORE);
    if (lastStats && lastStats.score === s && lastStats.level === level) return;
    lastStats = { score: s, level };
    cb.onStats({ score: s, lives: 1, level });
  }
  function notifyGameOver() {
    if (gameOverNotified) return;
    gameOverNotified = true;
    cb.onGameOver(Math.min(score, MAX_SCORE));
  }
  // ── Atlas de frutas ───────────────────────────────────────────────────────
  // Hasta que carga, la fruta se dibuja como un cuadrado rojo.
  const atlas = new Image();
  let atlasLoaded = false;
  atlas.onload = () => {
    atlasLoaded = true;
  };
  atlas.src = FRUITS_URL;
  // ── Partida ───────────────────────────────────────────────────────────────
  // Coloca la fruta en una celda libre al azar. Devuelve false si no queda ninguna.
  function placeFruit(): boolean {
    const taken = new Set(snake.map((c) => c.y * COLS + c.x));
    const free: Cell[] = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) if (!taken.has(y * COLS + x)) free.push({ x, y });
    if (free.length === 0) return false;
    fruit = free[Math.floor(Math.random() * free.length)];
    fruitFrame = Math.floor(Math.random() * FRUIT_FRAMES.length);
    return true;
  }
  function initGame() {
    const hx = Math.floor(COLS / 2);
    const hy = Math.floor(ROWS / 2);
    snake = Array.from({ length: START_LENGTH }, (_, i) => ({ x: hx - i, y: hy }));
    dir = { x: 1, y: 0 };
    dirQueue = [];
    acc = 0;
    fruits = 0;
    score = 0;
    level = 1;
    over = false;
    won = false;
    gameOverNotified = false;
    placeFruit();
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  function drawBoard() {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? BOARD_DARK : BOARD_LIGHT;
        g.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
  }
  function drawSnake() {
    const size = CELL - SEGMENT_GAP * 2;
    snake.forEach((c, i) => {
      g.fillStyle = i === 0 ? SNAKE_HEAD : SNAKE_BODY;
      g.fillRect(c.x * CELL + SEGMENT_GAP, c.y * CELL + SEGMENT_GAP, size, size);
    });
    // Dos ojos en la cabeza, desplazados hacia donde mira.
    const head = snake[0];
    const cx = head.x * CELL + CELL / 2;
    const cy = head.y * CELL + CELL / 2;
    const px = -dir.y; // eje perpendicular a la dirección
    const py = dir.x;
    g.fillStyle = "#06120e";
    for (const side of [-1, 1]) {
      g.fillRect(cx + dir.x * 8 + px * side * 7 - 3, cy + dir.y * 8 + py * side * 7 - 3, 6, 6);
    }
  }
  function drawFruit() {
    const cx = fruit.x * CELL + CELL / 2;
    const cy = fruit.y * CELL + CELL / 2;
    if (!atlasLoaded) {
      g.fillStyle = FRUIT_FALLBACK;
      g.fillRect(cx - FRUIT_DRAW_H / 2, cy - FRUIT_DRAW_H / 2, FRUIT_DRAW_H, FRUIT_DRAW_H);
      return;
    }
    const f = FRUIT_FRAMES[fruitFrame];
    const dw = (f.w * FRUIT_DRAW_H) / f.h; // conserva la proporción
    g.drawImage(atlas, f.x, f.y, f.w, f.h, cx - dw / 2, cy - FRUIT_DRAW_H / 2, dw, FRUIT_DRAW_H);
  }
  function draw() {
    // Lienzo lógico 800×600 a escala 1:1; el bitmap real (× DPR) lo fija el componente.
    const dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false; // mantiene el pixel-art
    g.clearRect(0, 0, W, H);
    drawBoard();
    drawFruit();
    drawSnake();
    drawHud();
    if (over) drawEndOverlay();
  }
  // HUD: franja translúcida sobre la fila superior, Score a la izquierda y Nivel a la derecha.
  function drawHud() {
    g.fillStyle = "rgba(0, 0, 0, 0.45)";
    g.fillRect(0, 0, W, CELL);
    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(`Score: ${Math.min(score, MAX_SCORE)}`, 10, CELL / 2);
    g.textAlign = "right";
    g.fillText(`Nivel: ${level}`, W - 10, CELL / 2);
  }
  // La victoria usa una fuente más pequeña para que el texto quepa en 800 px.
  function drawEndOverlay() {
    g.fillStyle = "rgba(0, 0, 0, 0.6)";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `bold ${won ? 44 : 64}px monospace`;
    g.fillText(won ? "¡TABLERO COMPLETO!" : "GAME OVER", W / 2, H / 2 - 30);
    g.font = "bold 24px monospace";
    g.fillText(`PUNTAJE: ${Math.min(score, MAX_SCORE)}`, W / 2, H / 2 + 30);
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const isActive = () => !paused && !over;
  // Encola un giro. Se descartan los giros opuestos a la última dirección
  // (encolada o actual), los repetidos y los que no caben en la cola.
  function queueTurn(d: Cell) {
    if (dirQueue.length >= MAX_QUEUED_TURNS) return;
    const last = dirQueue.length > 0 ? dirQueue[dirQueue.length - 1] : dir;
    if (d.x === -last.x && d.y === -last.y) return;
    if (d.x === last.x && d.y === last.y) return;
    dirQueue.push(d);
  }
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(code: string, down: boolean) {
    if (!down || !isActive()) return;
    const d = DIRS[code];
    if (d) queueTurn(d);
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (e.code in DIRS && isActive()) e.preventDefault();
    keyChange(e.code, true);
  };
  // ── Actualización ─────────────────────────────────────────────────────────
  // Paso actual: baja 10 ms por nivel hasta un mínimo de 60 ms.
  const stepMs = () => Math.max(MIN_STEP_MS, BASE_STEP_MS - STEP_DEC_MS * (level - 1));
  // Avanza la cabeza una celda, tomando antes el primer giro pendiente.
  function step() {
    const turn = dirQueue.shift();
    if (turn) dir = turn;
    const head = snake[0];
    const next = { x: head.x + dir.x, y: head.y + dir.y };
    const eating = next.x === fruit.x && next.y === fruit.y;
    // La cola que se retira en este paso no cuenta como cuerpo, salvo que la
    // serpiente coma (entonces la cola se queda).
    const body = eating ? snake : snake.slice(0, -1);
    const hitWall = next.x < 0 || next.x >= COLS || next.y < 0 || next.y >= ROWS;
    if (hitWall || body.some((c) => c.x === next.x && c.y === next.y)) {
      over = true;
      return;
    }
    snake.unshift(next);
    if (!eating) {
      snake.pop();
      return;
    }
    score += POINTS_PER_FRUIT * level;
    fruits++;
    level = 1 + Math.floor(fruits / FRUITS_PER_LEVEL);
    // Sin celdas libres el tablero está lleno: victoria.
    if (!placeFruit()) {
      won = true;
      over = true;
    }
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, DT_CAP_MS);
    lastTime = ts;
    if (isActive()) {
      acc += dt;
      while (acc >= stepMs() && isActive()) {
        acc -= stepMs();
        step();
      }
    }
    draw();
    emitStats();
    if (over) {
      dirQueue = [];
      notifyGameOver();
    } else if (paused) {
      dirQueue = [];
    }
    rafId = requestAnimationFrame(loop);
  }
  // ── API pública ───────────────────────────────────────────────────────────
  window.addEventListener("keydown", onKeyDown);
  initGame();
  emitStats();
  rafId = requestAnimationFrame(loop);
  return {
    pause() {
      if (paused) return;
      paused = true;
      dirQueue = [];
    },
    resume() {
      if (!paused) return;
      paused = false;
      lastTime = null; // evita un dt gigante tras la pausa
      dirQueue = [];
    },
    restart() {
      initGame();
      paused = false;
      lastTime = null;
      emitStats();
    },
    end() {
      if (over) return;
      over = true;
      paused = false;
      dirQueue = [];
      notifyGameOver();
    },
    setKey(code: string, down: boolean) {
      keyChange(code, down);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      atlas.onload = null;
    },
  };
}
