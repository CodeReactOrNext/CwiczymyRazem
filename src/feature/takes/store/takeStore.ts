import type { TakeEntry, TakeMode } from "types/takes";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { TakeLayout } from "../utils/cameraLayout";
import { DEFAULT_TAKE_LAYOUT, parseTakeLayout } from "../utils/cameraLayout";

export type TakeStatus = "idle" | "starting" | "recording" | "saving";

/** Why the last take did not start or save, in the terms the menu explains it. */
export type TakeFailure = "no_board" | "failed" | "camera_failed" | "camera_changed" | "camera_unmeasured";

/** The sync correction's reach either way, in ms. */
export const MAX_TAKE_TRIM_MS = 150;

/** A camera's measured delay, and the mode it was measured in — it only holds for that mode. */
export interface CameraSync {
  /** How late the camera's picture runs behind the guitar, ms. */
  delayMs: number;
  width: number;
  height: number;
  fps: number;
  measuredAt: number;
}

/** The longest delay a camera is believed to have; anything past it is a bad measurement. */
export const MAX_CAMERA_DELAY_MS = 600;

interface TakeState {
  /** What the player last chose — remembered on this device. */
  mode: TakeMode;
  setMode: (mode: TakeMode) => void;
  /** Audio takes: the guitar and the backing as separate files. */
  split: boolean;
  setSplit: (split: boolean) => void;
  /** Their own correction to how the guitar sits against the backing; positive moves the guitar later. */
  trimMs: number;
  setTrimMs: (trimMs: number) => void;

  /** Video takes: the camera filmed with the tab, or null for the tab alone. */
  cameraId: string | null;
  /** Its name — what its measurement is kept under, since a name outlives a device id. */
  cameraLabel: string;
  setCamera: (camera: { deviceId: string; label: string } | null) => void;
  /** What goes in the picture with the camera, where, and the picture's shape. */
  layout: TakeLayout;
  setLayout: (change: Partial<TakeLayout>) => void;
  /** Each camera's measurement, by name. */
  cameraSync: Record<string, CameraSync>;
  setCameraSync: (label: string, sync: CameraSync) => void;

  /** The take in progress, owned by takeController. */
  status: TakeStatus;
  activeMode: TakeMode | null;
  /** Whether the running take films the camera. */
  activeCamera: boolean;
  startedAt: number | null;
  /** Whether the running take has a guitar at all, and whether it is the amp's sound. */
  guitar: "amp" | "direct" | "none" | null;
  failure: TakeFailure | null;
  /** The take that was just saved, until the next one starts. */
  lastSaved: TakeEntry | null;
  setLive: (
    live: Partial<
      Pick<TakeState, "status" | "activeMode" | "activeCamera" | "startedAt" | "guitar" | "failure" | "lastSaved">
    >,
  ) => void;
}

function clampTrim(value: unknown) {
  const ms = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(-MAX_TAKE_TRIM_MS, Math.min(MAX_TAKE_TRIM_MS, ms));
}

function isCameraSync(value: unknown): value is CameraSync {
  if (!value || typeof value !== "object") return false;
  const sync = value as Record<string, unknown>;
  return (
    typeof sync.delayMs === "number" &&
    Number.isFinite(sync.delayMs) &&
    sync.delayMs >= -MAX_CAMERA_DELAY_MS &&
    sync.delayMs <= MAX_CAMERA_DELAY_MS &&
    typeof sync.width === "number" &&
    typeof sync.height === "number" &&
    typeof sync.fps === "number"
  );
}

function cleanCameraSync(value: unknown): Record<string, CameraSync> {
  if (!value || typeof value !== "object") return {};
  const clean: Record<string, CameraSync> = {};
  for (const [label, sync] of Object.entries(value as Record<string, unknown>)) {
    if (isCameraSync(sync)) clean[label] = { ...sync, measuredAt: Number(sync.measuredAt) || 0 };
  }
  return clean;
}

/** The measurement of the camera the player has chosen, if it has one. */
export function chosenCameraSync(state: Pick<TakeState, "cameraId" | "cameraLabel" | "cameraSync">): CameraSync | null {
  if (!state.cameraId) return null;
  return state.cameraSync[state.cameraLabel] ?? null;
}

export const useTakeStore = create<TakeState>()(
  persist(
    (set) => ({
      mode: "audio",
      setMode: (mode) => set({ mode }),
      split: false,
      setSplit: (split) => set({ split }),
      trimMs: 0,
      setTrimMs: (trimMs) => set({ trimMs: clampTrim(trimMs) }),

      cameraId: null,
      cameraLabel: "",
      setCamera: (camera) => set({ cameraId: camera?.deviceId ?? null, cameraLabel: camera?.label ?? "" }),
      layout: DEFAULT_TAKE_LAYOUT,
      setLayout: (change) => set((state) => ({ layout: { ...state.layout, ...change } })),
      cameraSync: {},
      setCameraSync: (label, sync) =>
        set((state) => ({ cameraSync: { ...state.cameraSync, [label]: sync } })),

      status: "idle",
      activeMode: null,
      activeCamera: false,
      startedAt: null,
      guitar: null,
      failure: null,
      lastSaved: null,
      setLive: (live) => set(live),
    }),
    {
      name: "rq_takes",
      partialize: (state) => ({
        mode: state.mode,
        split: state.split,
        trimMs: state.trimMs,
        cameraId: state.cameraId,
        cameraLabel: state.cameraLabel,
        layout: state.layout,
        cameraSync: state.cameraSync,
      }),
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<TakeState>;
        const cameraId = typeof stored.cameraId === "string" && stored.cameraId ? stored.cameraId : null;
        return {
          ...current,
          mode: stored.mode === "video" ? "video" : "audio",
          split: !!stored.split,
          trimMs: clampTrim(stored.trimMs),
          cameraId,
          cameraLabel: cameraId && typeof stored.cameraLabel === "string" ? stored.cameraLabel : "",
          layout: parseTakeLayout(stored.layout) ?? DEFAULT_TAKE_LAYOUT,
          cameraSync: cleanCameraSync(stored.cameraSync),
        };
      },
    },
  ),
);
