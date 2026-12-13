import type { EngineCallbacks, GameEngine } from "./types";
import { CELL, COLS, HOME_COLS, ROWS, START, TRAIN_ROW } from "./cruce-temerario-data";
// Motor CRUCE TEMERARIO: mecánicas definidas en specs/game-jam/cruce-temerario/02-motor-y-leaderboard.md.
// Sin globales: todo el estado vive dentro de cada instancia creada por createCruceTemerarioGame.
const W = COLS * CELL; // 800
const H = ROWS * CELL; // 600
const MAX_SCORE = 10_000_000;
const START_LIVES = 3;
const HEDGE_ROW = 1;
const RIVER_FIRST_ROW = 2;
const RIVER_LAST_ROW = 6;
const MEDIAN_ROW = 7;
const ROAD_FIRST_ROW = 8;
const ROAD_LAST_ROW = 11;
const SIDEWALK_ROW = 13;
const LAMP_COLS = [5, 14];
const HEDGEHOG_BODY = "#7a4a21";
const HEDGEHOG_QUILL = "#ffb000";
const HEDGEHOG_FACE = "#f2d3a2";
type Facing = { x: number; y: number };
export function createCruceTemerarioGame(
  canvas: HTMLCanvasElement,
  cb: EngineCallbacks,
): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let player = {
    x: START.col * CELL + CELL / 2,
    row: START.row,
    facing: { x: 0, y: -1 } as Facing,
  };
  let score = 0;
  let lives = START_LIVES;
  let level = 1;
  let over = false;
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
    player = { x: START.col * CELL + CELL / 2, row: START.row, facing: { x: 0, y: -1 } };
    score = 0;
    lives = START_LIVES;
    level = 1;
    over = false;
    gameOverNotified = false;
  }
  // ── Dibujo de la escena (noche rural, sin assets) ─────────────────────────
  const rowY = (row: number) => row * CELL;
  function fillRow(row: number, color: string, rows = 1) {
    g.fillStyle = color;
    g.fillRect(0, rowY(row), W, CELL * rows);
  }
  function drawHedge() {
    fillRow(HEDGE_ROW, "#10281a");
    g.fillStyle = "#1a3d26";
    for (let i = 0; i < 90; i++) {
      g.fillRect((i * 97) % W, rowY(HEDGE_ROW) + ((i * 31) % (CELL - 4)), 6, 3);
    }
    // Cuatro madrigueras: arcos negros.
    g.fillStyle = "#050805";
    for (const col of HOME_COLS) {
      const cx = col * CELL + CELL / 2;
      const top = rowY(HEDGE_ROW) + 14;
      g.beginPath();
      g.arc(cx, top, 16, Math.PI, 0);
      g.lineTo(cx + 16, rowY(HEDGE_ROW + 1));
      g.lineTo(cx - 16, rowY(HEDGE_ROW + 1));
      g.closePath();
      g.fill();
    }
  }
  function drawRiver() {
    const rows = RIVER_LAST_ROW - RIVER_FIRST_ROW + 1;
    fillRow(RIVER_FIRST_ROW, "#061640", rows);
    for (let row = RIVER_FIRST_ROW; row <= RIVER_LAST_ROW; row++) {
      if (row % 2 === 1) fillRow(row, "#07194a");
    }
    // Reflejos fijos: rayas claras repartidas de forma determinista.
    g.fillStyle = "rgba(120, 170, 255, 0.16)";
    for (let i = 0; i < 60; i++) {
      const row = RIVER_FIRST_ROW + (i % rows);
      g.fillRect((i * 131) % (W - 30), rowY(row) + 8 + ((i * 17) % 24), 22 + ((i * 7) % 14), 2);
    }
  }
  function drawMedian() {
    fillRow(MEDIAN_ROW, "#14301c");
    g.fillStyle = "#1d4228";
    for (let i = 0; i < 70; i++) {
      g.fillRect((i * 113) % W, rowY(MEDIAN_ROW) + ((i * 29) % (CELL - 3)), 4, 3);
    }
    // Dos farolas con halo ámbar.
    for (const col of LAMP_COLS) {
      const cx = col * CELL + CELL / 2;
      const cy = rowY(MEDIAN_ROW) + CELL / 2;
      const halo = g.createRadialGradient(cx, cy, 2, cx, cy, 64);
      halo.addColorStop(0, "rgba(255, 176, 0, 0.55)");
      halo.addColorStop(1, "rgba(255, 176, 0, 0)");
      g.fillStyle = halo;
      g.fillRect(cx - 64, cy - 64, 128, 128);
      g.fillStyle = "#26262e";
      g.fillRect(cx - 2, cy - 2, 4, 18);
      g.fillStyle = "#ffd36b";
      g.beginPath();
      g.arc(cx, cy - 2, 5, 0, Math.PI * 2);
      g.fill();
    }
  }
  function drawRoad() {
    const rows = ROAD_LAST_ROW - ROAD_FIRST_ROW + 1;
    fillRow(ROAD_FIRST_ROW, "#1a1a22", rows);
    // Separadores de carril, con la línea central amarilla.
    const centerY = rowY(ROAD_FIRST_ROW + rows / 2);
    for (let row = ROAD_FIRST_ROW + 1; row <= ROAD_LAST_ROW; row++) {
      const y = rowY(row);
      const center = y === centerY;
      g.fillStyle = center ? "#f5ff00" : "rgba(255, 255, 255, 0.22)";
      for (let x = 0; x < W; x += center ? 40 : 56) {
        g.fillRect(x + 6, y - 2, center ? 24 : 28, center ? 4 : 2);
      }
    }
  }
  function drawRail() {
    const y = rowY(TRAIN_ROW);
    fillRow(TRAIN_ROW, "#262320");
    // Traviesas marrones y dos raíles.
    g.fillStyle = "#5b3a1e";
    for (let x = 0; x < W; x += 16) g.fillRect(x + 4, y + 6, 6, CELL - 12);
    g.fillStyle = "#9a9aa8";
    g.fillRect(0, y + 10, W, 3);
    g.fillRect(0, y + CELL - 13, W, 3);
  }
  function drawSidewalk() {
    const y = rowY(SIDEWALK_ROW);
    fillRow(SIDEWALK_ROW, "#3a3745");
    g.fillStyle = "#2c2a36";
    for (let x = 0; x < W; x += CELL) g.fillRect(x, y, 1, CELL);
    g.fillRect(0, y + CELL - 1, W, 1);
  }
  function drawScene() {
    fillRow(0, "#0a0a12"); // fila del HUD
    drawHedge();
    drawRiver();
    drawMedian();
    drawRoad();
    drawRail();
    drawSidewalk();
    fillRow(ROWS - 1, "#0a0a12"); // fila de la barra de tiempo
  }
  // Erizo visto desde arriba: cuerpo redondo, púas ámbar a la espalda, hocico y ojo hacia donde mira.
  function drawHedgehog(cx: number, cy: number, facing: Facing) {
    const a = Math.atan2(facing.y, facing.x);
    g.fillStyle = HEDGEHOG_QUILL;
    for (let i = -4; i <= 4; i++) {
      const back = a + Math.PI + i * 0.36;
      g.beginPath();
      g.moveTo(cx + Math.cos(back - 0.17) * 10, cy + Math.sin(back - 0.17) * 10);
      g.lineTo(cx + Math.cos(back) * 19, cy + Math.sin(back) * 19);
      g.lineTo(cx + Math.cos(back + 0.17) * 10, cy + Math.sin(back + 0.17) * 10);
      g.closePath();
      g.fill();
    }
    g.fillStyle = HEDGEHOG_BODY;
    g.beginPath();
    g.arc(cx, cy, 12, 0, Math.PI * 2);
    g.fill();
    const fx = Math.cos(a);
    const fy = Math.sin(a);
    g.fillStyle = HEDGEHOG_FACE;
    g.beginPath();
    g.arc(cx + fx * 10, cy + fy * 10, 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#1a0f00";
    g.beginPath();
    g.arc(cx + fx * 14, cy + fy * 14, 1.8, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(cx + fx * 6 - fy * 4, cy + fy * 6 + fx * 4, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  function draw() {
    // Lienzo lógico 800×600 a escala 1:1; el bitmap real (× DPR) lo fija el componente.
    const dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    drawScene();
    drawHedgehog(player.x, rowY(player.row) + CELL / 2, player.facing);
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop() {
    if (destroyed) return;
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
      // Sin dinámica todavía: el estado pausado llega con la entrada y el tráfico.
    },
    resume() {
      // Ver pause().
    },
    restart() {
      initGame();
      emitStats();
    },
    end() {
      if (over) return;
      over = true;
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
