import { layoutLiveRow, liveNamesQuery } from "components/OnlineUsers/liveRow";
import { describe, expect, it } from "vitest";

describe("layoutLiveRow", () => {
  it("gives the whole row to the online players when nobody practices", () => {
    expect(layoutLiveRow(0, 12)).toEqual({
      shownPracticing: 0,
      isPracticingStacked: false,
      shownOnline: 8,
    });
  });

  it("stands a few practicing players apart and shows everyone who fits", () => {
    expect(layoutLiveRow(3, 2)).toEqual({
      shownPracticing: 3,
      isPracticingStacked: false,
      shownOnline: 2,
    });
  });

  it("shows fewer idle faces the more players practice, but never none", () => {
    const shown = [1, 2, 3, 4].map((count) => layoutLiveRow(count, 20).shownOnline);

    expect(shown).toEqual([6, 4, 2, 2]);
  });

  it("stacks the practicing players once they no longer fit side by side", () => {
    expect(layoutLiveRow(5, 20)).toEqual({
      shownPracticing: 5,
      isPracticingStacked: true,
      shownOnline: 1,
    });
    expect(layoutLiveRow(11, 0)).toEqual({
      shownPracticing: 8,
      isPracticingStacked: true,
      shownOnline: 0,
    });
  });

  it("gives up idle faces for the names of one or two practicing players", () => {
    const shown = [1, 2].map((count) => layoutLiveRow(count, 20, true).shownOnline);

    expect(shown).toEqual([4, 3]);
  });
});

describe("liveNamesQuery", () => {
  it("names one or two practicing players, the second only on a wider screen", () => {
    expect(liveNamesQuery(1, false)).toBe("(min-width: 1400px)");
    expect(liveNamesQuery(2, false)).toBe("(min-width: 1680px)");
    expect(liveNamesQuery(0, false)).toBeNull();
    expect(liveNamesQuery(3, false)).toBeNull();
  });

  it("has room for a single name in the drawer, and none on a phone", () => {
    expect(liveNamesQuery(1, true)).toBe("(min-width: 640px)");
    expect(liveNamesQuery(2, true)).toBeNull();
  });
});
