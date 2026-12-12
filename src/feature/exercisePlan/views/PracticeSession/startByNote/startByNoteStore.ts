import { create } from "zustand";
import { persist } from "zustand/middleware";

interface StartByNoteSettings {
  /** The player can start by playing the open A string. Per device. */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useStartByNoteSettings = create<StartByNoteSettings>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
    }),
    {
      name: "rq_start_by_note",
      partialize: (state) => ({ enabled: state.enabled }),
    },
  ),
);

/** What the key does — the cue says it in its own words. */
export type StartNoteAction = "start" | "resume" | "again" | "retake";

export type StartNotePhase = "idle" | "hearing" | "done";

export interface StartNoteKey {
  id: string;
  /** Over the bar, a gate or the summary outranks the bar's own key. */
  priority: number;
  press: () => void;
}

interface StartByNoteLive {
  /** The keys the string can press now; the one on top gets it. */
  keys: StartNoteKey[];
  /** The input is open and nothing is in the way (tuner, setup, learn mode). */
  listening: boolean;
  phase: StartNotePhase;
  /** 0–1, how far the key on top is filled. */
  progress: number;
  register: (key: StartNoteKey) => void;
  unregister: (id: string) => void;
  setLive: (live: Partial<Pick<StartByNoteLive, "listening" | "phase" | "progress">>) => void;
}

/** Highest priority wins; among equals, the one that came up last. */
export const topStartNoteKey = (keys: readonly StartNoteKey[]): StartNoteKey | null =>
  keys.reduce<StartNoteKey | null>(
    (top, key) => (!top || key.priority >= top.priority ? key : top),
    null,
  );

/**
 * The session's start-by-note state: which keys a played A string would press,
 * and how far the one on top is. The detector writes it many times a second,
 * so a key paints its fill straight from a subscription, not from a render.
 */
export const useStartByNoteLive = create<StartByNoteLive>()((set) => ({
  keys: [],
  listening: false,
  phase: "idle",
  progress: 0,
  register: (key) =>
    set((state) => ({ keys: [...state.keys.filter((k) => k.id !== key.id), key] })),
  unregister: (id) => set((state) => ({ keys: state.keys.filter((k) => k.id !== id) })),
  setLive: (live) => set(live),
}));
