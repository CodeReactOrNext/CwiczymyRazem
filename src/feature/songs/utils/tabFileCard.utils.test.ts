import type { ParsedGp } from "feature/songs/services/gp5Parser.service";
import { describe, expect, it } from "vitest";

import { partsOf, splitTabName, visibleParts } from "./tabFileCard.utils";

const track = (name: string, trackType: ParsedGp["tracks"][number]["trackType"]) => ({
  name,
  trackType,
  measures: [],
  pan: 0,
  stringCount: 6,
});

describe("splitTabName", () => {
  it("takes the artist and the title apart and drops the extension", () => {
    expect(splitTabName("Metallica - Enter Sandman.rqpack")).toEqual({
      title: "Enter Sandman",
      artist: "Metallica",
    });
  });

  it("cuts at the first dash only", () => {
    expect(splitTabName("King Crimson - Frame by Frame - live.gp5")).toEqual({
      title: "Frame by Frame - live",
      artist: "King Crimson",
    });
  });

  it("keeps a name with no dash as the title", () => {
    expect(splitTabName("warmup_riffs.gp")).toEqual({ title: "warmup_riffs", artist: null });
  });

  it("leaves hyphenated words alone", () => {
    expect(splitTabName("Twenty-One Guns.gpx")).toEqual({ title: "Twenty-One Guns", artist: null });
  });
});

describe("partsOf", () => {
  it("names every track and keeps its kind", () => {
    const parsed: ParsedGp = { tempo: 120, tracks: [track("Lead", "guitar"), track(" ", "bass")] };
    expect(partsOf(parsed)).toEqual([
      { name: "Lead", type: "guitar" },
      { name: "Track 2", type: "bass" },
    ]);
  });
});

describe("visibleParts", () => {
  it("shows the first three and counts the rest", () => {
    const parts = partsOf({
      tempo: 120,
      tracks: ["A", "B", "C", "D", "E"].map((name) => track(name, "guitar")),
    });
    const { shown, hidden } = visibleParts(parts);
    expect(shown.map((part) => part.name)).toEqual(["A", "B", "C"]);
    expect(hidden).toBe(2);
  });
});
