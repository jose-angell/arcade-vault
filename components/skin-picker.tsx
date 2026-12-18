"use client";
import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_SKIN, SKIN_IDS, SKIN_LABELS, isSkinId, skinStorageKey } from "@/lib/engines/skins";
import type { SkinId } from "@/lib/engines/skins";
// Preferencia de skin por juego en localStorage (`av:skin:<id>`). Se lee con
// useSyncExternalStore: el servidor y la hidratación usan DEFAULT_SKIN y el
// valor guardado llega justo después de montar, sin mismatch.
const listeners = new Set<() => void>();
// Respaldo en memoria si localStorage no está disponible (modo privado, etc.).
const memory = new Map<string, SkinId>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function readSkin(gameId: string): SkinId {
  const fallback = memory.get(gameId) ?? DEFAULT_SKIN;
  try {
    const stored = window.localStorage.getItem(skinStorageKey(gameId));
    return isSkinId(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
}
export function useGameSkin(gameId: string): [SkinId, (skin: SkinId) => void] {
  const skin = useSyncExternalStore(
    subscribe,
    () => readSkin(gameId),
    () => DEFAULT_SKIN,
  );
  const setSkin = useCallback(
    (next: SkinId) => {
      memory.set(gameId, next);
      try {
        window.localStorage.setItem(skinStorageKey(gameId), next);
      } catch {
        // sin persistencia: se queda en memoria hasta recargar
      }
      listeners.forEach((l) => l());
    },
    [gameId],
  );
  return [skin, setSkin];
}
export function SkinPicker({ skin, onChange }: { skin: SkinId; onChange: (skin: SkinId) => void }) {
  return (
    <div className="skin-picker" role="group" aria-label="Skin del juego">
      <span className="skin-picker-label">SKIN</span>
      <div className="skin-picker-options">
        {SKIN_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={`skin-chip skin-${id}`}
            aria-pressed={skin === id}
            onClick={(e) => {
              onChange(id);
              // Sin foco en el botón: ESPACIO vuelve a disparar en el juego.
              e.currentTarget.blur();
            }}
          >
            <span className="skin-swatch" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {SKIN_LABELS[id]}
          </button>
        ))}
      </div>
    </div>
  );
}
