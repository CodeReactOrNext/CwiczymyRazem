/**
 * The leagues a duel is played in — the player's own level, picked before
 * joining (owner, 2026-12-03). A league decides two things: the exercises a
 * duel draws from (see `DUEL_POOL_BY_LEAGUE`) and who the player meets — only
 * players waiting in the same league. The rating stays one across leagues.
 *
 * Kept light like `duelCategories`, so the rules and the public landing can
 * use it without pulling in the exercise catalogue.
 */
export const DUEL_LEAGUES = ["easy", "medium", "hard"] as const;

export type DuelLeague = (typeof DUEL_LEAGUES)[number];

/**
 * Tickets, challenges and profiles from before the leagues. The pool they
 * drew from was mostly medium drills, so that is where they belong.
 */
export const DUEL_DEFAULT_LEAGUE: DuelLeague = "medium";

export const isDuelLeague = (value: unknown): value is DuelLeague =>
  typeof value === "string" &&
  (DUEL_LEAGUES as readonly string[]).includes(value);

/** A league as sent or stored, cleaned: anything unknown or missing is `fallback`. */
export const normalizeDuelLeague = (
  input: unknown,
  fallback: DuelLeague = DUEL_DEFAULT_LEAGUE,
): DuelLeague => (isDuelLeague(input) ? input : fallback);

/**
 * The league a player starts in before they have ever picked one: the level
 * they gave at onboarding (`users.onboarding.level`). No answer means medium.
 */
export const leagueForOnboardingLevel = (level: unknown): DuelLeague => {
  if (level === "new") return "easy";
  if (level === "experienced") return "hard";
  return DUEL_DEFAULT_LEAGUE;
};
