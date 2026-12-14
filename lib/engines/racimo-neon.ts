import type { EngineCallbacks, GameEngine } from "./types";
import {
  AIM_SPEED,
  BANNER_MS,
  CANNON,
  CEIL_Y0,
  COLS_EVEN,
  COLS_ODD,
  FIELD_LEFT,
  FIELD_RIGHT,
  GRID_ROWS,
  H,
  HIT_DIST,
  HUD_H,
  LIMIT_Y,
  MAX_ANGLE,
  PALETTE,
  R,
  ROW_H,
  SHOT_SPEED,
  SUBSTEP,
  W,
  levelConfig,
} from "./racimo-neon-data";
// Motor RACIMO NEÓN: mecánicas definidas en specs/game-jam/racimo-neon/02-motor-y-leaderboard.md.
// Sin globales: todo el estado vive dentro de cada instancia creada por createRacimoNeonGame.
const MAX_SCORE = 10_000_000;
const EMPTY = -1;
const COPY_NEIGHBOR_P = 0.45; // probabilidad de copiar el color de una vecina ya generada
const SPRITE_SCALE = 2; // las esferas se prerenderizan al doble para que se vean nítidas con DPR alto
const SPRITE_HALO = 10; // margen del halo alrededor de la esfera
const TUBE_LEN = 50;
const TUBE_W = 14;
const PANEL_BG = "#07040f";
const FIELD_BG = "#0b0618";
const CYAN = "#00f0ff";
const DT_CAP_MS = 50;
const POP_MS = 250; // duración del anillo de una explosión
const SHAKE_MS = 200; // temblor del techo al bajar
const GRAVITY = 1800; // px/s² de las esferas que caen
type Shot = { x: number; y: number; vx: number; vy: number; color: number };
type Pop = { x: number; y: number; color: number; t: number };
type Faller = { x: number; y: number; vy: number; color: number };
// Las teclas alternativas equivalen a las flechas; la botonera táctil entra con los códigos de las flechas.
const KEY_ALIAS: Record<string, string> = {
  KeyA: "ArrowLeft",
  KeyD: "ArrowRight",
  KeyS: "ArrowDown",
};
const HANDLED = new Set(["ArrowLeft", "ArrowRight", "ArrowDown", "Space"]);
export function createRacimoNeonGame(canvas: HTMLCanvasElement, cb: EngineCallbacks): GameEngine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const g: CanvasRenderingContext2D = ctx;
  // ── Geometría de la rejilla hexagonal ─────────────────────────────────────
  const colsOf = (r: number) => (r % 2 === 0 ? COLS_EVEN : COLS_ODD);
  const cellX = (r: number, c: number) => FIELD_LEFT + R + (r % 2 === 0 ? 0 : R) + c * 2 * R;
  // ── Sprites de esfera: uno por color, con halo, dibujados una sola vez ────
  const spriteSize = (R + SPRITE_HALO) * 2;
  const sprites = PALETTE.map((color) => {
    const sprite = document.createElement("canvas");
    sprite.width = spriteSize * SPRITE_SCALE;
    sprite.height = spriteSize * SPRITE_SCALE;
    const s = sprite.getContext("2d");
    if (!s) throw new Error("Canvas 2D no disponible");
    s.scale(SPRITE_SCALE, SPRITE_SCALE);
    const c = spriteSize / 2;
    const halo = s.createRadialGradient(c, c, R * 0.6, c, c, R + SPRITE_HALO);
    halo.addColorStop(0, color + "88");
    halo.addColorStop(1, color + "00");
    s.fillStyle = halo;
    s.fillRect(0, 0, spriteSize, spriteSize);
    s.fillStyle = color;
    s.beginPath();
    s.arc(c, c, R - 1, 0, Math.PI * 2);
    s.fill();
    const shade = s.createRadialGradient(c - 7, c - 7, 1, c, c, R);
    shade.addColorStop(0, "rgba(255, 255, 255, 0.9)");
    shade.addColorStop(0.3, "rgba(255, 255, 255, 0)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0.4)");
    s.fillStyle = shade;
    s.beginPath();
    s.arc(c, c, R - 1, 0, Math.PI * 2);
    s.fill();
    return sprite;
  });
  function drawSphere(color: number, x: number, y: number) {
    g.drawImage(sprites[color], x - spriteSize / 2, y - spriteSize / 2, spriteSize, spriteSize);
  }
  // ── Estado del juego ──────────────────────────────────────────────────────
  let grid: number[][] = [];
  let ceilY = CEIL_Y0;
  let angle = 0; // grados desde la vertical; 0 apunta hacia arriba
  let loaded = 0;
  let next = 0;
  let shotsLeft = 0;
  let shot: Shot | null = null;
  let bannerT = 0; // ms que le quedan al aviso NIVEL N; mientras dura no se puede disparar
  let shakeT = 0; // ms que le quedan al temblor del techo
  let pops: Pop[] = []; // anillos de explosión, solo visuales
  let falling: Faller[] = []; // esferas sueltas que caen, solo visuales
  let aimLeft = false;
  let aimRight = false;
  let score = 0;
  let level = 1;
  let over = false;
  let paused = false;
  let destroyed = false;
  let gameOverNotified = false;
  let rafId = 0;
  let lastTime: number | null = null;
  let lastStats: { score: number; level: number } | null = null;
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
  // ── Tablero ───────────────────────────────────────────────────────────────
  // Vecinas ya generadas de (r, c): la de la izquierda y las dos de la fila superior.
  function generatedNeighbors(r: number, c: number): number[] {
    const out: number[] = [];
    if (c > 0 && grid[r][c - 1] !== EMPTY) out.push(grid[r][c - 1]);
    if (r > 0) {
      const up = r % 2 === 0 ? [c - 1, c] : [c, c + 1];
      for (const uc of up) {
        if (uc >= 0 && uc < colsOf(r - 1) && grid[r - 1][uc] !== EMPTY) out.push(grid[r - 1][uc]);
      }
    }
    return out;
  }
  function presentColors(): number[] {
    const found = new Set<number>();
    for (const row of grid) for (const v of row) if (v !== EMPTY) found.add(v);
    return [...found];
  }
  const pickColor = () => {
    const colors = presentColors();
    return colors[Math.floor(Math.random() * colors.length)] ?? 0;
  };
  const cellY = (r: number) => ceilY + R + r * ROW_H;
  // Vecinas de (r, c): las dos de su fila y cuatro de las filas contiguas; las filas pares e impares se desplazan al revés.
  function neighbors(r: number, c: number): [number, number][] {
    const diag = r % 2 === 0 ? [c - 1, c] : [c, c + 1];
    const cand: [number, number][] = [
      [r, c - 1],
      [r, c + 1],
      ...diag.map((dc): [number, number] => [r - 1, dc]),
      ...diag.map((dc): [number, number] => [r + 1, dc]),
    ];
    return cand.filter(([nr, nc]) => nr >= 0 && nr < GRID_ROWS && nc >= 0 && nc < colsOf(nr));
  }
  // Celda libre más cercana al centro del proyectil, entre la celda bajo él y sus vecinas (fila mínima 0).
  function nearestFreeCell(x: number, y: number): [number, number] | null {
    const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.round((y - ceilY - R) / ROW_H)));
    const c0 = Math.max(0, Math.min(colsOf(r0) - 1, Math.round((x - cellX(r0, 0)) / (2 * R))));
    const dist = ([r, c]: [number, number]) => Math.hypot(cellX(r, c) - x, cellY(r) - y);
    const free = [[r0, c0] as [number, number], ...neighbors(r0, c0)].filter(
      ([r, c]) => grid[r][c] === EMPTY,
    );
    if (free.length === 0) {
      // Rincón sin hueco entre esas siete celdas: la libre más cercana de toda la rejilla, para no perder el disparo.
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < colsOf(r); c++) if (grid[r][c] === EMPTY) free.push([r, c]);
      }
    }
    if (free.length === 0) return null;
    return free.reduce((best, cell) => (dist(cell) < dist(best) ? cell : best));
  }
  const addScore = (points: number) => {
    score = Math.min(score + points, MAX_SCORE);
  };
  // Esferas del mismo color conectadas a (r, c), por relleno.
  function sameColorGroup(r: number, c: number): [number, number][] {
    const color = grid[r][c];
    const seen = grid.map((row) => row.map(() => false));
    const group: [number, number][] = [];
    const stack: [number, number][] = [[r, c]];
    seen[r][c] = true;
    while (stack.length > 0) {
      const [cr, cc] = stack.pop()!;
      group.push([cr, cc]);
      for (const [nr, nc] of neighbors(cr, cc)) {
        if (!seen[nr][nc] && grid[nr][nc] === color) {
          seen[nr][nc] = true;
          stack.push([nr, nc]);
        }
      }
    }
    return group;
  }
  // Esferas que ya no están conectadas a la fila 0 por una cadena de esferas.
  function floatingSpheres(): [number, number][] {
    const linked = grid.map((row) => row.map(() => false));
    const stack: [number, number][] = [];
    for (let c = 0; c < colsOf(0); c++) {
      if (grid[0][c] !== EMPTY) {
        linked[0][c] = true;
        stack.push([0, c]);
      }
    }
    while (stack.length > 0) {
      const [cr, cc] = stack.pop()!;
      for (const [nr, nc] of neighbors(cr, cc)) {
        if (!linked[nr][nc] && grid[nr][nc] !== EMPTY) {
          linked[nr][nc] = true;
          stack.push([nr, nc]);
        }
      }
    }
    const out: [number, number][] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < colsOf(r); c++)
        if (grid[r][c] !== EMPTY && !linked[r][c]) out.push([r, c]);
    }
    return out;
  }
  // Borde inferior de la esfera más baja del tablero (0 si está vacío).
  function lowestBottom(): number {
    let bottom = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      if (grid[r].some((v) => v !== EMPTY)) bottom = cellY(r) + R;
    }
    return bottom;
  }
  const boardEmpty = () => grid.every((row) => row.every((v) => v === EMPTY));
  // Si la esfera cargada o la siguiente tienen un color que ya no queda en el tablero, se vuelven a sortear.
  function fixShotColors() {
    const present = presentColors();
    if (present.length === 0) return;
    if (!present.includes(loaded)) loaded = pickColor();
    if (!present.includes(next)) next = pickColor();
  }
  // Tras enganchar: grupo de 3 o más, caída de lo suelto, tablero vacío o cuenta atrás del techo.
  function resolveShot(r: number, c: number) {
    const group = sameColorGroup(r, c);
    if (group.length >= 3) {
      for (const [gr, gc] of group) {
        pops.push({ x: cellX(gr, gc), y: cellY(gr), color: grid[gr][gc], t: 0 });
        grid[gr][gc] = EMPTY;
      }
      addScore(10 * level * group.length);
      const loose = floatingSpheres();
      for (const [lr, lc] of loose) {
        falling.push({ x: cellX(lr, lc), y: cellY(lr), vy: 0, color: grid[lr][lc] });
        grid[lr][lc] = EMPTY;
      }
      addScore(30 * level * loose.length);
    }
    if (boardEmpty()) {
      addScore(1000 * level);
      level++;
      buildBoard();
      bannerT = BANNER_MS;
      return;
    }
    shotsLeft--;
    if (shotsLeft <= 0) {
      ceilY += ROW_H;
      shotsLeft = levelConfig(level).shotsPerDrop;
      shakeT = SHAKE_MS;
    }
    fixShotColors();
    // La derrota se comprueba al final de la jugada: una esfera que explota o cae no cuenta.
    if (lowestBottom() > LIMIT_Y) {
      over = true;
      clearAim();
    }
  }
  // El proyectil queda encajado en la rejilla con su color.
  function attachShot(s: Shot) {
    const cell = nearestFreeCell(s.x, s.y);
    shot = null;
    if (!cell) return;
    grid[cell[0]][cell[1]] = s.color;
    resolveShot(cell[0], cell[1]);
  }
  // El proyectil se engancha al acercarse a una esfera (HIT_DIST) o al tocar el techo con su borde superior.
  function touchesCluster(s: Shot) {
    if (s.y - R <= ceilY) return true;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < colsOf(r); c++) {
        if (grid[r][c] !== EMPTY && Math.hypot(cellX(r, c) - s.x, cellY(r) - s.y) < HIT_DIST) {
          return true;
        }
      }
    }
    return false;
  }
  function buildBoard() {
    const { rows, colors, shotsPerDrop } = levelConfig(level);
    ceilY = CEIL_Y0;
    shotsLeft = shotsPerDrop;
    grid = Array.from({ length: GRID_ROWS }, (_, r) => Array<number>(colsOf(r)).fill(EMPTY));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < colsOf(r); c++) {
        const near = generatedNeighbors(r, c);
        grid[r][c] =
          near.length > 0 && Math.random() < COPY_NEIGHBOR_P
            ? near[Math.floor(Math.random() * near.length)]
            : Math.floor(Math.random() * colors);
      }
    }
    loaded = pickColor();
    next = pickColor();
  }
  function initGame() {
    score = 0;
    level = 1;
    angle = 0;
    shot = null;
    bannerT = 0;
    shakeT = 0;
    pops = [];
    falling = [];
    aimLeft = false;
    aimRight = false;
    over = false;
    gameOverNotified = false;
    buildBoard();
  }
  // ── Dibujo ────────────────────────────────────────────────────────────────
  function drawBackground() {
    g.fillStyle = PANEL_BG;
    g.fillRect(0, 0, W, H);
    g.fillStyle = FIELD_BG;
    g.fillRect(FIELD_LEFT, HUD_H, FIELD_RIGHT - FIELD_LEFT, H - HUD_H);
    // Rejilla tenue de fondo dentro del campo.
    g.strokeStyle = "rgba(157, 77, 255, 0.07)";
    g.lineWidth = 1;
    g.beginPath();
    for (let x = FIELD_LEFT + 40; x < FIELD_RIGHT; x += 40) {
      g.moveTo(x + 0.5, HUD_H);
      g.lineTo(x + 0.5, H);
    }
    for (let y = HUD_H + 40; y < H; y += 40) {
      g.moveTo(FIELD_LEFT, y + 0.5);
      g.lineTo(FIELD_RIGHT, y + 0.5);
    }
    g.stroke();
  }
  function drawWalls() {
    g.save();
    g.strokeStyle = CYAN;
    g.lineWidth = 2;
    g.shadowColor = CYAN;
    g.shadowBlur = 12;
    g.beginPath();
    g.moveTo(FIELD_LEFT, HUD_H);
    g.lineTo(FIELD_LEFT, H);
    g.moveTo(FIELD_RIGHT, HUD_H);
    g.lineTo(FIELD_RIGHT, H);
    g.stroke();
    g.restore();
  }
  // Placa metálica desde la franja del HUD hasta ceilY, con borde inferior cian brillante.
  function drawCeiling() {
    const w = FIELD_RIGHT - FIELD_LEFT;
    if (ceilY > HUD_H) {
      const plate = g.createLinearGradient(0, HUD_H, 0, ceilY);
      plate.addColorStop(0, "#4a4a60");
      plate.addColorStop(1, "#2a2a3c");
      g.fillStyle = plate;
      g.fillRect(FIELD_LEFT, HUD_H, w, ceilY - HUD_H);
    }
    g.save();
    g.fillStyle = CYAN;
    g.shadowColor = CYAN;
    g.shadowBlur = 10;
    g.fillRect(FIELD_LEFT, ceilY - 2, w, 3);
    g.restore();
  }
  function drawLimitLine() {
    g.save();
    // Parpadea cuando alguna esfera está a menos de una fila de cruzarla.
    const danger = lowestBottom() > LIMIT_Y - ROW_H;
    g.globalAlpha = danger && Math.floor((lastTime ?? 0) / 180) % 2 === 0 ? 0.2 : 1;
    g.strokeStyle = "#ff2e4d";
    g.lineWidth = 2;
    g.setLineDash([12, 8]);
    g.beginPath();
    g.moveTo(FIELD_LEFT, LIMIT_Y);
    g.lineTo(FIELD_RIGHT, LIMIT_Y);
    g.stroke();
    g.restore();
  }
  function drawGrid() {
    for (let r = 0; r < GRID_ROWS; r++) {
      const y = ceilY + R + r * ROW_H;
      for (let c = 0; c < colsOf(r); c++) {
        if (grid[r][c] !== EMPTY) drawSphere(grid[r][c], cellX(r, c), y);
      }
    }
  }
  // Base semicircular, tubo orientado según el ángulo y la esfera cargada en la base.
  function drawCannon() {
    g.save();
    g.translate(CANNON.x, CANNON.y);
    g.rotate((angle * Math.PI) / 180);
    g.fillStyle = "#00b8c4";
    g.fillRect(-TUBE_W / 2, -TUBE_LEN, TUBE_W, TUBE_LEN);
    g.fillStyle = CYAN;
    g.fillRect(-TUBE_W / 2 - 2, -TUBE_LEN, TUBE_W + 4, 5);
    g.restore();
    g.save();
    g.fillStyle = CYAN;
    g.shadowColor = CYAN;
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(CANNON.x, CANNON.y + 10, 34, Math.PI, 0);
    g.closePath();
    g.fill();
    g.restore();
    drawSphere(loaded, CANNON.x, CANNON.y);
  }
  function drawPanels() {
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 16px monospace";
    g.fillStyle = "#fff";
    g.fillText("TECHO", FIELD_LEFT / 2, HUD_H + 40);
    const total = levelConfig(level).shotsPerDrop;
    const size = 16;
    const gap = 4;
    const perRow = 4;
    for (let i = 0; i < total; i++) {
      const x = FIELD_LEFT / 2 - (perRow * (size + gap) - gap) / 2 + (i % perRow) * (size + gap);
      const y = HUD_H + 70 + Math.floor(i / perRow) * (size + gap);
      const filled = i < shotsLeft;
      const last = i === shotsLeft - 1;
      g.fillStyle = filled ? (last ? "#ff2e4d" : CYAN) : "rgba(255, 255, 255, 0.12)";
      g.fillRect(x, y, size, size);
    }
    g.fillStyle = "#fff";
    g.fillText("SIGUIENTE", FIELD_RIGHT + (W - FIELD_RIGHT) / 2, HUD_H + 40);
    drawSphere(next, FIELD_RIGHT + (W - FIELD_RIGHT) / 2, HUD_H + 90);
  }
  // Anillo que se expande y se desvanece donde explotó cada esfera, y las esferas sueltas cayendo.
  function drawEffects() {
    for (const f of falling) drawSphere(f.color, f.x, f.y);
    g.save();
    g.lineWidth = 3;
    for (const p of pops) {
      const k = Math.min(1, p.t / POP_MS);
      g.globalAlpha = 1 - k;
      g.strokeStyle = PALETTE[p.color];
      g.beginPath();
      g.arc(p.x, p.y, R * (0.8 + 1.2 * k), 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }
  // HUD de la franja superior: Score a la izquierda y Nivel a la derecha.
  function drawHud() {
    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(`Score: ${Math.min(score, MAX_SCORE)}`, 10, HUD_H / 2);
    g.textAlign = "right";
    g.fillText(`Nivel: ${level}`, W - 10, HUD_H / 2);
  }
  // Aviso NIVEL N sobre el campo; se puede apuntar pero no disparar mientras se ve.
  function drawBanner() {
    g.fillStyle = "rgba(0, 0, 0, 0.55)";
    g.fillRect(FIELD_LEFT, H / 2 - 40, FIELD_RIGHT - FIELD_LEFT, 80);
    g.fillStyle = "#ffe600";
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
    drawBackground();
    // El techo tiembla al bajar y arrastra al racimo.
    const shakeX = shakeT > 0 ? Math.sin(shakeT * 0.12) * 3 * (shakeT / SHAKE_MS) : 0;
    g.save();
    g.translate(shakeX, 0);
    drawCeiling();
    g.restore();
    drawLimitLine();
    g.save();
    g.translate(shakeX, 0);
    drawGrid();
    g.restore();
    drawWalls();
    drawEffects();
    drawCannon();
    if (shot) drawSphere(shot.color, shot.x, shot.y);
    drawPanels();
    drawHud();
    if (bannerT > 0) drawBanner();
    if (over) drawEndOverlay();
  }
  // ── Entrada ───────────────────────────────────────────────────────────────
  const isActive = () => !paused && !over;
  // Dispara la esfera cargada desde el cañón. Solo hay un proyectil en vuelo.
  function fire() {
    if (shot || bannerT > 0) return;
    const a = (angle * Math.PI) / 180;
    shot = {
      x: CANNON.x,
      y: CANNON.y,
      vx: Math.sin(a) * SHOT_SPEED,
      vy: -Math.cos(a) * SHOT_SPEED,
      color: loaded,
    };
    loaded = next;
    next = pickColor();
  }
  // Intercambia la cargada y la siguiente; no consume disparo.
  function swap() {
    if (shot) return;
    [loaded, next] = [next, loaded];
  }
  // Teclado y botonera táctil entran por aquí, así se comportan igual.
  function keyChange(rawCode: string, down: boolean) {
    const code = KEY_ALIAS[rawCode] ?? rawCode;
    if (!isActive() || !HANDLED.has(code)) return;
    if (code === "ArrowLeft") aimLeft = down;
    else if (code === "ArrowRight") aimRight = down;
    else if (down && code === "ArrowDown") swap();
    else if (down && code === "Space") fire();
  }
  function clearAim() {
    aimLeft = false;
    aimRight = false;
  }
  function isTypingTarget(t: EventTarget | null) {
    return t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const code = KEY_ALIAS[e.code] ?? e.code;
    if (!HANDLED.has(code)) return;
    if (isActive()) e.preventDefault();
    // Espacio y ↓ actúan una vez por pulsación, sin repetición.
    if (e.repeat && (code === "Space" || code === "ArrowDown")) return;
    keyChange(e.code, true);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    keyChange(e.code, false);
  };
  // ── Actualización ─────────────────────────────────────────────────────────
  // El proyectil avanza en subpasos de como mucho SUBSTEP px y rebota en las paredes laterales.
  function updateShot(dt: number) {
    if (!shot) return;
    const dist = Math.hypot(shot.vx, shot.vy) * dt;
    const steps = Math.max(1, Math.ceil(dist / SUBSTEP));
    const k = dt / steps;
    const minX = FIELD_LEFT + R;
    const maxX = FIELD_RIGHT - R;
    for (let i = 0; i < steps; i++) {
      shot.x += shot.vx * k;
      shot.y += shot.vy * k;
      if (shot.x < minX) {
        shot.x = 2 * minX - shot.x;
        shot.vx = -shot.vx;
      } else if (shot.x > maxX) {
        shot.x = 2 * maxX - shot.x;
        shot.vx = -shot.vx;
      }
      if (touchesCluster(shot)) {
        attachShot(shot);
        return;
      }
    }
  }
  // Efectos visuales: no bloquean la entrada y se congelan con la pausa.
  function updateEffects(dt: number) {
    const ms = dt * 1000;
    shakeT = Math.max(0, shakeT - ms);
    for (const p of pops) p.t += ms;
    pops = pops.filter((p) => p.t < POP_MS);
    for (const f of falling) {
      f.vy += GRAVITY * dt;
      f.y += f.vy * dt;
    }
    falling = falling.filter((f) => f.y < H + R);
  }
  function update(dt: number) {
    const turn = (aimRight ? 1 : 0) - (aimLeft ? 1 : 0);
    angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle + turn * AIM_SPEED * dt));
    bannerT = Math.max(0, bannerT - dt * 1000);
    updateShot(dt);
  }
  // ── Loop principal ────────────────────────────────────────────────────────
  function loop(ts: number) {
    if (destroyed) return;
    const dt = lastTime === null ? 0 : Math.min(ts - lastTime, DT_CAP_MS) / 1000;
    lastTime = ts;
    if (!paused) updateEffects(dt);
    if (isActive()) update(dt);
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
      clearAim();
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
      clearAim();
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
