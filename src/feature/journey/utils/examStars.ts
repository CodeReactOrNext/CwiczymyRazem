/** Accuracy (0–100) needed for each exam star; the first one is the pass mark. */
export const EXAM_STAR_ACCURACY = [85, 93, 98] as const;

/**
 * Share of the run's timed notes (0–100) that has to land on time for each
 * star. The pass asks for none: timing rides on the latency calibration, and a
 * player who never calibrated should not fail an exam over it — only miss the
 * higher stars.
 */
export const EXAM_STAR_ON_TIME = [null, 90, 95] as const;

export type ExamStars = 1 | 2 | 3;

/**
 * Stars an exam run earns, or null for a fail. Accuracy sets them (≥85% = 1,
 * ≥93% = 2, ≥98% = 3); the second and third also need the timing above.
 * `onTimePct` is null where timing isn't judged — a clicked exam, an exercise
 * scored on pitch, a run with too few timed notes — and then accuracy decides alone.
 */
export function accuracyToStars(accuracy: number, onTimePct: number | null = null): ExamStars | null {
  let stars = 0;
  while (stars < 3 && accuracy >= EXAM_STAR_ACCURACY[stars]) stars++;
  if (onTimePct !== null) {
    while (stars > 1 && onTimePct < (EXAM_STAR_ON_TIME[stars - 1] ?? 0)) stars--;
  }
  return stars === 0 ? null : (stars as ExamStars);
}

/** What a retake leaves on the step: the better of the saved result and the new one. */
export const bestExamStars = (saved: ExamStars | undefined, earned: ExamStars): ExamStars =>
  saved !== undefined && saved > earned ? saved : earned;

/** One thing the next star asks for that the run did not reach. */
export interface StarGap {
  kind: "accuracy" | "onTime";
  target: number;
  /** What the run got, rounded down so it never reads as the target itself. */
  value: number;
}

/**
 * What a passed run is missing for its next star — only the requirements it
 * fell short of, so a met one does not read as a task. null for a fail (its
 * own message names the pass mark) and for three stars.
 */
export function nextStarGaps(
  accuracy: number,
  onTimePct: number | null = null,
): { star: 2 | 3; gaps: StarGap[] } | null {
  const stars = accuracyToStars(accuracy, onTimePct);
  if (stars === null || stars === 3) return null;
  const gaps: StarGap[] = [];
  const accuracyTarget = EXAM_STAR_ACCURACY[stars];
  if (accuracy < accuracyTarget) {
    gaps.push({ kind: "accuracy", target: accuracyTarget, value: Math.floor(accuracy) });
  }
  const onTimeTarget = EXAM_STAR_ON_TIME[stars];
  if (onTimeTarget !== null && onTimePct !== null && onTimePct < onTimeTarget) {
    gaps.push({ kind: "onTime", target: onTimeTarget, value: Math.floor(onTimePct) });
  }
  return { star: (stars + 1) as 2 | 3, gaps };
}
