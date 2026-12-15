import type { EngineCallbacks, GameEngine } from "./types";
import {
  BALL,
  CPU_X,
  FIELD_BOTTOM,
  FIELD_TOP,
  H,
  PADDLE_H,
  PADDLE_W,
  PLAYER_X,
  START_LIVES,
  W,
} from "./duelo-pixel-data";
// Motor DUELO PIXEL: mecánicas definidas en specs/game-jam/duelo-pixel/02-motor-y-leaderboard.md.
// Sin globales: todo el estado vive dentro de cada instancia creada por createDueloPixelGame.
const MAX_SCORE = 10_000_000;
const DT_CAP_MS = 50;
const BG = "#0a0a18";
const CYAN = "#00f5ff";
const MAGENTA = "#ff006e";
const YELLOW = "#f5ff00";
const NET_X = 398;
const PADDLE_START_Y = 275; // paletas centradas en el campo
const SERVE_X = 394;
const SERVE_Y = 314;
export function createDueloPixelGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let playerY = PADDLE_START_Y; // borde superior de cada pala
  let cpuY = PADDLE_START_Y;
  let ballX = SERVE_X;
  let ballY = SERVE_Y;
  let score = 0;
  let lives = START_LIVES;
  let level = 1;
  let lastTime: number | null = null;
  let over = false;
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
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
  // ── Partida ───────────────────────────────────────────────────────────────
  function initGame() {
    playerY = PADDLE_START_Y;
    cpuY = PADDLE_START_Y;
    ballX = SERVE_X;
    ballY = SERVE_Y;
    score = 0;
    lives = START_LIVES;
    level = 1;
    over = false;
    gameOverNotified = false;
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  function drawField() {
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    // Líneas de barrido tenues.
    g.fillStyle = "rgba(0, 245, 255, 0.04)";
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    // Franja del HUD y líneas cian de los bordes del campo.
    g.fillStyle = "rgba(0, 0, 0, 0.45)";
    g.fillRect(0, 0, W, FIELD_TOP);
    g.fillStyle = CYAN;
    g.fillRect(0, FIELD_TOP, W, 2);
    g.fillRect(0, FIELD_BOTTOM - 2, W, 2);
    // Red central discontinua.
    g.fillStyle = "rgba(255, 255, 255, 0.25)";
    for (let y = FIELD_TOP + 6; y < FIELD_BOTTOM - 12; y += 24) g.fillRect(NET_X, y, 4, 12);
  }
  function drawPaddle(x: number, y: number, color: string) {
    g.save();
    g.shadowColor = color;
    g.shadowBlur = 14;
    g.fillStyle = color;
    g.fillRect(x, y, PADDLE_W, PADDLE_H);
    g.restore();
  }
  function drawBall() {
    g.save();
    g.shadowColor = YELLOW;
    g.shadowBlur = 10;
    g.fillStyle = YELLOW;
    g.fillRect(ballX, ballY, BALL, BALL);
    g.restore();
  }
  function draw() {
    // Lienzo lógico 800×600 a escala 1:1; el bitmap real (× DPR) lo fija el componente.
    const dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    drawField();
    drawPaddle(PLAYER_X, playerY, CYAN);
    drawPaddle(CPU_X, cpuY, MAGENTA);
    drawBall();
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    // El tope evita saltos enormes al volver de una pestaña oculta.
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, DT_CAP_MS);
    lastTime = ts;
    void dt; // las reglas de los pasos siguientes lo usan para avanzar el juego
    draw();
    emitStats();
    if (over) notifyGameOver();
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
      if (over) return;
      over = true;
      paused = false;
      notifyGameOver();
    },
    setKey() {
      // La entrada llega en el paso 4.
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
