interface IdleAnswer {
  /** What the session clock read when it was stopped to ask, in ms. */
  clockMs: number;
  /** Epoch ms of the last touch (or the last moment something played). */
  lastActivity: number;
  /** Epoch ms the question went up. */
  askedAt: number;
  /** Epoch ms the player answered. */
  answeredAt: number;
  /** What was on the clock before this session started; never taken back. */
  floorMs: number;
  stillPracticing: boolean;
}

/**
 * What the session clock should read once the "Still practicing?" question is
 * answered. "Yes" means the quiet stretch was practice, and so was the wait for
 * the answer: the clock was stopped for that wait, so it is added back. "No"
 * takes the quiet stretch off again, down to the moment of the last touch.
 */
export const clockAfterIdle = ({
  clockMs,
  lastActivity,
  askedAt,
  answeredAt,
  floorMs,
  stillPracticing,
}: IdleAnswer): number =>
  stillPracticing
    ? clockMs + Math.max(0, answeredAt - askedAt)
    : Math.max(floorMs, clockMs - Math.max(0, askedAt - lastActivity));
