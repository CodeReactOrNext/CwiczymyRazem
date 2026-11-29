import { create } from "zustand";

import type { BackingAlignment } from "../types/backingTrack.types";

/**
 * The session's recording, as the volume menu sees it. PracticeSession owns
 * the recording and publishes it here, so the menu several views deep can
 * show a level for it without the props travelling through every one of them.
 */
interface SessionRecordingState {
  available: boolean;
  volume: number;
  muted: boolean;
  change:
    | ((patch: Partial<Pick<BackingAlignment, "volume" | "muted">>) => void)
    | null;
  publish: (next: Omit<SessionRecordingState, "publish">) => void;
}

export const useSessionRecordingStore = create<SessionRecordingState>()(
  (set) => ({
    available: false,
    volume: 0.8,
    muted: false,
    change: null,
    publish: (next) => set(next),
  }),
);
