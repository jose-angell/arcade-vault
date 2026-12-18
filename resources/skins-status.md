# Estado de skins

Memoria del agente `skin-designer`. Todo juego con motor en `lib/engines/` necesita paleta en `lib/engines/<id>-skins.ts` con `clasico`, `neon` y `retro`, y `skins: true` en su entrada de `ENGINES`.

| Id                | Clásico | Neón | Retro | Estado                |
| ----------------- | ------- | ---- | ----- | --------------------- |
| `asteroides`      | sí      | sí   | sí    | ok                    |
| `rompemuros`      | no      | no   | no    | pendiente             |
| `caida-libre`     | no      | no   | no    | pendiente             |
| `culebra`         | no      | no   | no    | pendiente             |
| `cruce-temerario` | no      | no   | no    | pendiente             |
| `racimo-neon`     | no      | no   | no    | pendiente             |
| `duelo-pixel`     | no      | no   | no    | pendiente             |
| `gloton`          | -       | -    | -     | no aplica (sin motor) |
| `invasores`       | -       | -    | -     | no aplica (sin motor) |
| `ranaria`         | -       | -    | -     | no aplica (sin motor) |

Última auditoría: 2026-12-17.

## Notas

- Sistema base añadido el 2026-12-17 con `asteroides` como piloto: `lib/engines/skins.ts`, `create(canvas, cb, skin)`, `GameEngine.setSkin?`, `EngineEntry.skins?: true`, selector en `components/skin-picker.tsx` (usado por `game-player.tsx`) y estilos `.skin-picker` / `.skin-chip` en `app/globals.css`.
- `asteroides`: neón con `shadowBlur` 10 (sin brillo en partículas); retro en fósforo verde con scanlines por patrón precalculado.
- Los motores `pendiente` ignoran el tercer parámetro de `create` y no tienen `setSkin`: el selector no se muestra en ellos hasta migrarlos.
