import type { TakeEntry, TakeMode } from "types/takes";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { CameraFraming, TakeLayout } from "../utils/cameraLayout";
import { cleanCameraFraming, DEFAULT_CAMERA_FRAMING, DEFAULT_TAKE_LAYOUT, parseTakeLayout } from "../utils/cameraLayout";

/** `countdown`: Start was pressed and the take begins when it runs out. */
export type TakeStatus = "idle" | "countdown" | "starting" | "recording" | "saving";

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

  /** Video takes: the player is filmed too, not only the tab. */
  withCamera: boolean;
  setWithCamera: (withCamera: boolean) => void;
  /** The camera they chose, kept while they record without it. */
  cameraId: string | null;
  /** Its name — what its measurement is kept under, since a name outlives a device id. */
  cameraLabel: string;
  setCamera: (camera: { deviceId: string; label: string } | null) => void;
  /** How each camera's picture is set in its slot, by name. */
  cameraFraming: Record<string, CameraFraming>;
  setCameraFraming: (label: string, change: Partial<CameraFraming>) => void;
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
  /** When the countdown runs out (Date.now()), while one runs. */
  countdownEndsAt: number | null;
  /** Whether the running take has a guitar at all, and whether it is the amp's sound. */
  guitar: "amp" | "direct" | "none" | null;
  failure: TakeFailure | null;
  /** The take that was just saved, until the next one starts. */
  lastSaved: TakeEntry | null;
  setLive: (
    live: Partial<
      Pick<
        TakeState,
        "status" | "activeMode" | "activeCamera" | "startedAt" | "countdownEndsAt" | "guitar" | "failure" | "lastSaved"
      >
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

/** How the chosen camera's picture is set; the default for one never set. */
export function chosenCameraFraming(state: Pick<TakeState, "cameraLabel" | "cameraFraming">): CameraFraming {
  return state.cameraFraming[state.cameraLabel] ?? DEFAULT_CAMERA_FRAMING;
}

/** Whether a take started now would film the player. */
export function filmsCamera(state: Pick<TakeState, "mode" | "withCamera" | "cameraId">): boolean {
  return state.mode === "video" && state.withCamera && !!state.cameraId;
}

function cleanFramings(value: unknown): Record<string, CameraFraming> {
  if (!value || typeof value !== "object") return {};
  const clean: Record<string, CameraFraming> = {};
  for (const [label, framing] of Object.entries(value as Record<string, unknown>)) {
    clean[label] = cleanCameraFraming(framing);
  }
  return clean;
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

      withCamera: false,
      setWithCamera: (withCamera) => set({ withCamera }),
      cameraId: null,
      cameraLabel: "",
      setCamera: (camera) => set({ cameraId: camera?.deviceId ?? null, cameraLabel: camera?.label ?? "" }),
      cameraFraming: {},
      setCameraFraming: (label, change) =>
        set((state) => ({
          cameraFraming: {
            ...state.cameraFraming,
            [label]: cleanCameraFraming({ ...(state.cameraFraming[label] ?? DEFAULT_CAMERA_FRAMING), ...change }),
          },
        })),
      layout: DEFAULT_TAKE_LAYOUT,
      setLayout: (change) => set((state) => ({ layout: { ...state.layout, ...change } })),
      cameraSync: {},
      setCameraSync: (label, sync) =>
        set((state) => ({ cameraSync: { ...state.cameraSync, [label]: sync } })),

      status: "idle",
      activeMode: null,
      activeCamera: false,
      startedAt: null,
      countdownEndsAt: null,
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
        withCamera: state.withCamera,
        cameraId: state.cameraId,
        cameraLabel: state.cameraLabel,
        cameraFraming: state.cameraFraming,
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
          // Before the choice had its own switch, a chosen camera was one being filmed.
          withCamera: typeof stored.withCamera === "boolean" ? stored.withCamera : !!cameraId,
          cameraId,
          cameraLabel: cameraId && typeof stored.cameraLabel === "string" ? stored.cameraLabel : "",
          cameraFraming: cleanFramings(stored.cameraFraming),
          layout: parseTakeLayout(stored.layout) ?? DEFAULT_TAKE_LAYOUT,
          cameraSync: cleanCameraSync(stored.cameraSync),
        };
      },
    },
  ),
);
