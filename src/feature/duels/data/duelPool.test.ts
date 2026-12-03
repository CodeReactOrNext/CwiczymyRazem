import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { hasLeaderboard } from "feature/exercisePlan/utils/hasLeaderboard";
import { hasTablatureNotes } from "feature/exercisePlan/utils/hasTablatureNotes";
import { describe, expect, it } from "vitest";

import { DUEL_CATEGORIES, duelCategoryNeedsMic } from "./duelCategories";
import type { DuelLeague } from "./duelLeagues";
import { DUEL_LEAGUES } from "./duelLeagues";
import {
  drawDuelExercise,
  DUEL_EXERCISE_IDS,
  DUEL_POOL,
  DUEL_POOL_BY_LEAGUE,
  duelCategoryOf,
  duelCategoryPool,
  duelLeaguePool,
  duelNeedsMic,
  duelScoreKind,
  getDuelExercise,
  isDuelExercise,
} from "./duelPool";

const MIC_HUNT_MODES = new Set([
  "octaves",
  "region",
  "interval",
  "chord",
  "accumulate",
]);

describe("DUEL_POOL", () => {
  it("resolves every id to a catalogue exercise, once", () => {
    expect(DUEL_POOL).toHaveLength(DUEL_EXERCISE_IDS.length);
    expect(new Set(DUEL_EXERCISE_IDS).size).toBe(DUEL_EXERCISE_IDS.length);
  });

  // Three leagues of their own exercises: more of the catalogue than one pool
  // was, but still a hand-picked part of it.
  it("is a sizeable slice of the catalogue, not most of it", () => {
    const share = DUEL_POOL.length / exercisesAgregat.length;
    expect(share).toBeGreaterThan(0.12);
    expect(share).toBeLessThan(0.4);
    for (const league of DUEL_LEAGUES) {
      const leagueShare =
        duelLeaguePool(league).length / exercisesAgregat.length;
      expect(leagueShare, league).toBeLessThan(0.2);
    }
  });

  it("holds only exercises a player can find in the library", () => {
    for (const exercise of DUEL_POOL) {
      expect(exercise.isHiddenFromLibrary, exercise.id).toBeFalsy();
      expect(exercise.isPlayalong, exercise.id).toBeFalsy();
      expect(hasLeaderboard(exercise), exercise.id).toBe(true);
    }
  });

  it("only draws exercises that end in a score both players can be compared on", () => {
    for (const exercise of DUEL_POOL) {
      const kind = duelScoreKind(exercise);
      if (kind === "quiz" || kind === "click") continue;
      expect(exercise.disableMic, exercise.id).toBeFalsy();
      if (kind === "earTraining") continue;
      const huntMode =
        exercise.noteHuntConfig?.mode ??
        (exercise.noteHuntConfig ? "octaves" : null);
      const isMicTab =
        (hasTablatureNotes(exercise.tablature) || !!exercise.gpFileUrl) &&
        !!exercise.metronomeSpeed;
      const isMicHunt = !!huntMode && MIC_HUNT_MODES.has(huntMode);
      expect(isMicTab || isMicHunt, exercise.id).toBe(true);
    }
  });

  it("mixes technique, theory and hearing", () => {
    const categories = new Set(DUEL_POOL.map((exercise) => exercise.category));
    expect(categories).toEqual(new Set(["technique", "theory", "hearing"]));
  });
});

describe("duelScoreKind", () => {
  it("tells the four ways a duel run is scored apart", () => {
    expect(duelScoreKind(getDuelExercise("spider_x")!)).toBe("mic");
    expect(duelScoreKind(getDuelExercise("chromatic_note_hunt")!)).toBe("mic");
    expect(duelScoreKind(getDuelExercise("fret_click_whole_chromatic")!)).toBe(
      "click",
    );
    expect(duelScoreKind(getDuelExercise("ear_chord_quality_advanced")!)).toBe(
      "quiz",
    );
    expect(
      duelScoreKind({
        riddleConfig: {
          mode: "sequenceRepeat",
          difficulty: "hard",
          noteCount: 5,
        },
      }),
    ).toBe("earTraining");
  });

  it("asks for the mic only where the mic does the scoring", () => {
    expect(duelNeedsMic(getDuelExercise("crazy_train_riff_preview")!)).toBe(
      true,
    );
    expect(duelNeedsMic(getDuelExercise("fret_click_whole_chromatic")!)).toBe(
      false,
    );
    expect(duelNeedsMic(getDuelExercise("ear_progression_basics")!)).toBe(
      false,
    );
  });
});

describe("getDuelExercise", () => {
  it("keeps the mic note hunts out of the draw but playable in old duels", () => {
    for (const id of [
      "chromatic_note_hunt",
      "interval_hunt",
      "fretboard_region_hunt",
    ]) {
      expect(isDuelExercise(id), id).toBe(false);
      expect(getDuelExercise(id), id).not.toBeNull();
    }
  });

  it("still resolves an exercise that has left the pool", () => {
    expect(isDuelExercise("chord_degree_hunt_changes")).toBe(false);
    expect(getDuelExercise("chord_degree_hunt_changes")?.title).toBe(
      "Chords — Degree Hunt (Changes)",
    );
  });

  it("returns null for an id the catalogue doesn't know", () => {
    expect(getDuelExercise("nope")).toBeNull();
  });
});

