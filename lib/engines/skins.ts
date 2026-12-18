// Skins visuales de los motores. Solo cambian el aspecto, nunca la jugabilidad.
export type SkinId = "clasico" | "neon" | "retro";
export const SKIN_IDS: readonly SkinId[] = ["clasico", "neon", "retro"];
export const DEFAULT_SKIN: SkinId = "clasico";
export const SKIN_LABELS: Record<SkinId, string> = {
  clasico: "CLÁSICO",
  neon: "NEÓN",
  retro: "RETRO",
};
export function isSkinId(value: unknown): value is SkinId {
  return typeof value === "string" && (SKIN_IDS as readonly string[]).includes(value);
}
/** Clave de `localStorage` donde se recuerda la skin elegida para cada juego. */
export function skinStorageKey(gameId: string): string {
  return `av:skin:${gameId}`;
}
