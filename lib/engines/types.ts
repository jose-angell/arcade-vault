import type { SkinId } from "./skins";
export interface EngineStats {
  score: number;
  lives: number;
  level: number;
}
export interface EngineCallbacks {
  onStats(stats: EngineStats): void; // solo cuando cambia algún valor
  onGameOver(finalScore: number): void;
}
export interface GameEngine {
  pause(): void;
  resume(): void;
  restart(): void; // nueva partida y reanuda
  end(): void; // fuerza game over → onGameOver
  setKey(code: string, down: boolean): void; // para la botonera táctil
  destroy(): void; // cancela rAF y quita listeners
  /** Cambia la paleta en caliente, sin reiniciar la partida ni tocar la puntuación. */
  setSkin?(skin: SkinId): void;
}
export interface ControlDef {
  label: string;
  code: string;
  legend: string;
}
export interface EngineEntry {
  create(canvas: HTMLCanvasElement, cb: EngineCallbacks, skin: SkinId): GameEngine;
  controls: ControlDef[]; // botonera táctil y leyenda
  /** true si el motor tiene paleta `<id>-skins.ts` con las 3 skins (muestra el selector). */
  skins?: true;
}
