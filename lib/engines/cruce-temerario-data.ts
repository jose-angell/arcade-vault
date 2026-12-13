// Datos del motor CRUCE TEMERARIO: rejilla, tiempos, carriles de río y carretera, y el tren.
export const COLS = 20;
export const ROWS = 15;
export const CELL = 40;
export const START = { col: 10, row: 13 };
export const HOME_COLS = [2, 7, 12, 17];
export const HOP_MS = 100;
export const ATTEMPT_S = 30;
export const DEATH_MS = 700;
export const SPEED_STEP = 0.12;
export const MAX_MULT = 2;
export type LaneKind = "river" | "road";
export type LaneDef = {
  row: number;
  kind: LaneKind;
  len: number;
  period: number;
  speed: number;
  sinks?: boolean;
};
// Velocidades del nivel 1 en px/s; positivo hacia la derecha.
// Filas 2–6: río (troncos y barriles). Filas 8–11: carretera (camión, coche, tractor, moto).
export const LANES: LaneDef[] = [
  { row: 2, kind: "river", len: 200, period: 360, speed: 50 },
  { row: 3, kind: "river", len: 120, period: 260, speed: -70, sinks: true },
  { row: 4, kind: "river", len: 160, period: 300, speed: 90 },
  { row: 5, kind: "river", len: 80, period: 220, speed: -60, sinks: true },
  { row: 6, kind: "river", len: 120, period: 260, speed: 70 },
  { row: 8, kind: "road", len: 120, period: 380, speed: -60 },
  { row: 9, kind: "road", len: 60, period: 240, speed: 110 },
  { row: 10, kind: "road", len: 80, period: 320, speed: -45 },
  { row: 11, kind: "road", len: 40, period: 300, speed: 160 },
];
// Tren en la fila 12.
export const TRAIN_ROW = 12;
export const TRAIN_LEN = 640;
export const TRAIN_SPEED = 700;
export const TRAIN_WARN_S = 1.5;
export const TRAIN_MIN_S = 7;
export const TRAIN_MAX_S = 10;

// Barriles: ciclo de 5 s con 3 s a flote, 0,8 s de aviso parpadeando y el resto hundidos.
// Cada grupo i se desfasa i × BARREL_PHASE_S segundos.
export const BARREL_CYCLE_S = 5;
export const BARREL_FLOAT_S = 3;
export const BARREL_WARN_S = 0.8;
export const BARREL_PHASE_S = 2.5;