describe("duel groups", () => {
  it("puts every pool exercise in one group, the same one in every league", () => {
    for (const league of DUEL_LEAGUES) {
      const grouped = DUEL_CATEGORIES.flatMap(
        (category) => DUEL_POOL_BY_LEAGUE[league][category],
      );
      expect(new Set(grouped).size, league).toBe(grouped.length);
      for (const category of DUEL_CATEGORIES) {
        for (const id of DUEL_POOL_BY_LEAGUE[league][category]) {
          expect(duelCategoryOf(id), `${league} ${id}`).toBe(category);
        }
      }
    }
    expect(duelCategoryOf("chromatic_note_hunt")).toBeNull();
  });

  // A group gets a fifth of the draws whatever its size, so a small one
  // repeats its few exercises over and over.
  it("gives every group in every league enough to keep the draws varied", () => {
    for (const league of DUEL_LEAGUES) {
      for (const category of DUEL_CATEGORIES) {
        expect(
          duelCategoryPool(category, league).length,
          `${league} ${category}`,
        ).toBeGreaterThanOrEqual(5);
      }
    }
  });

  // The light list in duelCategories says which groups need the mic; it must match the exercises.
  it("marks a group as mic-scored exactly when its exercises are", () => {
    for (const league of DUEL_LEAGUES) {
      for (const category of DUEL_CATEGORIES) {
        for (const exercise of duelCategoryPool(category, league)) {
          expect(duelNeedsMic(exercise), exercise.id).toBe(
            duelCategoryNeedsMic(category),
          );
        }
      }
    }
  });
});

describe("duel leagues", () => {
  // A league may borrow from the one next to it where the catalogue runs
  // short (hard riffs), never from the far end.
  const LEVELS: Record<DuelLeague, readonly string[]> = {
    easy: ["beginner", "easy", "medium"],
    medium: ["medium"],
    hard: ["medium", "hard"],
  };
  const OWN_LEVEL: Record<DuelLeague, readonly string[]> = {
    easy: ["beginner", "easy"],
    medium: ["medium"],
    hard: ["hard"],
  };

  it("draws each league from its own level", () => {
    for (const league of DUEL_LEAGUES) {
      for (const exercise of duelLeaguePool(league)) {
        expect(LEVELS[league], `${league} ${exercise.id}`).toContain(
          exercise.difficulty,
        );
      }
    }
  });

  it("keeps borrowed exercises a minority in every league", () => {
    for (const league of DUEL_LEAGUES) {
      const pool = duelLeaguePool(league);
      const own = pool.filter((exercise) =>
        OWN_LEVEL[league].includes(exercise.difficulty),
      );
      expect(own.length / pool.length, league).toBeGreaterThan(0.7);
    }
  });

  it("resolves every listed id", () => {
    for (const league of DUEL_LEAGUES) {
      const listed = DUEL_CATEGORIES.flatMap(
        (category) => DUEL_POOL_BY_LEAGUE[league][category],
      );
      expect(duelLeaguePool(league), league).toHaveLength(listed.length);
    }
    expect(new Set(DUEL_EXERCISE_IDS).size).toBe(DUEL_EXERCISE_IDS.length);
  });
});

describe("drawDuelExercise", () => {
  it("stays inside the pool at both ends of the random range", () => {
    expect(DUEL_POOL).toContain(
      drawDuelExercise(undefined, undefined, () => 0),
    );
    expect(DUEL_POOL).toContain(
      drawDuelExercise(undefined, undefined, () => 0.999999),
    );
    expect(drawDuelExercise(undefined, undefined, () => 0)).toBe(
      duelCategoryPool(DUEL_CATEGORIES[0])[0],
    );
  });

  it("draws only from the league it is given", () => {
    for (const league of DUEL_LEAGUES) {
      const pool = duelLeaguePool(league);
      for (let i = 0; i < 50; i++) {
        expect(pool, league).toContain(drawDuelExercise(undefined, league));
      }
    }
    expect(drawDuelExercise(["riffs"], "easy", () => 0).id).toBe(
      "seven_nation_army_riff_preview",
    );
  });

  it("draws only from the groups it is given", () => {
    for (let i = 0; i < 50; i++) {
      const exercise = drawDuelExercise(["ear", "fretboard"]);
      expect(["ear", "fretboard"]).toContain(duelCategoryOf(exercise.id));
    }
  });

  it("picks a group first, so a small group is as likely as a big one", () => {
    // The first random number picks the group: just under half lands on the first of two.
    let call = 0;
    const random = () => (call++ % 2 === 0 ? 0.49 : 0);
    expect(
      duelCategoryOf(
        drawDuelExercise(["fingers", "ear"], undefined, random).id,
      ),
    ).toBe("fingers");
    call = 0;
    const later = () => (call++ % 2 === 0 ? 0.51 : 0);
    expect(
      duelCategoryOf(drawDuelExercise(["fingers", "ear"], undefined, later).id),
    ).toBe("ear");
  });
});
