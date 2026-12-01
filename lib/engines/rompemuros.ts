import type { EngineCallbacks, GameEngine } from "./types";
import {
  EXPLOSION_DURATION,
  EXPLOSION_FRAMES,
  LEVELS,
  SPRITES,
  type BlockColor,
} from "./rompemuros-data";
// Port de resources/04-arkanoid/game.js. Sin globales: todo el estado vive
// dentro de cada instancia creada por createRompemurosGame.
const W = 800;
const H = 600;
const SPRITESHEET_URL = "/games/rompemuros/spritesheet-breakout.png";
const BOUNCE_SOUND_URL = "/games/rompemuros/ball-bounce.mp3";
const BREAK_SOUND_URL = "/games/rompemuros/break-sound.mp3";
const BLOCK_COLS = 10;
const BLOCK_W = 64;
const BLOCK_H = 24;
const BLOCKS_ORIGIN_X = (W - BLOCK_COLS * BLOCK_W) / 2;
const BLOCKS_ORIGIN_Y = 80;
const PADDLE_SPEED = 400;
const BASE_BALL_VX = 200;
const BASE_BALL_VY = -300;
const START_LIVES = 3;
const HUD_BALL_SIZE = 16;
const HUD_BALL_GAP = 4;
const POINTS_PER_BLOCK = 10;
const MAX_SCORE = 10_000_000;
interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  color: BlockColor;
  alive: boolean;
}
interface Explosion {
  x: number;
  y: number;
  w: number;
  h: number;
  color: BlockColor;
  elapsed: number; // ms
}
type GameState = "playing" | "gameover" | "win";
export function createRompemurosGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Estado del juego ──────────────────────────────────────────────────────
  const paddle = { x: 0, y: 560, w: 81, h: 14 };
  const ball = { x: 0, y: 0, w: 16, h: 16, vx: BASE_BALL_VX, vy: BASE_BALL_VY };
  let blocks: Block[] = [];
  let explosions: Explosion[] = [];
  let score = 0;
  let lives = START_LIVES;
  let level = 1;
  let state: GameState = "playing";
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
  // ── Spritesheet ───────────────────────────────────────────────────────────
  // Hasta que carga solo se dibuja el fondo negro.
  const sheet = new Image();
  let sheetLoaded = false;
  sheet.onload = () => {
    sheetLoaded = true;
  };
  sheet.src = SPRITESHEET_URL;
  // ── Sonido ────────────────────────────────────────────────────────────────
  // Cada reproducción es una copia del audio base; se guardan las activas para
  // poder callarlas en pause() y destroy().
  const bounceSound = new Audio(BOUNCE_SOUND_URL);
  const breakSound = new Audio(BREAK_SOUND_URL);
  const activeSounds = new Set<HTMLAudioElement>();
  function playSound(base: HTMLAudioElement) {
    const copy = base.cloneNode() as HTMLAudioElement;
    const release = () => activeSounds.delete(copy);
    activeSounds.add(copy);
    copy.addEventListener("ended", release, { once: true });
    // El navegador puede bloquear play() antes de la primera interacción: el
    // juego sigue sin sonido.
    copy.play().catch(release);
  }
  function stopSounds() {
    for (const s of activeSounds) s.pause();
    activeSounds.clear();
  }
  // ── Niveles ───────────────────────────────────────────────────────────────
  function placeBallOnPaddle() {
    const speed = LEVELS[level - 1].speed;
    ball.x = paddle.x + (paddle.w - ball.w) / 2;
    ball.y = paddle.y - ball.h;
    ball.vx = BASE_BALL_VX * speed;
    ball.vy = BASE_BALL_VY * speed;
  }
  function loadLevel(n: number) {
    level = n;
    blocks = LEVELS[n - 1].blocks.map((b) => ({
      x: BLOCKS_ORIGIN_X + b.col * BLOCK_W,
      y: BLOCKS_ORIGIN_Y + b.row * BLOCK_H,
      w: BLOCK_W,
      h: BLOCK_H,
      color: b.color,
      alive: true,
    }));
    explosions = [];
    placeBallOnPaddle();
  }
  function initGame() {
    score = 0;
    lives = START_LIVES;
    state = "playing";
    gameOverNotified = false;
    paddle.x = (W - paddle.w) / 2;
    loadLevel(1);
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  function drawRect(
    r: { sx: number; sy: number; sw: number; sh: number },
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    g.drawImage(sheet, r.sx, r.sy, r.sw, r.sh, x, y, w, h);
  }
  function draw() {
    // Lienzo lógico 800×600 a escala 1:1; el bitmap real (× DPR) lo fija el
    // componente, aquí solo se ajusta la escala.
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    if (!sheetLoaded) return;
    for (const block of blocks)
      if (block.alive) drawRect(SPRITES.blocks[block.color], block.x, block.y, block.w, block.h);
    for (const exp of explosions) {
      const frameIndex = Math.min(Math.floor((exp.elapsed / EXPLOSION_DURATION) * 4), 3);
      drawRect(EXPLOSION_FRAMES[exp.color][frameIndex], exp.x, exp.y, exp.w, exp.h);
    }
    drawRect(SPRITES.paddle, paddle.x, paddle.y, paddle.w, paddle.h);
    drawRect(SPRITES.ball, ball.x, ball.y, ball.w, ball.h);
    if (state === "playing") drawHud();
    else drawEndOverlay(state === "win");
  }
  // HUD del original: Score a la izquierda, Nivel en el centro y una pelota por vida.
  function drawHud() {
    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textBaseline = "top";
    g.textAlign = "left";
    g.fillText(`Score: ${score}`, 10, 10);
    g.textAlign = "center";
    g.fillText(`Nivel: ${level}`, W / 2, 10);
    for (let i = 0; i < lives; i++) {
      const bx = W - 10 - (lives - i) * (HUD_BALL_SIZE + HUD_BALL_GAP);
      drawRect(SPRITES.ball, bx, 10, HUD_BALL_SIZE, HUD_BALL_SIZE);
    }
  }
  // La victoria usa una fuente más pequeña para que el texto quepa en 800 px.
  function drawEndOverlay(won: boolean) {
    g.fillStyle = "rgba(0, 0, 0, 0.6)";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `bold ${won ? 44 : 64}px monospace`;
    g.fillText(won ? "¡COMPLETASTE EL JUEGO!" : "GAME OVER", W / 2, H / 2 - 30);
    g.font = "bold 24px monospace";
    g.fillText(`PUNTAJE: ${Math.min(score, MAX_SCORE)}`, W / 2, H / 2 + 30);
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const keys: Record<string, boolean> = { ArrowLeft: false, ArrowRight: false };
  const isActive = () => !paused && state === "playing";
  function clearInput() {
    for (const k of Object.keys(keys)) keys[k] = false;
  }
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(code: string, down: boolean) {
    if (!(code in keys)) return;
    if (!down) {
      keys[code] = false;
      return;
    }
    if (!isActive()) return;
    keys[code] = true;
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (e.code in keys && isActive()) e.preventDefault();
    keyChange(e.code, true);
  };
  // El keyup siempre suelta la tecla, aunque el foco haya pasado a un input.
  const onKeyUp = (e: KeyboardEvent) => keyChange(e.code, false);
  // El ratón se mapea a la X lógica con el rect del canvas, así funciona con
  // cualquier tamaño del CRT y con cualquier devicePixelRatio.
  const onMouseMove = (e: MouseEvent) => {
    if (!isActive()) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const mouseX = ((e.clientX - rect.left) * W) / rect.width;
    paddle.x = Math.max(0, Math.min(W - paddle.w, mouseX - paddle.w / 2));
  };
  // ── Actualización ─────────────────────────────────────────────────────────
  function update(dt: number) {
    if (keys.ArrowLeft) paddle.x = Math.max(0, paddle.x - PADDLE_SPEED * dt);
    if (keys.ArrowRight) paddle.x = Math.min(W - paddle.w, paddle.x + PADDLE_SPEED * dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    // Rebotes en las paredes izquierda, derecha y superior.
    if (ball.x <= 0) {
      ball.x = 0;
      ball.vx = Math.abs(ball.vx);
      playSound(bounceSound);
    }
    if (ball.x + ball.w >= W) {
      ball.x = W - ball.w;
      ball.vx = -Math.abs(ball.vx);
      playSound(bounceSound);
    }
    if (ball.y <= 0) {
      ball.y = 0;
      ball.vy = Math.abs(ball.vy);
      playSound(bounceSound);
    }
    // Rebote en la paleta: solo invierte vy, sin ángulo.
    if (
      ball.vy > 0 &&
      ball.x + ball.w > paddle.x &&
      ball.x < paddle.x + paddle.w &&
      ball.y + ball.h >= paddle.y &&
      ball.y + ball.h <= paddle.y + paddle.h + 8
    ) {
      ball.y = paddle.y - ball.h;
      ball.vy = -Math.abs(ball.vy);
      playSound(bounceSound);
    }
    // Colisión AABB con como máximo un bloque por frame; invierte vy.
    for (const block of blocks) {
      if (!block.alive || !collideAABB(block)) continue;
      block.alive = false;
      explosions.push({
        x: block.x,
        y: block.y,
        w: block.w,
        h: block.h,
        color: block.color,
        elapsed: 0,
      });
      score = Math.min(score + POINTS_PER_BLOCK, MAX_SCORE);
      ball.vy = -ball.vy;
      playSound(breakSound);
      if (blocks.every((b) => !b.alive)) {
        if (level < LEVELS.length) loadLevel(level + 1);
        else state = "win";
      }
      break;
    }
    // Las explosiones duran EXPLOSION_DURATION ms y se descartan al acabar.
    for (const exp of explosions) exp.elapsed += dt * 1000;
    explosions = explosions.filter((exp) => exp.elapsed < EXPLOSION_DURATION);
    // Pelota perdida: resta una vida y sale de nuevo desde la paleta.
    if (ball.y > H) {
      lives--;
      if (lives <= 0) {
        lives = 0;
        state = "gameover";
      } else {
        placeBallOnPaddle();
      }
    }
  }
  function collideAABB(block: Block) {
    return (
      ball.x < block.x + block.w &&
      ball.x + ball.w > block.x &&
      ball.y < block.y + block.h &&
      ball.y + ball.h > block.y
    );
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, 50) / 1000;
    lastTime = ts;
    if (isActive()) update(dt);
    draw();
    emitStats();
    if (state !== "playing") {
      clearInput();
      notifyGameOver();
    }
    rafId = requestAnimationFrame(loop);
  }
  // ── API pública ───────────────────────────────────────────────────────────
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("mousemove", onMouseMove);
  initGame();
  emitStats();
  rafId = requestAnimationFrame(loop);
  return {
    pause() {
      if (paused) return;
      paused = true;
      clearInput();
      stopSounds();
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
      if (state !== "playing") return;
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
      stopSounds();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("mousemove", onMouseMove);
      sheet.onload = null;
    },
  };
}
