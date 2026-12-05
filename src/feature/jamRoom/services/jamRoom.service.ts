import type { BandStyleId } from "feature/autoBacking/styles";
import { BAND_STYLES, STUDIO_STYLES } from "feature/autoBacking/styles";
import { deleteDoc, deleteField, doc, FieldPath, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

import type { JamRoomDoc, JamSource, JamTrack } from "../types/jam.types";
import { cleanDone } from "../utils/jamProgress";

/**
 * The player's backing tracks and what they ticked off on each. Owner-only
 * like the rest of `settings` (firestore.rules), so no rule change: nothing
 * here is a reward — ticking is the player's word and gives no points.
 */
const jamRoomRef = (uid: string) => doc(db, "users", uid, "settings", "jamRoom");
const rotationRef = (uid: string) => doc(db, "users", uid, "settings", "rotation");

const SOURCES: readonly JamSource[] = ["generate", "youtube", "file"];
const STYLES: readonly BandStyleId[] = [...BAND_STYLES, ...STUDIO_STYLES];

export const MAX_JAM_TRACKS = 15;

/**
 * The exercise id a track had while it opened in a practice session. The
 * session's report stamped it in the Rotation panel's "last played" map, so a
 * track played that way left that stamp behind.
 */
const sessionExerciseId = (trackId: string) => `jam-${trackId}`;

const parseTrack = (raw: unknown): JamTrack | null => {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const source = SOURCES.find((candidate) => candidate === data.source);
  if (!source || typeof data.id !== "string" || !data.id) return null;
  const style = STYLES.find((candidate) => candidate === data.style);

  return {
    id: data.id,
    name: typeof data.name === "string" ? data.name : "",
    source,
    bars: Array.isArray(data.bars)
      ? data.bars.filter((bar): bar is string => typeof bar === "string")
      : [],
    done: Array.isArray(data.done) ? cleanDone(data.done) : [],
    createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
    ...(typeof data.bpm === "number" && { bpm: data.bpm }),
    ...(style && { style }),
    ...(typeof data.youtubeId === "string" && { youtubeId: data.youtubeId }),
    ...(typeof data.fileName === "string" && { fileName: data.fileName }),
  };
};

export const getJamRoom = async (uid: string): Promise<JamRoomDoc> => {
  const snap = await getDoc(jamRoomRef(uid));
  const data = snap.exists() ? snap.data() : {};
  const tracks = Array.isArray(data.tracks)
    ? data.tracks.map(parseTrack).filter((track): track is JamTrack => track !== null)
    : [];
  return { tracks };
};

/** Firestore rejects `undefined`, so optional fields are only written when set. */
const toStored = (track: JamTrack) => ({
  id: track.id,
  name: track.name,
  source: track.source,
  bars: track.bars,
  done: track.done,
  createdAt: track.createdAt,
  ...(track.bpm !== undefined && { bpm: track.bpm }),
  ...(track.style && { style: track.style }),
  ...(track.youtubeId && { youtubeId: track.youtubeId }),
  ...(track.fileName && { fileName: track.fileName }),
});

/**
 * Replaces the whole list — it is small, and one write keeps it consistent. A
 * removed track goes with it; once the last one goes, so does the document.
 */
export const saveJamTracks = (uid: string, tracks: JamTrack[]) =>
  tracks.length === 0
    ? deleteDoc(jamRoomRef(uid))
    : setDoc(jamRoomRef(uid), { tracks: tracks.map(toStored) }, { merge: true });

/**
 * What a removed track left elsewhere in the database: its "last played"
 * stamp in the Rotation panel. A field delete, not a merge: an empty map under
 * merge would wipe the whole branch. No rotation document, nothing to clean.
 */
export const forgetJamTrack = async (uid: string, trackId: string) => {
  try {
    await updateDoc(
      rotationRef(uid),
      new FieldPath("lastPracticed", "exercise", sessionExerciseId(trackId)),
      deleteField(),
    );
  } catch {
    // A stamp left behind is dead data; it must not fail the removal.
  }
};
