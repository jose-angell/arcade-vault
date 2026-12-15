import type { EngineCallbacks, GameEngine } from "./types";
import {
  ANGLE_ERR,
  BALL,
  BANNER_MS,
  CPU_X,
  FIELD_BOTTOM,
  FIELD_TOP,
  H,
  levelConfig,
  MAX_BOUNCE,
  MAX_MULT,
  MAX_SPEED,
  PADDLE_H,
  PADDLE_W,
  PLAYER_SPEED,
  PLAYER_X,
  POINTS_PER_LEVEL,
  SERVE_ANGLE,
  SERVE_MS,
  SERVE_SPEED,
  SPEED_UP,
  START_LIVES,
  SUBSTEP,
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
const RED = "#ff2e4d";
const TRAIL_LEN = 6; // posiciones anteriores que dibuja la estela
const FLASH_MS = 300; // destello del borde al perder o ganar un punto
const HIT_MS = 120; // la pala que golpea se ilumina en blanco
const PULSE_MS = 350; // el multiplicador crece un instante al subir
const FIELD_CENTER = (FIELD_TOP + FIELD_BOTTOM) / 2; // 320: reposo de la CPU
const CPU_DEADZONE = 4; // px: la CPU no corrige diferencias menores
// W/S equivalen a ↑/↓; la botonera táctil entra por setKey con los códigos de las flechas.
const UP_CODES = ["ArrowUp", "KeyW"];
const DOWN_CODES = ["ArrowDown", "KeyS"];
export function createDueloPixelGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  let playerY = PADDLE_START_Y; // borde superior de cada pala
  let cpuY = PADDLE_START_Y;
  let ballX = SERVE_X;
  let ballY = SERVE_Y; // esquina superior izquierda de la pelota
  let ballVx = 0;
  let ballVy = 0;
  let ballSpeed = SERVE_SPEED;
  let phase: "serve" | "playing" = "serve";
  let serveT = SERVE_MS; // ms que quedan de saque
  let cpuTarget = FIELD_CENTER; // y a la que la CPU quiere llevar el centro de su pala
  let cpuReactT = 0; // ms de reacción pendientes tras la devolución del jugador
  let cpuErr = 0; // error (px) que la CPU arrastra en este tiro
  let cpuPlanned = true; // false mientras la CPU aún no ha fijado su objetivo para este tiro
  let score = 0;
  let lives = START_LIVES;
  let level = 1; // versión de la CPU
  let rally = 0; // devoluciones del jugador en el punto actual
  let pointsWon = 0; // puntos que ha ganado el jugador en la partida
  let banner = false; // el siguiente saque muestra «LA CPU APRENDE»
  const trail: { x: number; y: number }[] = []; // posiciones anteriores de la pelota
  let flashT = 0; // ms que le quedan al destello del borde
  let flashSide: "left" | "right" | null = null;
  let hitT = 0; // ms que le quedan a la pala iluminada
  let hitBy: "player" | "cpu" | null = null;
  let multT = 0; // ms que le quedan al pulso del multiplicador
  let lastTime: number | null = null;
  let over = false;
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
  const held = new Set<string>(); // códigos de movimiento mantenidos (teclado y botonera)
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
  // Pelota quieta en el centro; al acabar serveT sale hacia el jugador.
  function startServe() {
    phase = "serve";
    serveT = banner ? BANNER_MS : SERVE_MS;
    ballX = SERVE_X;
    ballY = SERVE_Y;
    ballVx = 0;
    ballVy = 0;
    ballSpeed = SERVE_SPEED;
    cpuTarget = FIELD_CENTER;
    cpuReactT = 0;
    cpuPlanned = true;
    trail.length = 0;
  }
  function initGame() {
    playerY = PADDLE_START_Y;
    cpuY = PADDLE_START_Y;
    rally = 0;
    pointsWon = 0;
    banner = false;
    flashT = 0;
    hitT = 0;
    multT = 0;
    startServe();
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
  // Estela: las últimas posiciones de la pelota, cada una más transparente.
  function drawTrail() {
    g.fillStyle = YELLOW;
    trail.forEach((p, i) => {
      g.globalAlpha = ((i + 1) / (TRAIL_LEN + 1)) * 0.4;
      g.fillRect(p.x, p.y, BALL, BALL);
    });
    g.globalAlpha = 1;
  }
  function drawBall() {
    // En el saque la pelota parpadea.
    if (phase === "serve" && Math.floor(serveT / 120) % 2 === 1) return;
    drawTrail();
    g.save();
    g.shadowColor = YELLOW;
    g.shadowBlur = 10;
    g.fillStyle = YELLOW;
    g.fillRect(ballX, ballY, BALL, BALL);
    g.restore();
  }
  // Destello del borde del campo: rojo a la izquierda si pierdes el punto, cian a la derecha si lo ganas.
  function drawFlash() {
    if (flashT <= 0 || !flashSide) return;
    g.globalAlpha = flashT / FLASH_MS;
    g.fillStyle = flashSide === "left" ? RED : CYAN;
    g.fillRect(flashSide === "left" ? 0 : W - 8, FIELD_TOP, 8, FIELD_BOTTOM - FIELD_TOP);
    g.globalAlpha = 1;
  }
  // HUD del canvas: Score a la izquierda, RALLY · xM en el centro y Nivel a la derecha.
  function drawHud() {
    const cy = FIELD_TOP / 2;
    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(`Score: ${Math.min(score, MAX_SCORE)}`, 10, cy);
    g.textAlign = "right";
    g.fillText(`Nivel: ${level}`, W - 10, cy);
    // El multiplicador crece un instante cuando sube.
    const left = `RALLY ${rally} · `;
    const mult = `x${multiplier()}`;
    const wLeft = g.measureText(left).width;
    const pulse = multT > 0 ? 1 + 0.5 * (multT / PULSE_MS) : 1;
    g.textAlign = "left";
    g.font = "bold 18px monospace";
    const x0 = W / 2 - (wLeft + g.measureText(mult).width * pulse) / 2;
    g.fillText(left, x0, cy);
    g.fillStyle = YELLOW;
    g.font = `bold ${Math.round(18 * pulse)}px monospace`;
    g.fillText(mult, x0 + wLeft, cy);
  }
  // Bajo la franja del HUD: vidas del jugador a la izquierda y versión de la CPU a la derecha.
  function drawSides() {
    const y = FIELD_TOP + 22;
    g.textBaseline = "middle";
    g.font = "bold 14px monospace";
    g.textAlign = "left";
    g.fillStyle = CYAN;
    g.fillText("TÚ", 14, y);
    const x0 = 14 + g.measureText("TÚ").width + 10;
    for (let i = 0; i < START_LIVES; i++) {
      if (i < lives) g.fillRect(x0 + i * 14, y - 5, 10, 10);
      else g.strokeRect(x0 + i * 14 + 0.5, y - 4.5, 9, 9);
    }
    g.textAlign = "right";
    g.fillStyle = MAGENTA;
    g.fillText(`CPU v${level}`, W - 14, y);
  }
  // Tras subir de nivel, el saque muestra el aviso.
  function drawBanner() {
    if (!banner || phase !== "serve") return;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = MAGENTA;
    g.font = "bold 40px monospace";
    g.fillText("LA CPU APRENDE", W / 2, 200);
    g.fillStyle = "#fff";
    g.font = "bold 24px monospace";
    g.fillText(`NIVEL ${level}`, W / 2, 244);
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
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    drawField();
    drawFlash();
    // La pala que acaba de golpear se ilumina en blanco un instante.
    drawPaddle(PLAYER_X, playerY, hitBy === "player" && hitT > 0 ? "#fff" : CYAN);
    drawPaddle(CPU_X, cpuY, hitBy === "cpu" && hitT > 0 ? "#fff" : MAGENTA);
    drawBall();
    drawHud();
    drawSides();
    drawBanner();
    if (over) drawEndOverlay();
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const isActive = () => !paused && !over;
  const isMoveCode = (code: string) => UP_CODES.includes(code) || DOWN_CODES.includes(code);
  const isHeld = (codes: string[]) => codes.some((c) => held.has(c));
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(code: string, down: boolean) {
    if (!isMoveCode(code)) return;
    if (!down) held.delete(code);
    else if (isActive()) held.add(code);
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (isMoveCode(e.code) && isActive()) e.preventDefault();
    keyChange(e.code, true);
  };
  // Soltar siempre se procesa, aunque el foco esté en un input, para no dejar teclas pegadas.
  const onKeyUp = (e: KeyboardEvent) => keyChange(e.code, false);
  // ── Actualización ─────────────────────────────────────────────────────────
  // Con las dos teclas mantenidas la pala no se mueve. Se acota al campo.
  function movePlayer(dt: number) {
    const dir = (isHeld(DOWN_CODES) ? 1 : 0) - (isHeld(UP_CODES) ? 1 : 0);
    if (dir === 0) return;
    const y = playerY + (dir * PLAYER_SPEED * dt) / 1000;
    playerY = Math.max(FIELD_TOP, Math.min(FIELD_BOTTOM - PADDLE_H, y));
  }
  // Saque: siempre hacia el jugador, con un ángulo aleatorio en ±SERVE_ANGLE.
  function launchBall() {
    const a = ((Math.random() * 2 - 1) * SERVE_ANGLE * Math.PI) / 180;
    ballSpeed = SERVE_SPEED;
    ballVx = -ballSpeed * Math.cos(a);
    ballVy = ballSpeed * Math.sin(a);
    phase = "playing";
    banner = false;
  }
  // ── Reglas ────────────────────────────────────────────────────────────────
  const addScore = (n: number) => {
    score = Math.min(score + n, MAX_SCORE);
  };
  // ×1 con rally 1–2, ×2 con 3–5, ×3 con 6–8… hasta ×MAX_MULT.
  const multiplier = () => Math.min(MAX_MULT, 1 + Math.floor(rally / 3));
  // Cada devolución del jugador suma 10 × multiplicador y alarga el rally.
  function registerReturn() {
    const before = multiplier();
    rally++;
    addScore(10 * multiplier());
    if (multiplier() > before) multT = PULSE_MS;
  }
  // Punto del jugador: bonus con el multiplicador y el nivel anteriores al punto. Cada
  // POINTS_PER_LEVEL puntos la CPU aprende (sube el nivel) y el siguiente saque muestra el banner.
  function playerWinsPoint() {
    addScore(100 * level * multiplier());
    pointsWon++;
    if (pointsWon % POINTS_PER_LEVEL === 0) {
      level++;
      banner = true;
    }
    rally = 0;
    flashSide = "right";
    flashT = FLASH_MS;
    startServe();
  }
  // Punto de la CPU: el jugador pierde una vida; sin vidas termina la partida.
  function cpuWinsPoint() {
    lives--;
    rally = 0;
    flashSide = "left";
    flashT = FLASH_MS;
    if (lives <= 0) over = true;
    else startServe();
  }
  // Devuelve la pelota desde una pala: el ángulo depende del punto de impacto.
  // dirX es +1 hacia la CPU y −1 hacia el jugador.
  // Devuelve el ángulo de salida en radianes (positivo = hacia abajo).
  function bounceOff(paddleY: number, dirX: 1 | -1) {
    const offset = (ballY + BALL / 2 - (paddleY + PADDLE_H / 2)) / (PADDLE_H / 2 + BALL / 2);
    const theta = (Math.max(-1, Math.min(1, offset)) * MAX_BOUNCE * Math.PI) / 180;
    ballSpeed = Math.min(ballSpeed * SPEED_UP, MAX_SPEED);
    ballVx = dirX * ballSpeed * Math.cos(theta);
    ballVy = ballSpeed * Math.sin(theta);
    return theta;
  }
  // La CPU empieza a «pensar» cuando el jugador devuelve: elige su error (mayor cuanto más
  // angulado es el tiro) y espera reactMs antes de fijar su objetivo.
  function planCpu(theta: number) {
    const cfg = levelConfig(level);
    const errMax = cfg.errBase + ANGLE_ERR * Math.abs(Math.sin(theta));
    cpuErr = (Math.random() * 2 - 1) * errMax;
    cpuReactT = cfg.reactMs;
    cpuPlanned = false;
  }
  // Centro de la pelota cuando llegue a la cara de la CPU (borde izquierdo en CPU_X − BALL),
  // reflejando la trayectoria en los bordes del campo.
  function predictBallY() {
    const t = (CPU_X - BALL - ballX) / ballVx;
    const lo = FIELD_TOP;
    const range = FIELD_BOTTOM - BALL - FIELD_TOP;
    let u = (ballY + ballVy * t - lo) % (2 * range);
    if (u < 0) u += 2 * range;
    if (u > range) u = 2 * range - u;
    return lo + u + BALL / 2;
  }
  const overlapsY = (paddleY: number) => ballY + BALL > paddleY && ballY < paddleY + PADDLE_H;
  // Avanza la pelota en subpasos de como mucho SUBSTEP px para que no atraviese una pala.
  function moveBall(dt: number) {
    const n = Math.max(1, Math.ceil((Math.hypot(ballVx, ballVy) * dt) / 1000 / SUBSTEP));
    for (let i = 0; i < n; i++) {
      const prevLeft = ballX;
      const prevRight = ballX + BALL;
      // La velocidad se lee en cada subpaso: un rebote o un golpe cambia la del siguiente.
      ballX += (ballVx * dt) / 1000 / n;
      ballY += (ballVy * dt) / 1000 / n;
      if (ballY < FIELD_TOP) {
        ballY = FIELD_TOP;
        ballVy = -ballVy;
      } else if (ballY + BALL > FIELD_BOTTOM) {
        ballY = FIELD_BOTTOM - BALL;
        ballVy = -ballVy;
      }
      const playerFace = PLAYER_X + PADDLE_W;
      // Solo hay golpe al cruzar la cara de la pala; una pelota que ya la cruzó sigue de largo.
      if (ballVx < 0 && prevLeft >= playerFace && ballX < playerFace && overlapsY(playerY)) {
        ballX = playerFace;
        hitBy = "player";
        hitT = HIT_MS;
        registerReturn();
        planCpu(bounceOff(playerY, 1));
      } else if (ballVx > 0 && prevRight <= CPU_X && ballX + BALL > CPU_X && overlapsY(cpuY)) {
        ballX = CPU_X - BALL;
        hitBy = "cpu";
        hitT = HIT_MS;
        bounceOff(cpuY, -1);
      }
      // Punto: la pelota sale por un lado.
      if (ballX + BALL < 0) {
        cpuWinsPoint();
        return;
      }
      if (ballX > W) {
        playerWinsPoint();
        return;
      }
    }
  }
  // CPU: con la pelota yendo hacia ella espera su reacción, predice y se mueve a toda velocidad;
  // si no, vuelve al centro a media velocidad. Con |cpuErr| > 51 falla aunque llegue a tiempo.
  function moveCpu(dt: number) {
    const cfg = levelConfig(level);
    let speed = cfg.cpuSpeed / 2;
    if (phase === "playing" && ballVx > 0) {
      speed = cfg.cpuSpeed;
      if (cpuReactT > 0) cpuReactT -= dt;
      else if (!cpuPlanned) {
        cpuTarget = predictBallY() + cpuErr;
        cpuPlanned = true;
      }
    } else cpuTarget = FIELD_CENTER;
    const diff = cpuTarget - (cpuY + PADDLE_H / 2);
    if (Math.abs(diff) <= CPU_DEADZONE) return;
    const step = Math.min(Math.abs(diff), (speed * dt) / 1000) * Math.sign(diff);
    cpuY = Math.max(FIELD_TOP, Math.min(FIELD_BOTTOM - PADDLE_H, cpuY + step));
  }
  function updateBall(dt: number) {
    if (phase === "serve") {
      serveT -= dt;
      if (serveT <= 0) launchBall();
      return;
    }
    trail.push({ x: ballX, y: ballY });
    if (trail.length > TRAIL_LEN) trail.shift();
    moveBall(dt);
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    // El tope evita saltos enormes al volver de una pestaña oculta.
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, DT_CAP_MS);
    lastTime = ts;
    if (isActive()) {
      movePlayer(dt);
      updateBall(dt);
      moveCpu(dt);
    } else held.clear();
    // Los destellos y el pulso del multiplicador se apagan solos, salvo en pausa.
    if (!paused) {
      flashT = Math.max(0, flashT - dt);
      hitT = Math.max(0, hitT - dt);
      multT = Math.max(0, multT - dt);
    }
    draw();
    emitStats();
    if (over) notifyGameOver();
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
      held.clear();
    },
    resume() {
      if (!paused) return;
      paused = false;
      lastTime = null; // evita un dt gigante tras la pausa
      held.clear();
    },
    restart() {
      initGame();
      paused = false;
      lastTime = null;
      held.clear();
      emitStats();
    },
    end() {
      if (over) return;
      over = true;
      paused = false;
      held.clear();
      notifyGameOver();
    },
    setKey(code: string, down: boolean) {
      keyChange(code, down);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };
}
