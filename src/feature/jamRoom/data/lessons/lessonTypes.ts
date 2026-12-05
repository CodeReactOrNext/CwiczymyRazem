/** A step's lesson in one language: the long read behind the step's one-line "about". */
export interface JamLessonText {
  /** What the step is really about and why it works, a paragraph each. */
  idea: string[];
  /** Under the picture: how to read it. */
  caption: string;
  /** How to practise it over your own track, in order. */
  howTo: string[];
  /** What you hear when it works. */
  listenFor: string;
  /** Where players usually go wrong, and what to do instead. */
  traps: string[];
  /** Words in the picture, by the key the figure uses. */
  fig?: Readonly<Record<string, string>>;
}

export type JamLessons = Readonly<Record<number, JamLessonText>>;
