import { describe, expect, it } from "vitest";

import {
  DUEL_DEFAULT_LEAGUE,
  leagueForOnboardingLevel,
  normalizeDuelLeague,
} from "./duelLeagues";

describe("normalizeDuelLeague", () => {
  it("keeps a known league", () => {
    expect(normalizeDuelLeague("easy")).toBe("easy");
    expect(normalizeDuelLeague("hard")).toBe("hard");
  });

  it("reads a missing or unknown league as the fallback — medium unless told", () => {
    expect(normalizeDuelLeague(undefined)).toBe(DUEL_DEFAULT_LEAGUE);
    expect(normalizeDuelLeague("legendary")).toBe("medium");
    expect(normalizeDuelLeague(2, "easy")).toBe("easy");
  });
});

describe("leagueForOnboardingLevel", () => {
  it("starts a player in the league their onboarding answer points to", () => {
    expect(leagueForOnboardingLevel("new")).toBe("easy");
    expect(leagueForOnboardingLevel("some")).toBe("medium");
    expect(leagueForOnboardingLevel("experienced")).toBe("hard");
  });

  it("puts a player who never answered in the middle", () => {
    expect(leagueForOnboardingLevel(undefined)).toBe("medium");
  });
});
