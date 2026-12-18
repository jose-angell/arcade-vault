import { createAsteroidsGame } from "./asteroids";
import { createCaidaLibreGame } from "./caida-libre";
import { createCruceTemerarioGame } from "./cruce-temerario";
import { createCulebraGame } from "./culebra";
import { createDueloPixelGame } from "./duelo-pixel";
import { createRacimoNeonGame } from "./racimo-neon";
import { createRompemurosGame } from "./rompemuros";
import type { EngineEntry } from "./types";
export const ENGINES: Partial<Record<string, EngineEntry>> = {
  asteroides: {
    create: createAsteroidsGame,
    skins: true,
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
  culebra: {
    create: createCulebraGame,
    controls: [
      { label: "▲", code: "ArrowUp", legend: "↑ W" },
      { label: "◀", code: "ArrowLeft", legend: "← A" },
      { label: "▼", code: "ArrowDown", legend: "↓ S" },
      { label: "▶", code: "ArrowRight", legend: "→ D GIRAR" },
    ],
  },
  "duelo-pixel": {
    create: createDueloPixelGame,
    controls: [
      { label: "▲", code: "ArrowUp", legend: "↑ W" },
      { label: "▼", code: "ArrowDown", legend: "↓ S MOVER" },
    ],
  },
  "cruce-temerario": {
    create: createCruceTemerarioGame,
    controls: [
      { label: "▲", code: "ArrowUp", legend: "↑ W" },
      { label: "◀", code: "ArrowLeft", legend: "← A" },
      { label: "▼", code: "ArrowDown", legend: "↓ S" },
      { label: "▶", code: "ArrowRight", legend: "→ D SALTAR" },
    ],
  },
  "racimo-neon": {
    create: createRacimoNeonGame,
    controls: [
      { label: "◀", code: "ArrowLeft", legend: "← A" },
      { label: "▶", code: "ArrowRight", legend: "→ D APUNTAR" },
      { label: "⇄", code: "ArrowDown", legend: "↓ S CAMBIAR" },
      { label: "FUEGO", code: "Space", legend: "ESPACIO DISPARAR" },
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
