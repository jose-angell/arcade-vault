// Datos del motor CULEBRA: tablero, velocidad y recortes de fruta de fruits.png.

export const COLS = 20;
export const ROWS = 15;
export const CELL = 40;
export const FRUITS_PER_LEVEL = 5;
export const BASE_STEP_MS = 150;
export const STEP_DEC_MS = 10;
export const MIN_STEP_MS = 60;

// Fila pixel-art de fruits.png (3790×442). Los nombres de sprites.js no coinciden
// con los dibujos, así que es una lista sin nombres, en el mismo orden.
export const FRUIT_FRAMES: { x: number; y: number; w: number; h: number }[] = [
  { x: 34, y: 136, w: 110, h: 160 },
  { x: 186, y: 136, w: 150, h: 160 },
  { x: 378, y: 136, w: 110, h: 160 },
  { x: 540, y: 136, w: 130, h: 160 },
  { x: 712, y: 136, w: 130, h: 160 },
  { x: 894, y: 136, w: 110, h: 160 },
  { x: 1066, y: 136, w: 110, h: 160 },
  { x: 1228, y: 136, w: 130, h: 160 },
  { x: 1400, y: 136, w: 130, h: 160 },
  { x: 1582, y: 136, w: 110, h: 160 },
  { x: 1734, y: 136, w: 150, h: 160 },
  { x: 1906, y: 136, w: 150, h: 160 },
  { x: 2068, y: 136, w: 170, h: 160 },
  { x: 2250, y: 136, w: 140, h: 160 },
  { x: 2432, y: 136, w: 130, h: 160 },
  { x: 2604, y: 136, w: 130, h: 160 },
  { x: 2786, y: 136, w: 110, h: 160 },
  { x: 2948, y: 136, w: 130, h: 160 },
  { x: 3110, y: 136, w: 150, h: 160 },
  { x: 3302, y: 136, w: 110, h: 160 },
  { x: 3454, y: 136, w: 150, h: 160 },
  { x: 3637, y: 136, w: 130, h: 160 },
];
