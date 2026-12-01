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
const PANEL_X = 480; // panel de 170 px de ancho a la derecha del tablero
const NEXT_Y = 243;
const NEXT_BOX = 120;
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
// Autorepeat de ◀ ▶ ▼: primera acción al pulsar, repetición a los 170 ms y
// luego cada 50 ms. Rotar y caída actúan una sola vez por pulsación.
const REPEAT_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowDown"]);
const REPEAT_DELAY = 170;
const REPEAT_RATE = 50;
const GAME_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"]);
const LINE_SCORES = [0, 100, 300, 500, 800]; // × nivel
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
  let lines = 0;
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
  // Rotación horaria con kicks.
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
  // El score se limita en origen para respetar el rango del CHECK de `scores`.
  function addScore(points: number) {
    score = Math.min(score + points, MAX_SCORE);
  }
  function clearLines() {
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r].every((v) => v !== 0)) {
        board.splice(r, 1);
        board.unshift(new Array<number>(COLS).fill(0));
        cleared++;
        r++; // la fila que bajó ocupa el mismo índice: se revisa otra vez
      }
    }
    if (cleared) {
      lines += cleared;
      addScore((LINE_SCORES[cleared] || 0) * level);
      level = Math.floor(lines / 10) + 1; // el intervalo de caída lo deriva update()
    }
  }
  function lockPiece() {
    merge();
    clearLines();
    spawn();
  }
  function ghostY(): number {
    let gy = current.y;
    while (!collide(current.shape, current.x, gy + 1)) gy++;
    return gy;
  }
  function move(dx: number) {
    if (!collide(current.shape, current.x + dx, current.y)) current.x += dx;
  }
  // Bajada suave: +1 punto por fila; si no puede bajar, fija la pieza.
  function softDrop() {
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
      addScore(1);
    } else {
      lockPiece();
    }
  }
  // Caída instantánea: +2 puntos por celda recorrida.
  function hardDrop() {
    const gy = ghostY();
    addScore((gy - current.y) * 2);
    current.y = gy;
    lockPiece();
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const keys: Record<string, boolean> = {};
  const repeatDelays: Record<string, ReturnType<typeof setTimeout>> = {};
  const repeatTimers: Record<string, ReturnType<typeof setInterval>> = {};
  // Función aparte: TypeScript no ve que lockPiece() cambia `state` dentro de act().
  const isGameOver = () => state === "gameover";
  function act(code: string) {
    if (paused || state === "gameover") return;
    switch (code) {
      case "ArrowLeft":
        move(-1);
        break;
      case "ArrowRight":
        move(1);
        break;
      case "ArrowDown":
        softDrop();
        break;
      case "ArrowUp":
      case "KeyX":
        tryRotate();
        break;
      case "Space":
        hardDrop();
        break;
    }
    // Si la acción hizo aparecer una pieza que choca, la partida terminó.
    if (isGameOver()) clearInput();
  }
  function stopRepeat(code: string) {
    clearTimeout(repeatDelays[code]);
    clearInterval(repeatTimers[code]);
    delete repeatDelays[code];
    delete repeatTimers[code];
  }
  function clearInput() {
    for (const k of Object.keys(keys)) {
      keys[k] = false;
      stopRepeat(k);
    }
  }
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(code: string, down: boolean) {
    if (!down) {
      keys[code] = false;
      stopRepeat(code);
      return;
    }
    if (paused || state === "gameover" || keys[code]) return;
    keys[code] = true;
    act(code);
    if (REPEAT_KEYS.has(code) && keys[code]) {
      repeatDelays[code] = setTimeout(() => {
        repeatTimers[code] = setInterval(() => act(code), REPEAT_RATE);
      }, REPEAT_DELAY);
    }
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (GAME_KEYS.has(e.code) && !paused && state !== "gameover") e.preventDefault();
    if (e.repeat) return; // el autorepeat lo gestiona el motor
    keyChange(e.code, true);
  };
  // El keyup siempre suelta la tecla, aunque el foco haya pasado a un input.
  const onKeyUp = (e: KeyboardEvent) => keyChange(e.code, false);
  function initGame() {
    board = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0));
    score = 0;
    lines = 0;
    level = 1;
    state = "playing";
    gameOverNotified = false;
    dropAccum = 0;
    next = randomPiece();
    spawn();
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  // Bloque con su celda en (ox + x·BLOCK, oy + y·BLOCK): sirve para el tablero
  // y para la caja NEXT.
  function drawBlock(
    x: number,
    y: number,
    colorIndex: number,
    alpha = 1,
    ox = BOARD_X,
    oy = BOARD_Y,
  ) {
    if (!colorIndex) return;
    g.globalAlpha = alpha;
    g.fillStyle = COLORS[colorIndex] as string;
    g.fillRect(ox + x * BLOCK + 1, oy + y * BLOCK + 1, BLOCK - 2, BLOCK - 2);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(ox + x * BLOCK + 1, oy + y * BLOCK + 1, BLOCK - 2, 4);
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
    // Pieza fantasma al 20 % en la posición final de la pieza actual.
    if (state === "playing") {
      const gy = ghostY();
      for (let r = 0; r < current.shape.length; r++)
        for (let c = 0; c < current.shape[r].length; c++)
          drawBlock(current.x + c, gy + r, current.shape[r][c], 0.2);
    }
    for (let r = 0; r < current.shape.length; r++)
      for (let c = 0; c < current.shape[r].length; c++)
        drawBlock(current.x + c, current.y + r, current.shape[r][c]);
    drawPanel();
    if (state === "gameover") drawGameOver();
  }
  // Panel lateral dibujado en el canvas: SCORE, LINES, LEVEL y NEXT.
  function drawPanel() {
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    const stat = (label: string, value: string, y: number) => {
      g.fillStyle = "#555570";
      g.font = "600 10px monospace";
      g.letterSpacing = "2px";
      g.fillText(label, PANEL_X, y);
      g.fillStyle = "#7aa2f7";
      g.font = "bold 26px monospace";
      g.letterSpacing = "1px";
      g.fillText(value, PANEL_X, y + 32);
    };
    stat("SCORE", Math.min(score, MAX_SCORE).toLocaleString(), 18);
    stat("LINES", lines.toLocaleString(), 89);
    stat("LEVEL", String(level), 160);
    g.fillStyle = "#555570";
    g.font = "600 10px monospace";
    g.letterSpacing = "2px";
    g.fillText("NEXT", PANEL_X, 231);
    g.letterSpacing = "0px";
    g.fillStyle = "#1a1a25";
    g.fillRect(PANEL_X, NEXT_Y, NEXT_BOX, NEXT_BOX);
    g.strokeStyle = "#2a2a3a";
    g.lineWidth = 1;
    g.strokeRect(PANEL_X + 0.5, NEXT_Y + 0.5, NEXT_BOX - 1, NEXT_BOX - 1);
    const offX = Math.floor((4 - next.shape[0].length) / 2);
    const offY = Math.floor((4 - next.shape.length) / 2);
    for (let r = 0; r < next.shape.length; r++)
      for (let c = 0; c < next.shape[r].length; c++)
        drawBlock(offX + c, offY + r, next.shape[r][c], 1, PANEL_X, NEXT_Y);
  }
  function drawGameOver() {
    g.fillStyle = "rgba(10,10,20,0.75)";
    g.fillRect(0, 0, W, H);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.letterSpacing = "4px";
    g.fillStyle = "#e57373";
    g.font = "bold 46px monospace";
    g.fillText("GAME OVER", W / 2, H / 2 - 18);
    g.letterSpacing = "0px";
    g.fillStyle = "#7aa2f7";
    g.font = "18px monospace";
    g.fillText(`PUNTAJE: ${Math.min(score, MAX_SCORE)}`, W / 2, H / 2 + 22);
    g.textAlign = "left";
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
    if (state === "gameover") {
      clearInput(); // la caída por intervalo también puede terminar la partida
      notifyGameOver();
    }
    rafId = requestAnimationFrame(loop);
  }
  // ── API pública ───────────────────────────────────────────────────────────
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  initGame();
  emitStats();
  rafId = requestAnimationFrame(loop);
  return {
    pause() {
      if (paused) return;
      paused = true;
      clearInput();
    },
    resume() {
      if (!paused) return;
      paused = false;
      lastTime = null; // evita un dt gigante tras la pausa
      clearInput();
    },
    restart() {
      clearInput();
      initGame();
      paused = false;
      lastTime = null;
      emitStats();
    },
    end() {
      if (state === "gameover") return;
      state = "gameover";
      paused = false;
      clearInput();
      notifyGameOver();
    },
    setKey(code: string, down: boolean) {
      keyChange(code, down);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      clearInput();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };
}
