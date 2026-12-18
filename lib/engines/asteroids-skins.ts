import type { SkinId } from "./skins";
// Paletas de ASTEROIDES. `clasico` replica exactamente los colores originales
// del port (resources/02-asteroids): vectores blancos sobre negro y power-up cian.
export interface AsteroidsPalette {
  bg: string;
  ship: string;
  thrust: string;
  bullet: string;
  asteroid: string;
  /** Componentes "r,g,b" de las partículas; el alfa lo pone el motor. */
  particleRgb: string;
  powerUp: string;
  life: string;
  hudText: string;
  hudAccent: string;
  overlayTitle: string;
  overlaySub: string;
  /** shadowBlur en px lógicos; 0 = sin brillo. Tope de 12 para no hundir los 60 fps. */
  glow: number;
  /** Líneas de barrido dibujadas en el canvas (además de las del CRT). */
  scanlines: string | null;
}
export const ASTEROIDS_SKINS: Record<SkinId, AsteroidsPalette> = {
  clasico: {
    bg: "#000",
    ship: "#fff",
    thrust: "rgba(255, 130, 0, 0.85)",
    bullet: "#fff",
    asteroid: "#fff",
    particleRgb: "255,255,255",
    powerUp: "#0ff",
    life: "#fff",
    hudText: "#fff",
    hudAccent: "#0ff",
    overlayTitle: "#fff",
    overlaySub: "rgba(255,255,255,0.65)",
    glow: 0,
    scanlines: null,
  },
  neon: {
    bg: "#05010d",
    ship: "#00f5ff",
    thrust: "rgba(255, 0, 170, 0.9)",
    bullet: "#f5ff00",
    asteroid: "#ff3df5",
    particleRgb: "255,120,240",
    powerUp: "#39ff14",
    life: "#00f5ff",
    hudText: "#e8f9ff",
    hudAccent: "#39ff14",
    overlayTitle: "#ffffff",
    overlaySub: "rgba(232,249,255,0.75)",
    glow: 10,
    scanlines: null,
  },
  retro: {
    bg: "#020a04",
    ship: "#33ff66",
    thrust: "#1f9e3a",
    bullet: "#b6ff9e",
    asteroid: "#33ff66",
    particleRgb: "51,255,102",
    powerUp: "#b6ff9e",
    life: "#33ff66",
    hudText: "#33ff66",
    hudAccent: "#b6ff9e",
    overlayTitle: "#b6ff9e",
    overlaySub: "rgba(51,255,102,0.7)",
    glow: 0,
    scanlines: "rgba(0, 0, 0, 0.35)",
  },
};
