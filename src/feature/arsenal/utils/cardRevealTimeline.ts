/**
 * When each part of an item card arrives on the case opening's reward screen,
 * in seconds from the moment the card starts to land.
 *
 * The condition bar fills segment by segment, the level counts up in its
 * emblem, then the mods and the traits come in one line at a time. Long lists
 * get a shorter step instead of a longer show: a guitar with ten mods should
 * not keep the player waiting for the keys.
 */
export interface CardRevealTimeline {
  /** The first filled condition segment. */
  conditionAt: number;
  segmentStep: number;
  /** The level emblem starts counting. */
  levelAt: number;
  /** How long a number takes to count up. */
  countDuration: number;
  /** The first mod line. */
  affixAt: number;
  affixStep: number;
  /** The first trait line. */
  traitAt: number;
  traitStep: number;
  /** The screen's own keys come in once the card has said its piece. */
  keysAt: number;
}

export interface CardRevealCounts {
  /** Filled segments of the condition bar (0–5). */
  conditionTier: number;
  affixCount: number;
  traitCount: number;
}

const CONDITION_AT = 0.3;
const SEGMENT_STEP = 0.07;
const LEVEL_AT = 0.38;
const COUNT_DURATION = 0.52;
/** All mod lines together never take longer than this, nor the traits. */
const AFFIX_SPAN = 0.6;
const TRAIT_SPAN = 0.5;
const KEYS_EARLIEST = 1.05;
const KEYS_LATEST = 1.4;

export const buildCardRevealTimeline = ({
  conditionTier,
  affixCount,
  traitCount,
}: CardRevealCounts): CardRevealTimeline => {
  const affixAt = CONDITION_AT + conditionTier * SEGMENT_STEP + 0.05;
  const affixStep = affixCount > 0 ? Math.min(0.1, AFFIX_SPAN / affixCount) : 0;
  const traitAt = affixAt + affixCount * affixStep;
  const traitStep =
    traitCount > 0 ? Math.min(0.14, TRAIT_SPAN / traitCount) : 0;
  const lastLine = traitAt + traitCount * traitStep;

  return {
    conditionAt: CONDITION_AT,
    segmentStep: SEGMENT_STEP,
    levelAt: LEVEL_AT,
    countDuration: COUNT_DURATION,
    affixAt,
    affixStep,
    traitAt,
    traitStep,
    keysAt: Math.min(Math.max(lastLine + 0.2, KEYS_EARLIEST), KEYS_LATEST),
  };
};

/**
 * The same reveal starting `by` seconds later — for a card that first has to
 * arrive (flying out of the reel) before its parts are worth watching.
 */
export const delayCardRevealTimeline = (
  timeline: CardRevealTimeline,
  by: number,
): CardRevealTimeline => ({
  ...timeline,
  conditionAt: timeline.conditionAt + by,
  levelAt: timeline.levelAt + by,
  affixAt: timeline.affixAt + by,
  traitAt: timeline.traitAt + by,
  keysAt: timeline.keysAt + by,
});

export interface CardRevealCue {
  /** Seconds from the start of the reveal. */
  at: number;
  kind: "segment" | "line";
  /** Its place among cues of the same kind — a line's chime climbs with it. */
  n: number;
}

/** The moments the reveal makes a sound: every segment, every line. */
export const cardRevealCues = (
  timeline: CardRevealTimeline,
  { conditionTier, affixCount, traitCount }: CardRevealCounts,
): CardRevealCue[] => {
  const segments = Array.from({ length: conditionTier }, (_, n) => ({
    at: timeline.conditionAt + n * timeline.segmentStep,
    kind: "segment" as const,
    n,
  }));
  const affixes = Array.from({ length: affixCount }, (_, n) => ({
    at: timeline.affixAt + n * timeline.affixStep,
    kind: "line" as const,
    n,
  }));
  const traits = Array.from({ length: traitCount }, (_, n) => ({
    at: timeline.traitAt + n * timeline.traitStep,
    kind: "line" as const,
    n: affixCount + n,
  }));
  return [...segments, ...affixes, ...traits];
};
