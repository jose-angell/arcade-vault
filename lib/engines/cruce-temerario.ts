import type { EngineCallbacks, GameEngine } from "./types";
import {
  ATTEMPT_S,
  BARREL_CYCLE_S,
  BARREL_FLOAT_S,
  BARREL_PHASE_S,
  BARREL_WARN_S,
  CELL,
  COLS,
  DEATH_MS,
  HOME_COLS,
  HOP_MS,
  LANES,
  MAX_MULT,
  ROWS,
  SPEED_STEP,
  START,
  TRAIN_LEN,
  TRAIN_MAX_S,
  TRAIN_MIN_S,
  TRAIN_ROW,
  TRAIN_SPEED,
  TRAIN_WARN_S,
  type LaneDef,
} from "./cruce-temerario-data";
// Motor CRUCE TEMERARIO: mecánicas definidas en specs/game-jam/cruce-temerario/02-motor-y-leaderboard.md.
// Sin globales: todo el estado vive dentro de cada instancia creada por createCruceTemerarioGame.
const W = COLS * CELL; // 800
const H = ROWS * CELL; // 600
const MAX_SCORE = 10_000_000;
const START_LIVES = 3;
const STEP_POINTS = 10; // por cada fila nueva del intento
const HOME_POINTS = 50; // + 5 por segundo entero restante
const TIME_POINTS = 5;
const LEVEL_POINTS = 1000; // × nivel al llenar las 4 madrigueras
const LOW_TIME_S = 8; // por debajo, la barra de tiempo pasa a roja
const BANNER_S = 1.2; // duración del aviso NIVEL N
const TIME_BAR_ROW = ROWS - 1;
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
const DT_CAP_MS = 50;
const HITBOX = 28; // el erizo y los vehículos miden 28 px de lado a efectos de colisión
const VEHICLE_H = 26;
const RIVER_OBJECT_H = 28;
const BARREL_W = 40;
const VEHICLE_COLORS: Record<number, string> = {
  8: "#c0553a",
  9: "#00c8d8",
  10: "#4fae3c",
  11: "#e040a0",
};
const LOWEST_ROW = START.row; // no se puede bajar de la acera de salida
// Flechas y WASD; la botonera táctil entra por setKey con los códigos de las flechas.
const DIRS: Record<string, Facing> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
};
type Facing = { x: number; y: number };
type Hop = { fromX: number; fromY: number; toX: number; toY: number; t: number };
type Player = { x: number; row: number; facing: Facing; hop: Hop | null };
type Lane = { def: LaneDef; offset: number };
type Train = { phase: "wait" | "warn" | "pass"; t: number; x: number; dir: 1 | -1 };
type Dying = { x: number; y: number; t: number };
const mod = (a: number, n: number) => ((a % n) + n) % n;
// Distancia total que recorre un objeto del carril antes de repetirse: múltiplo de period que cubre 800 + len.
const laneSpan = (def: LaneDef) => def.period * Math.ceil((W + def.len) / def.period);
export function createCruceTemerarioGame(
  canvas: HTMLCanvasElement,
  cb: EngineCallbacks,
): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  const spawn = (): Player => ({
    x: START.col * CELL + CELL / 2,
    row: START.row,
    facing: { x: 0, y: -1 },
    hop: null,
  });
  let player = spawn();
  let queued: string | null = null; // como mucho un salto en cola durante la animación
  let lanes: Lane[] = [];
  let train: Train = { phase: "wait", t: 0, x: 0, dir: 1 };
  let dying: Dying | null = null; // animación «papilla» tras morir
  let riverT = 0; // segundos de juego: marca el ciclo de hundimiento de los barriles
  let homes: boolean[] = HOME_COLS.map(() => false); // madrigueras ocupadas
  let timeLeft = ATTEMPT_S; // segundos que le quedan al intento
  let bestRow = START.row; // fila más cercana al seto alcanzada en este intento
  let bannerT = 0; // segundos que le quedan al aviso NIVEL N
  let score = 0;
  let lives = START_LIVES;
  let level = 1;
  let over = false;
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
  let lastTime: number | null = null;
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
  // mult = min(MAX_MULT, 1 + SPEED_STEP × (nivel − 1)): acelera carriles y reduce la espera del tren.
  const mult = () => Math.min(MAX_MULT, 1 + SPEED_STEP * (level - 1));
  const trainWait = () => (TRAIN_MIN_S + Math.random() * (TRAIN_MAX_S - TRAIN_MIN_S)) / mult();
  function initGame() {
    player = spawn();
    queued = null;
    dying = null;
    riverT = 0;
    homes = HOME_COLS.map(() => false);
    timeLeft = ATTEMPT_S;
    bestRow = START.row;
    bannerT = 0;
    lanes = LANES.map((def) => ({ def, offset: 0 }));
    train = { phase: "wait", t: trainWait(), x: 0, dir: 1 };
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
    HOME_COLS.forEach((col, i) => {
      const cx = col * CELL + CELL / 2;
      const top = rowY(HEDGE_ROW) + 14;
      g.fillStyle = "#050805";
      g.beginPath();
      g.arc(cx, top, 16, Math.PI, 0);
      g.lineTo(cx + 16, rowY(HEDGE_ROW + 1));
      g.lineTo(cx - 16, rowY(HEDGE_ROW + 1));
      g.closePath();
      g.fill();
      if (!homes[i]) return;
      // Madriguera ocupada: erizo dormido, más pequeño, mirando al frente.
      g.save();
      g.translate(cx, rowY(HEDGE_ROW) + 26);
      g.scale(0.62, 0.62);
      drawHedgehog(0, 0, { x: 0, y: 1 });
      g.restore();
    });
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
  // Posición dibujada: durante el salto interpola entre la celda de origen y la de destino.
  function renderPos() {
    const hop = player.hop;
    if (!hop) return { x: player.x, y: player.row * CELL + CELL / 2 };
    const k = Math.min(1, hop.t / HOP_MS);
    return { x: hop.fromX + (hop.toX - hop.fromX) * k, y: hop.fromY + (hop.toY - hop.fromY) * k };
  }
  // Posiciones x (borde izquierdo) de los objetos de un carril.
  function laneObjects(lane: Lane): number[] {
    const { def, offset } = lane;
    const span = laneSpan(def);
    const count = span / def.period;
    return Array.from({ length: count }, (_, i) => mod(offset + i * def.period, span) - def.len);
  }
  const isRiverRow = (row: number) => row >= RIVER_FIRST_ROW && row <= RIVER_LAST_ROW;
  // Estado de un grupo de barriles: a flote, avisando (parpadea) o hundido. Los troncos siempre flotan.
  function barrelState(def: LaneDef, i: number): "afloat" | "warn" | "sunk" {
    if (!def.sinks) return "afloat";
    const phase = mod(riverT + i * BARREL_PHASE_S, BARREL_CYCLE_S);
    if (phase < BARREL_FLOAT_S) return "afloat";
    return phase < BARREL_FLOAT_S + BARREL_WARN_S ? "warn" : "sunk";
  }
  function drawLog(x: number, y: number, len: number) {
    g.fillStyle = "#6b4423";
    g.fillRect(x, y, len, RIVER_OBJECT_H);
    g.fillStyle = "#8a5a2b";
    g.fillRect(x, y + 3, len, 5);
    g.fillStyle = "#4e3018";
    for (let bx = 18; bx < len - 14; bx += 34) g.fillRect(x + bx, y + 14, 14, 2);
    g.fillStyle = "#d9a064";
    g.fillRect(x, y, 5, RIVER_OBJECT_H);
    g.fillRect(x + len - 5, y, 5, RIVER_OBJECT_H);
  }
  function drawBarrels(x: number, y: number, len: number, state: "afloat" | "warn" | "sunk") {
    if (state === "sunk") {
      // Hundidos: solo queda un reflejo oscuro en el agua.
      g.fillStyle = "rgba(2, 8, 28, 0.55)";
      for (let bx = 0; bx < len; bx += BARREL_W) {
        g.beginPath();
        g.ellipse(x + bx + BARREL_W / 2, y + RIVER_OBJECT_H / 2, 15, 9, 0, 0, Math.PI * 2);
        g.fill();
      }
      return;
    }
    if (state === "warn" && Math.floor(riverT * 8) % 2 === 0) g.globalAlpha = 0.35;
    for (let bx = 0; bx < len; bx += BARREL_W) {
      g.fillStyle = "#5a3a1c";
      g.fillRect(x + bx + 2, y, BARREL_W - 4, RIVER_OBJECT_H);
      g.fillStyle = "#9a9aa8";
      g.fillRect(x + bx + 2, y + 5, BARREL_W - 4, 3);
      g.fillRect(x + bx + 2, y + RIVER_OBJECT_H - 8, BARREL_W - 4, 3);
    }
    g.globalAlpha = 1;
  }
  function drawRiverObjects() {
    for (const lane of lanes) {
      if (lane.def.kind !== "river") continue;
      const y = lane.def.row * CELL + (CELL - RIVER_OBJECT_H) / 2;
      laneObjects(lane).forEach((x, i) => {
        if (lane.def.sinks) drawBarrels(x, y, lane.def.len, barrelState(lane.def, i));
        else drawLog(x, y, lane.def.len);
      });
    }
  }
  function drawVehicle(def: LaneDef, x: number) {
    const y = def.row * CELL + (CELL - VEHICLE_H) / 2;
    const color = VEHICLE_COLORS[def.row] ?? "#aaaaaa";
    g.fillStyle = color;
    g.fillRect(x, y, def.len, VEHICLE_H);
    // Cabina más clara en el lado de avance y faros amarillos.
    const front = def.speed > 0 ? x + def.len : x;
    const dir = def.speed > 0 ? 1 : -1;
    g.fillStyle = "rgba(255, 255, 255, 0.22)";
    g.fillRect(
      dir > 0 ? front - Math.min(24, def.len * 0.4) : front,
      y,
      Math.min(24, def.len * 0.4),
      VEHICLE_H,
    );
    g.fillStyle = "#ffe14a";
    g.fillRect(front - (dir > 0 ? 4 : 0), y + 3, 4, 5);
    g.fillRect(front - (dir > 0 ? 4 : 0), y + VEHICLE_H - 8, 4, 5);
  }
  function drawTraffic() {
    for (const lane of lanes) {
      if (lane.def.kind !== "road") continue;
      for (const x of laneObjects(lane)) drawVehicle(lane.def, x);
    }
  }
  function drawTrain() {
    const y = rowY(TRAIN_ROW);
    if (train.phase === "warn") {
      // Semáforo rojo parpadeante a la izquierda de la vía.
      const on = Math.floor(train.t * 6) % 2 === 0;
      const halo = g.createRadialGradient(14, y + CELL / 2, 1, 14, y + CELL / 2, 22);
      halo.addColorStop(0, "rgba(255, 40, 40, 0.5)");
      halo.addColorStop(1, "rgba(255, 40, 40, 0)");
      if (on) {
        g.fillStyle = halo;
        g.fillRect(0, y, 40, CELL);
      }
      g.fillStyle = "#26262e";
      g.fillRect(6, y + 4, 16, CELL - 8);
      g.fillStyle = on ? "#ff2a2a" : "#5a1414";
      g.beginPath();
      g.arc(14, y + 13, 4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = on ? "#5a1414" : "#ff2a2a";
      g.beginPath();
      g.arc(14, y + CELL - 13, 4, 0, Math.PI * 2);
      g.fill();
    }
    if (train.phase !== "pass") return;
    g.fillStyle = "#8a8d98";
    g.fillRect(train.x, y + 5, TRAIN_LEN, CELL - 10);
    g.fillStyle = "#5d606b";
    g.fillRect(train.x, y + CELL - 13, TRAIN_LEN, 3);
    // Ventanas iluminadas.
    g.fillStyle = "#ffd36b";
    for (let wx = 14; wx < TRAIN_LEN - 20; wx += 40) g.fillRect(train.x + wx, y + 11, 22, 10);
    // Morro del tren, en el lado de avance.
    g.fillStyle = "#c0392b";
    g.fillRect(train.dir > 0 ? train.x + TRAIN_LEN - 8 : train.x, y + 5, 8, CELL - 10);
  }
  // Manchas ámbar que se expanden en el punto donde murió el erizo.
  function drawSplat(d: Dying) {
    const k = Math.min(1, d.t / DEATH_MS);
    g.fillStyle = `rgba(255, 176, 0, ${(1 - k * 0.7).toFixed(2)})`;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.4;
      const dist = 6 + k * (16 + (i % 3) * 6);
      const r = 3 + k * (4 + (i % 2) * 3);
      g.beginPath();
      g.arc(d.x + Math.cos(a) * dist, d.y + Math.sin(a) * dist, r, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(d.x, d.y, 6 + k * 9, 0, Math.PI * 2);
    g.fill();
  }
  // HUD de la fila 0: Score a la izquierda, Nivel en el centro y un erizo pequeño por vida a la derecha.
  function drawHud() {
    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(`Score: ${Math.min(score, MAX_SCORE)}`, 10, CELL / 2);
    g.textAlign = "center";
    g.fillText(`Nivel: ${level}`, W / 2, CELL / 2);
    for (let i = 0; i < lives; i++) {
      g.save();
      g.translate(W - 24 - i * 34, CELL / 2);
      g.scale(0.55, 0.55);
      drawHedgehog(0, 0, { x: 0, y: -1 });
      g.restore();
    }
  }
  // Barra de tiempo de la fila 14: amarilla y roja por debajo de 8 s.
  function drawTimeBar() {
    const y = rowY(TIME_BAR_ROW) + CELL / 2;
    const x0 = 100;
    const full = W - x0 - 12;
    g.fillStyle = "#fff";
    g.font = "bold 16px monospace";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText("TIEMPO", 10, y);
    g.fillStyle = "#1c1c28";
    g.fillRect(x0, y - 8, full, 16);
    g.fillStyle = timeLeft < LOW_TIME_S ? "#ff3030" : "#f5ff00";
    g.fillRect(x0, y - 8, full * Math.max(0, Math.min(1, timeLeft / ATTEMPT_S)), 16);
  }
  // Aviso NIVEL N sobre la escena; el juego sigue mientras se ve.
  function drawBanner() {
    g.fillStyle = "rgba(0, 0, 0, 0.5)";
    g.fillRect(0, H / 2 - 40, W, 80);
    g.fillStyle = "#f5ff00";
    g.font = "bold 44px monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`NIVEL ${level}`, W / 2, H / 2);
  }
  function drawEndOverlay() {
    g.fillStyle = "rgba(0, 0, 0, 0.6)";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 64px monospace";
    g.fillText("GAME OVER", W / 2, H / 2 - 30);
    g.font = "bold 24px monospace";
    g.fillText(`PUNTAJE: ${Math.min(score, MAX_SCORE)}`, W / 2, H / 2 + 30);
  }
  function draw() {
    // Lienzo lógico 800×600 a escala 1:1; el bitmap real (× DPR) lo fija el componente.
    const dpr = window.devicePixelRatio || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    drawScene();
    drawRiverObjects();
    drawTraffic();
    drawTrain();
    if (dying) {
      drawSplat(dying);
    } else if (!(over && lives <= 0)) {
      const pos = renderPos();
      drawHedgehog(pos.x, pos.y, player.facing);
    }
    drawHud();
    drawTimeBar();
    if (bannerT > 0) drawBanner();
    if (over) drawEndOverlay();
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const isActive = () => !paused && !over;
  const homeIndex = (x: number) => HOME_COLS.indexOf(Math.round((x - CELL / 2) / CELL));
  const snapToColumn = (x: number) =>
    Math.min(W - CELL / 2, Math.max(CELL / 2, Math.round((x - CELL / 2) / CELL) * CELL + CELL / 2));
  // Inicia un salto de una celda. Fuera de la rejilla o por debajo de la acera, se descarta.
  function startHop(code: string) {
    const d = DIRS[code];
    if (!d) return;
    const toRow = player.row + d.y;
    if (toRow > LOWEST_ROW || toRow < HEDGE_ROW) return;
    // Los saltos laterales no sacan al erizo de las columnas 0..19.
    const sideX = player.x + d.x * CELL;
    if (d.x !== 0 && (sideX < CELL / 2 || sideX > W - CELL / 2)) return;
    // En el río x es continua; al saltar a tierra se redondea a la columna más cercana.
    const toX = isRiverRow(toRow) ? sideX : snapToColumn(sideX);
    // Al seto solo se entra por una madriguera libre; si no, el salto se descarta.
    if (toRow === HEDGE_ROW) {
      const home = homeIndex(toX);
      if (home < 0 || homes[home]) return;
    }
    player.facing = d;
    player.hop = {
      fromX: player.x,
      fromY: player.row * CELL + CELL / 2,
      toX,
      toY: toRow * CELL + CELL / 2,
      t: 0,
    };
  }
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(code: string, down: boolean) {
    if (!down || !isActive() || dying || !(code in DIRS)) return;
    if (player.hop) {
      if (queued === null) queued = code;
      return;
    }
    startHop(code);
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (e.code in DIRS && isActive()) e.preventDefault();
    if (e.repeat) return;
    keyChange(e.code, true);
  };
  // ── Actualización ─────────────────────────────────────────────────────────
  function updateLanes(dt: number) {
    for (const lane of lanes) {
      lane.offset = mod(lane.offset + lane.def.speed * mult() * dt, laneSpan(lane.def));
    }
  }
  // Tren: espera 7–10 s (÷ mult), avisa 1,5 s con el semáforo y cruza la fila 12 en una dirección al azar.
  function updateTrain(dt: number) {
    if (train.phase === "wait") {
      train.t -= dt;
      if (train.t <= 0) train = { phase: "warn", t: 0, x: 0, dir: Math.random() < 0.5 ? 1 : -1 };
    } else if (train.phase === "warn") {
      train.t += dt;
      if (train.t >= TRAIN_WARN_S) {
        train = { phase: "pass", t: 0, x: train.dir > 0 ? -TRAIN_LEN : W, dir: train.dir };
      }
    } else {
      train.x += train.dir * TRAIN_SPEED * dt;
      const gone = train.dir > 0 ? train.x > W : train.x + TRAIN_LEN < 0;
      if (gone) train = { phase: "wait", t: trainWait(), x: 0, dir: train.dir };
    }
  }
  // Solape del hitbox del erizo (28 px centrado) con un rectángulo de fila `row` entre x0 y x1.
  function overlapsRow(px: number, py: number, row: number, x0: number, x1: number) {
    return (
      Math.abs(py - (row * CELL + CELL / 2)) < HITBOX &&
      px + HITBOX / 2 > x0 &&
      px - HITBOX / 2 < x1
    );
  }
  // Un vehículo o el tren que toca al erizo lo mata, también a mitad de salto.
  function hitByTraffic() {
    const { x, y } = renderPos();
    for (const lane of lanes) {
      if (lane.def.kind !== "road") continue;
      for (const lx of laneObjects(lane)) {
        if (overlapsRow(x, y, lane.def.row, lx, lx + lane.def.len)) return true;
      }
    }
    return train.phase === "pass" && overlapsRow(x, y, TRAIN_ROW, train.x, train.x + TRAIN_LEN);
  }
  // Objeto del carril de río bajo el centro del erizo: devuelve su índice o −1.
  function supportIndex(lane: Lane, x: number) {
    return laneObjects(lane).findIndex((lx) => x >= lx && x <= lx + lane.def.len);
  }
  // En el río el erizo se ahoga sin objeto bajo el centro, sobre barriles hundidos o fuera de 0..800.
  function drowns() {
    if (player.hop || !isRiverRow(player.row)) return false;
    if (player.x < 0 || player.x > W) return true;
    const lane = lanes.find((l) => l.def.row === player.row);
    if (!lane) return true;
    const i = supportIndex(lane, player.x);
    return i < 0 || barrelState(lane.def, i) === "sunk";
  }
  const addScore = (points: number) => {
    score = Math.min(score + points, MAX_SCORE);
  };
  // Nuevo intento: el erizo vuelve a la salida con 30 s y sin filas ganadas.
  function resetAttempt() {
    player = spawn();
    queued = null;
    timeLeft = ATTEMPT_S;
    bestRow = START.row;
  }
  // Ocupa la madriguera. La cuarta vacía el seto, sube el nivel y acelera todo.
  function enterHome() {
    const home = homeIndex(player.x);
    homes[home] = true;
    addScore(HOME_POINTS + TIME_POINTS * Math.floor(timeLeft));
    if (homes.every(Boolean)) {
      addScore(LEVEL_POINTS * level);
      homes = HOME_COLS.map(() => false);
      level++;
      bannerT = BANNER_S; // el juego no se detiene mientras se muestra
    }
    resetAttempt();
  }
  // Al aterrizar: +10 por cada fila nueva del intento y, en el seto, entrada a la madriguera.
  function arrive() {
    if (player.row < bestRow) {
      bestRow = player.row;
      addScore(STEP_POINTS);
    }
    if (player.row === HEDGE_ROW) enterHome();
  }
  function die() {
    if (dying) return;
    const { x, y } = renderPos();
    dying = { x, y, t: 0 };
    player.hop = null;
    queued = null;
  }
  function update(dt: number) {
    riverT += dt;
    bannerT = Math.max(0, bannerT - dt);
    updateLanes(dt);
    // Sobre el río, el objeto que sostiene al erizo lo arrastra con su velocidad.
    if (!dying && !player.hop && isRiverRow(player.row)) {
      const lane = lanes.find((l) => l.def.row === player.row);
      if (lane) player.x += lane.def.speed * mult() * dt;
    }
    updateTrain(dt);
    if (dying) {
      // El tiempo del intento queda congelado mientras dura la animación.
      dying.t += dt * 1000;
      if (dying.t >= DEATH_MS) {
        dying = null;
        lives--;
        if (lives <= 0) over = true;
        else resetAttempt();
      }
      return;
    }
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      die();
      return;
    }
    const hop = player.hop;
    if (hop) {
      hop.t += dt * 1000;
      if (hop.t >= HOP_MS) {
        // Aterriza: fija la celda y encadena el salto en cola, si lo hay.
        player.x = hop.toX;
        player.row = Math.round((hop.toY - CELL / 2) / CELL);
        player.hop = null;
        arrive();
        const next = queued;
        queued = null;
        if (next) startHop(next);
      }
    }
    if (drowns() || hitByTraffic()) die();
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, DT_CAP_MS) / 1000;
    lastTime = ts;
    if (isActive()) update(dt);
    else queued = null;
    draw();
    emitStats();
    if (over) notifyGameOver();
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
      queued = null;
    },
    resume() {
      if (!paused) return;
      paused = false;
      lastTime = null; // evita un dt gigante tras la pausa
      queued = null;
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
      queued = null;
      notifyGameOver();
    },
    setKey(code: string, down: boolean) {
      keyChange(code, down);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
    },
  };
}
