import type { EngineCallbacks, GameEngine } from "./types";
import { CELL, COLS, FRUIT_FRAMES, ROWS } from "./culebra-data";
// Motor CULEBRA: mecánicas definidas en specs/09-juego-culebra.md. Sin globales:
// todo el estado vive dentro de cada instancia creada por createCulebraGame.
const W = COLS * CELL; // 800
const H = ROWS * CELL; // 600
const FRUITS_URL = "/games/culebra/fruits.png";
const FRUIT_DRAW_H = 36;
const SEGMENT_GAP = 2;
const START_LENGTH = 3;
const MAX_SCORE = 10_000_000;
const BOARD_DARK = "#0d1f1a";
const BOARD_LIGHT = "#12291f";
const SNAKE_BODY = "#2ecc71";
const SNAKE_HEAD = "#7dffb0";
const FRUIT_FALLBACK = "#e53935";
type Cell = { x: number; y: number };
export function createCulebraGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let snake: Cell[] = []; // cabeza en [0]
  let dir: Cell = { x: 1, y: 0 };
  let fruit: Cell = { x: 0, y: 0 };
  let fruitFrame = 0;
  let score = 0;
  let level = 1;
  let over = false;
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
    score = 0;
    level = 1;
    over = false;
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
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop() {
    if (destroyed) return;
    draw();
    emitStats();
    rafId = requestAnimationFrame(loop);
  }
  // ── API pública ───────────────────────────────────────────────────────────
  initGame();
  emitStats();
  rafId = requestAnimationFrame(loop);
  return {
    pause() {
      if (paused) return;
      paused = true;
    },
    resume() {
      if (!paused) return;
      paused = false;
    },
    restart() {
      initGame();
      paused = false;
      emitStats();
    },
    end() {
      if (over) return;
      over = true;
      paused = false;
      notifyGameOver();
    },
    setKey() {
      // La entrada llega en el paso 7.
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      atlas.onload = null;
    },
  };
}
