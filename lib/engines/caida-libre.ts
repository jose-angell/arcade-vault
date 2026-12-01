import type { EngineCallbacks, GameEngine } from "./types";
// Port de resources/03-tetris/game.js. Sin globales: todo el estado vive
// dentro de cada instancia creada por createCaidaLibreGame.
const W = 800;
const H = 600;
const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const BOARD_X = 150; // tablero 300×600 a escala 1:1, centrado con el panel
const BOARD_Y = 0;
const MAX_SCORE = 10_000_000;
const COLORS: (string | null)[] = [
  null,
  "#4dd0e1", // I - cyan
  "#ffd54f", // O - yellow
  "#ba68c8", // T - purple
  "#81c784", // S - green
  "#e57373", // Z - red
  "#90caf9", // J - pale blue
  "#ffb74d", // L - orange
  "#9e9e9e", // N - tuerca (gris metálico)
];
const PIECES: number[][][] = [
  [],
  [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ], // I
  [
    [2, 2],
    [2, 2],
  ], // O
  [
    [0, 3, 0],
    [3, 3, 3],
    [0, 0, 0],
  ], // T
  [
    [0, 4, 4],
    [4, 4, 0],
    [0, 0, 0],
  ], // S
  [
    [5, 5, 0],
    [0, 5, 5],
    [0, 0, 0],
  ], // Z
  [
    [6, 0, 0],
    [6, 6, 6],
    [0, 0, 0],
  ], // J
  [
    [0, 0, 7],
    [7, 7, 7],
    [0, 0, 0],
  ], // L
  [
    [8, 8, 8],
    [8, 0, 8],
    [8, 8, 8],
  ], // N (tuerca)
];
const KICKS = [0, -1, 1, -2, 2];
const dropIntervalFor = (level: number) => Math.max(100, 1000 - (level - 1) * 90);
interface Piece {
  type: number;
  shape: number[][];
  x: number;
  y: number;
}
type GameState = "playing" | "gameover";
function randomPiece(): Piece {
  const type = Math.floor(Math.random() * 8) + 1;
  const shape = PIECES[type].map((row) => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}
function rotateCW(shape: number[][]): number[][] {
  const rows = shape.length;
  const cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array<number>(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) result[c][rows - 1 - r] = shape[r][c];
  return result;
}
export function createCaidaLibreGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let board: number[][] = [];
  let current: Piece = randomPiece();
  let next: Piece = randomPiece();
  let score = 0;
  const lives = 1; // Tetris no tiene vidas: fijo para el contrato EngineStats
  let level = 1;
  let state: GameState = "playing";
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
  let lastTime: number | null = null;
  let dropAccum = 0;
  let lastStats: { score: number; lives: number; level: number } | null = null;
  function emitStats() {
    const s = Math.min(score, MAX_SCORE);
    if (
      lastStats &&
      lastStats.score === s &&
      lastStats.lives === lives &&
      lastStats.level === level
    )
      return;
    lastStats = { score: s, lives, level };
    cb.onStats({ score: s, lives, level });
  }
  function notifyGameOver() {
    if (gameOverNotified) return;
    gameOverNotified = true;
    cb.onGameOver(Math.min(score, MAX_SCORE));
  }
  // ── Tablero y piezas ──────────────────────────────────────────────────────
  function collide(shape: number[][], ox: number, oy: number): boolean {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const nx = ox + c;
        const ny = oy + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }
  function merge() {
    for (let r = 0; r < current.shape.length; r++)
      for (let c = 0; c < current.shape[r].length; c++)
        if (current.shape[r][c]) board[current.y + r][current.x + c] = current.shape[r][c];
  }
  // Rotación horaria con kicks. La entrada que la invoca llega en el Paso 5.
  function tryRotate() {
    const rotated = rotateCW(current.shape);
    for (const kick of KICKS) {
      if (!collide(rotated, current.x + kick, current.y)) {
        current.shape = rotated;
        current.x += kick;
        return;
      }
    }
  }
  function spawn() {
    current = next;
    next = randomPiece();
    if (collide(current.shape, current.x, current.y)) state = "gameover";
  }
  function lockPiece() {
    merge();
    spawn();
  }
  function initGame() {
    board = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0));
    score = 0;
    level = 1;
    state = "playing";
    gameOverNotified = false;
    dropAccum = 0;
    next = randomPiece();
    spawn();
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  function drawBlock(x: number, y: number, colorIndex: number, alpha = 1) {
    if (!colorIndex) return;
    g.globalAlpha = alpha;
    g.fillStyle = COLORS[colorIndex] as string;
    g.fillRect(BOARD_X + x * BLOCK + 1, BOARD_Y + y * BLOCK + 1, BLOCK - 2, BLOCK - 2);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(BOARD_X + x * BLOCK + 1, BOARD_Y + y * BLOCK + 1, BLOCK - 2, 4);
    g.globalAlpha = 1;
  }
  function drawGrid() {
    g.strokeStyle = "#22222e";
    g.lineWidth = 0.5;
    for (let c = 1; c < COLS; c++) {
      g.beginPath();
      g.moveTo(BOARD_X + c * BLOCK, BOARD_Y);
      g.lineTo(BOARD_X + c * BLOCK, BOARD_Y + ROWS * BLOCK);
      g.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      g.beginPath();
      g.moveTo(BOARD_X, BOARD_Y + r * BLOCK);
      g.lineTo(BOARD_X + COLS * BLOCK, BOARD_Y + r * BLOCK);
      g.stroke();
    }
  }
  function draw() {
    // Resolución lógica 800×600; el tamaño real del bitmap (× DPR) lo fija el
    // componente, aquí solo se ajusta la escala.
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    g.fillStyle = "#0f0f17";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#1a1a25";
    g.fillRect(BOARD_X, BOARD_Y, COLS * BLOCK, ROWS * BLOCK);
    g.strokeStyle = "#2a2a3a";
    g.lineWidth = 2;
    g.strokeRect(BOARD_X, BOARD_Y, COLS * BLOCK, ROWS * BLOCK);
    drawGrid();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawBlock(c, r, board[r][c]);
    for (let r = 0; r < current.shape.length; r++)
      for (let c = 0; c < current.shape[r].length; c++)
        drawBlock(current.x + c, current.y + r, current.shape[r][c]);
  }
  // ── Actualización ─────────────────────────────────────────────────────────
  function update(dt: number) {
    dropAccum += dt;
    if (dropAccum >= dropIntervalFor(level)) {
      dropAccum = 0;
      if (!collide(current.shape, current.x, current.y + 1)) current.y++;
      else lockPiece();
    }
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, 50);
    lastTime = ts;
    if (!paused && state === "playing") update(dt);
    draw();
    emitStats();
    if (state === "gameover") notifyGameOver();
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
      lastTime = null; // evita un dt gigante tras la pausa
    },
    restart() {
      initGame();
      paused = false;
      lastTime = null;
      emitStats();
    },
    end() {
      if (state === "gameover") return;
      state = "gameover";
      paused = false;
      notifyGameOver();
    },
    setKey(code: string, down: boolean) {
      // Provisional: el Paso 5 lo sustituye por la entrada completa (teclado,
      // autorepeat, caída). Por ahora solo permite rotar desde la botonera.
      if (paused || state === "gameover") return;
      if (down && (code === "ArrowUp" || code === "KeyX")) tryRotate();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
