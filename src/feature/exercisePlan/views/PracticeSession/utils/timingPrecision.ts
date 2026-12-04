/**
 * How tightly a run sat on the beat, read off the measured attack offsets of
 * its hit notes (signed ms, positive = late — see gradeTiming). Notes whose
 * attack couldn't be timed (releases, muted ticks) never get here. A hammer-on
 * or pull-off is timed by when its pitch came up (legatoHold.ts).
 */
export interface TimingPrecision {
  /** Typical distance of a note from its beat: the median of |offset|. Lower is tighter. */
  medianOffsetMs: number;
  /** Where the notes lean: the median signed offset. Negative = ahead of the beat. */
  biasMs: number;
  /** How many timed notes the figures come from. */
  measuredNotes: number;
}

/** Fewer timed notes than this and one stray attack would set the median. */
export const MIN_TIMED_NOTES = 8;

/** Cap on the offsets a run keeps — enough for the longest exercise many times over. */
export const MAX_TIMED_NOTES = 5000;

/** A run's hits whose attack could be timed, and how many of those were on time (grade 3). */
export interface TimedHits {
  onTime: number;
  measured: number;
}

export const emptyTimedHits = (): TimedHits => ({ onTime: 0, measured: 0 });

/**
 * Share of a run's timed notes that landed on time, 0–100 — what an exam's
 * stars ask of the timing. Unlike the grade counts it leaves out the notes
 * that got full marks only because nothing could be measured (releases,
 * muted ticks). null with too few timed notes to speak for the run.
 */
export const onTimePercent = (hits: TimedHits): number | null =>
  hits.measured < MIN_TIMED_NOTES ? null : Math.round((hits.onTime / hits.measured) * 100);

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Median rather than mean: the detector's rare 30+ ms outliers, and the odd
 * note paired with the wrong attack, would otherwise move a whole run's figure.
 */
export const summarizeTimingOffsets = (
  offsetsMs: readonly number[],
): TimingPrecision | null => {
  if (offsetsMs.length < MIN_TIMED_NOTES) return null;
  return {
    medianOffsetMs: Math.round(median(offsetsMs.map(Math.abs))),
    biasMs: Math.round(median(offsetsMs)),
    measuredNotes: offsetsMs.length,
  };
};

/**
 * Most a run's evenness can add to its score, as a share of what its notes
 * earned. Kept small on purpose: a clean run is already at the ceiling, and
 * the bonus only orders clean runs between themselves — tens to a few hundred
 * points, never a jump. It is never shown on its own; it is just in the score.
 */
export const TIMING_BONUS_MAX_SHARE = 0.005;

/** Spread (estimated SD, ms) at or under which a run earns the whole bonus.
 *  A pro's hand sits around 10 ms, and our own measurement adds ~9 ms on
 *  top — under this the difference is the detector's, not the player's. */
export const TIGHT_SPREAD_MS = 15;

/** Spread at or over which a run earns none — an untrained hand's figure. */
export const LOOSE_SPREAD_MS = 50;

/** Share of a run's hits that must have a measured attack for the bonus to
 *  speak for the run, not for a handful of notes we happened to time. Low on
 *  purpose: a clean real run leaves ~40% of its attacks unmeasured (an attack
 *  that runs into the note before it, a softly picked open string) — a
 *  perfect 175-note run timed 100 of them (57%), and 70% here gave it nothing. */
export const MIN_MEASURED_SHARE = 0.3;

/** Turns a median absolute deviation into the SD of a normal spread. */
const MAD_TO_SD = 1.4826;

/**
 * How evenly a run's attacks sat around their own center, as an estimated SD
 * in ms. Measured around the run's median offset, not the beat: a player who
 * leans steadily ahead (as most people do) or a latency calibration a little
 * off moves every note alike, and neither is unevenness. Median-based, so the
 * detector's rare outliers don't decide it. null with too few timed notes.
 */
export const timingSpreadMs = (offsetsMs: readonly number[]): number | null => {
  if (offsetsMs.length < MIN_TIMED_NOTES) return null;
  const center = median(offsetsMs);
  return median(offsetsMs.map((offset) => Math.abs(offset - center))) * MAD_TO_SD;
};

/**
 * The share of its score a run's evenness adds: TIMING_BONUS_MAX_SHARE at or
 * under TIGHT_SPREAD_MS, nothing at or over LOOSE_SPREAD_MS, linear between.
 * Nothing when too few of the run's `hits` had an attack measured.
 */
export const timingBonusShare = (offsetsMs: readonly number[], hits: number): number => {
  if (hits <= 0 || offsetsMs.length / hits < MIN_MEASURED_SHARE) return 0;
  const spread = timingSpreadMs(offsetsMs);
  if (spread === null) return 0;
  const evenness = Math.min(1, Math.max(0, (LOOSE_SPREAD_MS - spread) / (LOOSE_SPREAD_MS - TIGHT_SPREAD_MS)));
  return TIMING_BONUS_MAX_SHARE * evenness;
};

/** The points a bonus of `share` (see timingBonusShare) adds to `score`. One
 *  rounding for the saved score and the counter, so the two always agree. */
export const bonusPoints = (score: number, share: number): number =>
  score > 0 ? Math.round(score * share) : 0;

/** The points a run's evenness adds to `score` (see timingBonusShare). */
export const timingBonus = (score: number, offsetsMs: readonly number[], hits: number): number =>
  bonusPoints(score, timingBonusShare(offsetsMs, hits));
