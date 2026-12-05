import type { BandStyleId } from "feature/autoBacking/styles";

/**
 * Where a backing track comes from:
 * - `generate`: our band plays the player's chords, in their style and tempo;
 * - `youtube`: any backing video, played in the session's video panel;
 * - `file`: an audio file on this computer — desktop app only. The file never
 *   leaves the device: it is kept in the app's IndexedDB (services/localAudio).
 */
export type JamSource = "generate" | "youtube" | "file";

export interface JamTrack {
  id: string;
  name: string;
  source: JamSource;
  /** Generate: the band's tempo. Optional for the others. */
  bpm?: number;
  /**
   * Generate: one entry per bar, its chords separated by a space ("Dm7 G7").
   * A bar holds one or two chords. Strings, because Firestore can't store
   * arrays of arrays.
   */
  bars: string[];
  /** Generate: the band playing it. */
  style?: BandStyleId;
  youtubeId?: string;
  /** File: the name shown in the list; the audio stays on the device. */
  fileName?: string;
  /** Ticked step ids (data/jamChecklist), in the order they were ticked. */
  done: number[];
  createdAt: number;
}

export interface JamRoomDoc {
  tracks: JamTrack[];
}

export type NewJamTrack = Omit<JamTrack, "id" | "done" | "createdAt">;
