import {
  SCALE_HUNT_BOXES,
  SCALE_HUNT_SCALES,
  type ScaleHuntBox,
  type ScaleHuntScale,
} from "feature/exercisePlan/logic/scaleHunt/scaleBox";
import {
  SCALE_HUNT_HINTS,
  SCALE_HUNT_ORDERS,
  type ScaleHuntHints,
  type ScaleHuntOrder,
} from "feature/exercisePlan/logic/scaleHunt/scaleHuntRun";
import { NOTES } from "utils/audio/noteUtils";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ScaleHuntSettings {
  scale: ScaleHuntScale;
  /** The key's root, as NOTES spells it. */
  root: string;
  box: ScaleHuntBox;
  order: ScaleHuntOrder;
  hints: ScaleHuntHints;
}

interface ScaleHuntState extends ScaleHuntSettings {
  set: (settings: Partial<ScaleHuntSettings>) => void;
}

const DEFAULTS: ScaleHuntSettings = {
  scale: "minor_pentatonic",
  root: "A",
  box: 1,
  order: "any",
  hints: "all",
};

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/**
 * Which box Scale Note Hunt works on and how — picked under the neck and kept
 * on this device, so the next session opens on the box the player was learning.
 */
export const useScaleHuntStore = create<ScaleHuntState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      set: (settings) => set(settings),
    }),
    {
      name: "rq_scale_hunt",
      version: 0,
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<ScaleHuntSettings>;
        return {
          ...current,
          scale: pick(stored.scale, SCALE_HUNT_SCALES, DEFAULTS.scale),
          root: pick(stored.root, NOTES, DEFAULTS.root),
          box: pick(stored.box, SCALE_HUNT_BOXES, DEFAULTS.box),
          order: pick(stored.order, SCALE_HUNT_ORDERS, DEFAULTS.order),
          hints: pick(stored.hints, SCALE_HUNT_HINTS, DEFAULTS.hints),
        };
      },
      partialize: ({ scale, root, box, order, hints }) => ({ scale, root, box, order, hints }),
    },
  ),
);
