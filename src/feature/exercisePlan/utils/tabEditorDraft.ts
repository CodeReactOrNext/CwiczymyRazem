import type { Instrument } from "utils/audio/tunings";

import type { TablatureMeasure } from "../types/exercise.types";

const DRAFT_KEY = "tab-editor-draft";

type StoredDraft = {
  /** Community exercise the draft belongs to, or null for a brand new one. */
  exerciseId: string | null;
  measures: TablatureMeasure[];
  /** What the tab is written for; absent in drafts from before the bass. */
  instrument?: Instrument;
  /** The tuning preset the tab is written in; absent = standard. */
  tuningId?: string;
};

/**
 * The Tab Editor keeps its work in localStorage so a round-trip to the publish
 * page (or a refresh) doesn't wipe it. The draft is stamped with the exercise
 * it belongs to because that key is shared by every editor session: without the
 * stamp, a draft left over from editing one exercise silently becomes the tab
 * of the next exercise the editor opens.
 */
export const saveTabEditorDraft = (
  exerciseId: string | null,
  measures: TablatureMeasure[],
  instrument: Instrument = "guitar",
  tuningId?: string,
) => {
  try {
    const draft: StoredDraft = { exerciseId, measures, instrument, ...(tuningId && { tuningId }) };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {}
};

/**
 * The stored measures, but only when the draft belongs to `exerciseId` — null
 * when there is nothing saved or the draft is another exercise's. Callers then
 * fall back to the exercise's saved tablature (edit mode) or an empty grid.
 */
export const readTabEditorDraft = (
  exerciseId: string | null,
): TablatureMeasure[] | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    // Drafts written before the stamp existed were always untagged arrays, so
    // they can only be read back as a new exercise's.
    if (Array.isArray(parsed))
      return exerciseId === null ? (parsed as TablatureMeasure[]) : null;

    const draft = parsed as StoredDraft | null;
    if (!draft || !Array.isArray(draft.measures)) return null;
    if ((draft.exerciseId ?? null) !== exerciseId) return null;
    return draft.measures;
  } catch {
    return null;
  }
};

/**
 * The instrument the stored draft is written for, under the same ownership
 * rule as readTabEditorDraft — null when the draft is another exercise's or
 * there is none, so the caller falls back to the exercise's own.
 */
export const readTabEditorDraftInstrument = (
  exerciseId: string | null,
): Instrument | null => {
  if (!readTabEditorDraft(exerciseId)) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return parsed?.instrument === "bass" ? "bass" : "guitar";
  } catch {
    return null;
  }
};

/**
 * The tuning the stored draft is written in, under the same ownership rule as
 * readTabEditorDraft — null when the draft is another exercise's, has none, or
 * there is no draft, so the caller falls back to the exercise's own.
 */
export const readTabEditorDraftTuningId = (
  exerciseId: string | null,
): string | null => {
  if (!readTabEditorDraft(exerciseId)) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return typeof parsed?.tuningId === "string" ? parsed.tuningId : null;
  } catch {
    return null;
  }
};

export const clearTabEditorDraft = () => {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {}
};
