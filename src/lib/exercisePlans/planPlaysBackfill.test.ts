import { describe, expect, it } from "vitest";

import { countPlanPlays } from "./planPlaysBackfill";

describe("countPlanPlays", () => {
  it("counts each player once a day, scored sessions only, never the author", () => {
    const result = countPlanPlays(
      [
        { uid: "a", timestamp: "2026-12-01T10:00:00.000Z", points: 12 },
        { uid: "a", timestamp: "2026-12-01T18:00:00.000Z", points: 30 },
        { uid: "a", timestamp: "2026-12-03T08:00:00.000Z", points: 5 },
        { uid: "b", timestamp: "2026-12-02T08:00:00.000Z", points: 0 },
        { uid: "author", timestamp: "2026-12-02T08:00:00.000Z", points: 40 },
        { uid: "c", timestamp: "not a date", points: 40 },
        { timestamp: "2026-12-02T08:00:00.000Z", points: 40 },
      ],
      "author",
    );

    expect(result.plays).toBe(2);
    expect(result.players).toEqual({ a: "2026-12-03" });
  });
});
