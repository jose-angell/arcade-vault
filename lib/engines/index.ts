import { createAsteroidsGame } from "./asteroids";
import { createCaidaLibreGame } from "./caida-libre";
import { createRompemurosGame } from "./rompemuros";
import type { EngineEntry } from "./types";
export const ENGINES: Partial<Record<string, EngineEntry>> = {
  asteroides: {
    create: createAsteroidsGame,
    controls: [
      { label: "◀", code: "ArrowLeft", legend: "←" },
      { label: "▶", code: "ArrowRight", legend: "→ ROTAR" },
      { label: "▲", code: "ArrowUp", legend: "↑ PROPULSAR" },
      { label: "FUEGO", code: "Space", legend: "ESPACIO DISPARAR" },
    ],
  },
  rompemuros: {
    create: createRompemurosGame,
    controls: [
      { label: "◀", code: "ArrowLeft", legend: "← → / RATÓN" },
      { label: "▶", code: "ArrowRight", legend: "MOVER" },
    ],
  },
  "caida-libre": {
    create: createCaidaLibreGame,
    controls: [
      { label: "◀", code: "ArrowLeft", legend: "←" },
      { label: "▶", code: "ArrowRight", legend: "→ MOVER" },
      { label: "↻", code: "ArrowUp", legend: "↑ ROTAR" },
      { label: "▼", code: "ArrowDown", legend: "↓ BAJAR" },
      { label: "CAÍDA", code: "Space", legend: "ESPACIO CAÍDA" },
    ],
  },
};
