// Datos del motor RACIMO NEÓN: geometría, tiempos, paleta y progresión por nivel.
export const W = 800;
export const H = 600;
export const HUD_H = 40;
export const FIELD_LEFT = 160;
export const FIELD_RIGHT = 640;
export const R = 20;
export const ROW_H = Math.sqrt(3) * R; // ≈ 34,64 px
export const COLS_EVEN = 12;
export const COLS_ODD = 11;
export const GRID_ROWS = 14;
export const CEIL_Y0 = 40;
export const LIMIT_Y = 500;
export const CANNON = { x: 400, y: 556 };
export const MAX_ANGLE = 75; // grados desde la vertical
export const AIM_SPEED = 100; // grados por segundo
export const SHOT_SPEED = 900; // px/s
export const SUBSTEP = 5; // px por subpaso del proyectil
export const HIT_DIST = 34; // px entre centros para enganchar
export const BANNER_MS = 1500;
export const PALETTE = ["#00f0ff", "#ff2bd6", "#ffe600", "#39ff14", "#ff8a00", "#9d4dff"];
export function levelConfig(level: number) {
  return {
    rows: Math.min(8, 4 + level),
    colors: Math.min(6, 3 + level),
    shotsPerDrop: Math.max(4, 9 - level),
  };
}
