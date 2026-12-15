export const W = 800;
export const H = 600;
export const HUD_H = 40;
export const FIELD_TOP = 40;
export const FIELD_BOTTOM = 600;
export const PADDLE_W = 12;
export const PADDLE_H = 90;
export const PLAYER_X = 36; // borde izquierdo; cara de golpeo en x = 48
export const CPU_X = 752; // borde izquierdo y cara de golpeo
export const PLAYER_SPEED = 480; // px/s
export const BALL = 12; // lado de la pelota cuadrada
export const SERVE_SPEED = 360; // px/s
export const SPEED_UP = 1.06; // por golpe de pala
export const MAX_SPEED = 900; // px/s
export const MAX_BOUNCE = 60; // grados respecto a la horizontal
export const SERVE_ANGLE = 25; // grados, saque aleatorio en ±25°
export const SUBSTEP = 6; // px por subpaso de la pelota
export const ANGLE_ERR = 60; // px de error extra de la CPU con tiros a 90°
export const START_LIVES = 5;
export const POINTS_PER_LEVEL = 3;
export const MAX_MULT = 8;
export const SERVE_MS = 1000;
export const BANNER_MS = 1600;
export type LevelConfig = {
  cpuSpeed: number;
  reactMs: number;
  errBase: number;
};
export function levelConfig(level: number): LevelConfig {
  const l = Math.min(level, 7);
  return {
    cpuSpeed: 280 + 40 * (l - 1), // px/s
    reactMs: 240 - 30 * (l - 1),
    errBase: 70 - 6 * (l - 1), // px
  };
}
