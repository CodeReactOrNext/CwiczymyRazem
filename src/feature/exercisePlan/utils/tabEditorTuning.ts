import type { GuitarTuningPreset, Instrument } from "utils/audio/tunings";
import {
  getFileTuning,
  getStandardTuningId,
  getTuningPreset,
  getTuningsFor,
} from "utils/audio/tunings";

/** Rows the Tab Editor draws per instrument — a six-string guitar, a four-string bass. */
export const TAB_EDITOR_STRING_COUNT: Record<Instrument, number> = {
  guitar: 6,
  bass: 4,
};

/** Tunings a tab can be written in here: the instrument's presets on as many strings as the grid has. */
export const tabEditorTunings = (instrument: Instrument): GuitarTuningPreset[] =>
  getTuningsFor(instrument).filter(
    (tuning) => tuning.stringCount === TAB_EDITOR_STRING_COUNT[instrument],
  );

/** The preset behind `tuningId` when the editor offers it for this instrument, else its standard. */
export const resolveTabEditorTuning = (
  instrument: Instrument,
  tuningId: string | null | undefined,
): GuitarTuningPreset =>
  tabEditorTunings(instrument).find((tuning) => tuning.id === tuningId) ??
  getTuningPreset(getStandardTuningId(instrument));

/**
 * The tuning a Guitar Pro track is written in, as one of the editor's presets.
 * Standard when the file doesn't say, or uses a tuning no preset covers.
 */
export const tabEditorTuningFromFile = (
  openStringMidi: readonly number[] | undefined,
  instrument: Instrument,
): GuitarTuningPreset =>
  resolveTabEditorTuning(instrument, getFileTuning(openStringMidi, instrument)?.id);
