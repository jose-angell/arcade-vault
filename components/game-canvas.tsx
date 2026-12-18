"use client";
import { useEffect, useRef } from "react";
import type { SkinId } from "@/lib/engines/skins";
import type { EngineCallbacks, EngineEntry, GameEngine } from "@/lib/engines/types";
// Resolución lógica del juego. El bitmap real es LOGICAL × devicePixelRatio y
// el CSS (.game-canvas) lo escala al 100 % del .crt-screen.
const LOGICAL_W = 800;
const LOGICAL_H = 600;
interface GameCanvasProps extends EngineCallbacks {
  engine: EngineEntry;
  /** Skin activa: se aplica en caliente sin recrear el motor. */
  skin: SkinId;
  /** Recibe el motor al montarse y null al destruirse. */
  onEngine: (engine: GameEngine | null) => void;
}
export function GameCanvas({ engine, skin, onStats, onGameOver, onEngine }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const instanceRef = useRef<GameEngine | null>(null);
  // Los callbacks viven en una ref para que el motor no se recree cuando el
  // padre cambia de render. La skin también: cambiarla no reinicia la partida.
  const cbRef = useRef({ onStats, onGameOver, onEngine });
  const skinRef = useRef(skin);
  useEffect(() => {
    cbRef.current = { onStats, onGameOver, onEngine };
  });
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(LOGICAL_W * dpr);
    canvas.height = Math.round(LOGICAL_H * dpr);
    const instance = engine.create(
      canvas,
      {
        onStats: (s) => cbRef.current.onStats(s),
        onGameOver: (score) => cbRef.current.onGameOver(score),
      },
      skinRef.current,
    );
    instanceRef.current = instance;
    cbRef.current.onEngine(instance);
    return () => {
      instance.destroy();
      instanceRef.current = null;
      cbRef.current.onEngine(null);
    };
  }, [engine]);
  useEffect(() => {
    skinRef.current = skin;
    instanceRef.current?.setSkin?.(skin);
  }, [skin]);
  return (
    <canvas
      ref={canvasRef}
      className="game-canvas"
      width={LOGICAL_W}
      height={LOGICAL_H}
      aria-label="Área de juego"
    />
  );
}
