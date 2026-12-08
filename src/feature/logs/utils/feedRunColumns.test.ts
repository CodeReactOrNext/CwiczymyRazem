import {
  type FeedStat,
  getFeedRunColumns,
} from "feature/logs/utils/feedRunColumns";
import { describe, expect, it } from "vitest";

const points: FeedStat = { kind: "points", label: "Points", value: 2 };
const time: FeedStat = { kind: "time", label: "Time", value: "3 min" };
const score: FeedStat = { kind: "score", label: "Score", value: "166,099" };
const accuracy: FeedStat = { kind: "accuracy", label: "Accuracy", value: "98%" };
const tempo: FeedStat = { kind: "tempo", label: "Tempo", value: "60 BPM" };
const place: FeedStat = { kind: "place", label: "Place", value: "#1" };

describe("getFeedRunColumns", () => {
  it("has a column for every number any run reports, in slot order", () => {
    const { columns } = getFeedRunColumns([
      [points, time, null, undefined],
      [points, time, score, accuracy],
    ]);

    expect(columns.map((column) => column.slot)).toEqual([0, 1, 2, 3]);
    expect(columns.map((column) => column.kind)).toEqual([
      "points",
      "time",
      "score",
      "accuracy",
    ]);
  });

  it("leaves out a slot no run fills", () => {
    const { columns } = getFeedRunColumns([
      [points, time, score, false, false, place],
      [points, time, score, null, null, place],
    ]);

    expect(columns.map((column) => column.kind)).toEqual([
      "points",
      "time",
      "score",
      "place",
    ]);
  });

  it("folds the points away once the table is too wide for a phone", () => {
    const full = [points, time, score, accuracy, tempo, place];

    expect(getFeedRunColumns([full, full]).foldsPoints).toBe(true);
  });

  it("keeps the points in a table that fits", () => {
    expect(getFeedRunColumns([[points, time]]).foldsPoints).toBe(false);
    expect(
      getFeedRunColumns([[points, time, score, place]]).foldsPoints,
    ).toBe(false);
  });

  it("copes with no runs", () => {
    expect(getFeedRunColumns([])).toEqual({ columns: [], foldsPoints: false });
  });
});
