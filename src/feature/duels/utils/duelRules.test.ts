import type {
  DuelDoc,
  DuelPlayer,
  DuelTicket,
} from "feature/duels/types/duel.types";
import { describe, expect, it } from "vitest";

import {
  canOpenDuel,
  canPlayerRun,
  decidedFeed,
  DUEL_DURATION_MS,
  DUEL_FAME,
  DUEL_FAME_DAILY_DUELS,
  DUEL_FIRST_REMIND_BEFORE_MS,
  DUEL_MAX_OPEN,
  DUEL_MIN_RATING,
  DUEL_RECENT_LIMIT,
  DUEL_REMIND_BEFORE_MS,
  DUEL_START_RATING,
  DUEL_SUBMIT_GRACE_MS,
  duelFameDay,
  duelFamePayout,
  expectedScore,
  hasUnplayedDuel,
  inviteAcceptRefusal,
  isDuelOpenForRuns,
  isEveryoneReady,
  joinRefusal,
  kFactor,
  nextRating,
  nextRemindAt,
  openDuelCount,
  pickOpponentTicket,
  pushRecent,
  readyRefusal,
  reminderHoursLeft,
  resolveDuelOutcome,
  settledProfileUpdate,
  settleDuel,
  toDuelFeedEntry,
  toDuelInviteView,
  toDuelView,
} from "./duelRules";

const player = (
  userId: string,
  patch: Partial<DuelPlayer> = {},
): DuelPlayer => ({
  userId,
  displayName: userId.toUpperCase(),
  avatar: "",
  lvl: 10,
  ratingBefore: DUEL_START_RATING,
  playedBefore: 0,
  bestScore: 0,
  bestAccuracy: 0,
  bestBpm: null,
  attempts: 0,
  lastAttemptAt: null,
  ...patch,
});

const duel = (
  a: Partial<DuelPlayer>,
  b: Partial<DuelPlayer>,
  patch: Partial<DuelDoc> = {},
): DuelDoc => ({
  id: "d1",
  exerciseId: "chicken_pickin",
  status: "active",
  createdAt: 0,
  endsAt: 1000,
  playerIds: ["a", "b"],
  players: { a: player("a", a), b: player("b", b) },
  ...patch,
});

describe("ELO", () => {
  it("gives equal ratings an even chance", () => {
    expect(expectedScore(1200, 1200)).toBe(0.5);
    expect(expectedScore(1400, 1000)).toBeCloseTo(0.909, 3);
  });

  it("moves new players faster", () => {
    expect(kFactor(0)).toBeGreaterThan(kFactor(50));
  });

  it("is zero-sum between equals on the same K", () => {
    const winner = nextRating(1000, 20, 1000, 1);
    const loser = nextRating(1000, 20, 1000, 0);
    expect(winner - 1000).toBe(1000 - loser);
    expect(nextRating(1000, 20, 1000, 0.5)).toBe(1000);
  });

  it("pays more for beating a stronger player", () => {
    const upset = nextRating(1000, 20, 1400, 1) - 1000;
    const expected = nextRating(1400, 20, 1000, 1) - 1400;
    expect(upset).toBeGreaterThan(expected);
  });

  it("never drops below the floor", () => {
    expect(nextRating(DUEL_MIN_RATING, 0, 2000, 0)).toBe(DUEL_MIN_RATING);
  });
});

describe("resolveDuelOutcome", () => {
  it("is void when nobody played", () => {
    expect(resolveDuelOutcome(duel({}, {}))).toEqual({
      kind: "void",
      winnerId: null,
    });
  });

  it("hands a walkover to whoever showed up, whatever they scored", () => {
    expect(resolveDuelOutcome(duel({ attempts: 1, bestScore: 5 }, {}))).toEqual(
      {
        kind: "walkover",
        winnerId: "a",
      },
    );
  });

  it("compares best scores when both played", () => {
    expect(
      resolveDuelOutcome(
        duel({ attempts: 3, bestScore: 800 }, { attempts: 1, bestScore: 900 }),
      ),
    ).toEqual({ kind: "win", winnerId: "b" });
  });

  it("calls an equal best score a draw, however many tries it took", () => {
    expect(
      resolveDuelOutcome(
        duel({ attempts: 9, bestScore: 700 }, { attempts: 1, bestScore: 700 }),
      ),
    ).toEqual({ kind: "draw", winnerId: null });
  });
});

describe("settleDuel", () => {
  it("moves both ratings from where they stand now", () => {
    const settlement = settleDuel(
      duel({ attempts: 2, bestScore: 900 }, { attempts: 2, bestScore: 400 }),
      { a: { rating: 1100, played: 30 }, b: { rating: 1100, played: 30 } },
    );
    expect(settlement.players.a).toEqual({
      result: "won",
      ratingBefore: 1100,
      ratingAfter: 1110,
    });
    expect(settlement.players.b).toEqual({
      result: "lost",
      ratingBefore: 1100,
      ratingAfter: 1090,
    });
  });

  it("starts an unrated player at the starting rating", () => {
    const settlement = settleDuel(duel({ attempts: 1, bestScore: 1 }, {}), {});
    expect(settlement.players.a.ratingBefore).toBe(DUEL_START_RATING);
    expect(settlement.players.a.ratingAfter).toBeGreaterThan(DUEL_START_RATING);
    expect(settlement.players.b.result).toBe("lost");
  });

  it("leaves both ratings alone on a void duel", () => {
    const settlement = settleDuel(duel({}, {}), {
      a: { rating: 1234, played: 3 },
    });
    expect(settlement.players.a).toEqual({
      result: "void",
      ratingBefore: 1234,
      ratingAfter: 1234,
    });
  });
});

describe("open duels", () => {
  const now = 10_000;
  const ticket = (id: string, expiresAt: number) => ({
    id,
    createdAt: 0,
    expiresAt,
  });

  it("counts live tickets and running duels against the limit", () => {
    const profile = {
      tickets: [ticket("t1", now + 1), ticket("t2", now - 1)],
      active: [{ duelId: "d1", opponentId: "x", endsAt: now + 5 }],
    };
    expect(openDuelCount(profile, now)).toBe(2);
    expect(canOpenDuel(profile, now)).toBe(true);
    expect(DUEL_MAX_OPEN).toBe(3);
    expect(
      canOpenDuel(
        { ...profile, tickets: [ticket("t1", now + 1), ticket("t3", now + 1)] },
        now,
      ),
    ).toBe(false);
    expect(canOpenDuel(null, now)).toBe(true);
  });
});

describe("pickOpponentTicket", () => {
  const now = 100;
  const t = (
    id: string,
    userId: string,
    createdAt: number,
    expiresAt = 1000,
  ): DuelTicket => ({
    id,
    userId,
    createdAt,
    expiresAt,
  });

  it("takes the oldest ticket of somebody else", () => {
    const waiting = [t("2", "c", 20), t("1", "me", 5), t("3", "b", 10)];
    expect(pickOpponentTicket(waiting, "me", new Set(), now)?.id).toBe("3");
  });

  it("skips expired tickets and players already in a duel with you", () => {
    const waiting = [t("1", "b", 1, 50), t("2", "c", 2), t("3", "d", 3)];
    expect(pickOpponentTicket(waiting, "me", new Set(["c"]), now)?.id).toBe(
      "3",
    );
  });

  it("finds nobody in an empty or self-only queue", () => {
    expect(pickOpponentTicket([], "me", new Set(), now)).toBeNull();
    expect(
      pickOpponentTicket([t("1", "me", 1)], "me", new Set(), now),
    ).toBeNull();
  });
});

describe("profile bookkeeping", () => {
  it("keeps the recent list newest first, unique and capped", () => {
    const ids = Array.from({ length: DUEL_RECENT_LIMIT }, (_, i) => `d${i}`);
    const next = pushRecent(ids, "d5");
    expect(next[0]).toBe("d5");
    expect(new Set(next).size).toBe(next.length);
    expect(pushRecent(ids, "new")).toHaveLength(DUEL_RECENT_LIMIT);
  });

  it("books a result and closes the duel on the profile", () => {
    const update = settledProfileUpdate(
      {
        played: 2,
        wins: 1,
        losses: 1,
        draws: 0,
        active: [
          { duelId: "d1", opponentId: "b", endsAt: 0 },
          { duelId: "d2", opponentId: "c", endsAt: 0 },
        ],
        recentDuelIds: [],
      },
      "d1",
      { result: "won", ratingBefore: 1000, ratingAfter: 1016 },
      5,
    );
    expect(update).toMatchObject({
      rating: 1016,
      played: 3,
      wins: 2,
      losses: 1,
      draws: 0,
      recentDuelIds: ["d1"],
    });
    expect(update.active).toEqual([
      { duelId: "d2", opponentId: "c", endsAt: 0 },
    ]);
  });

  it("does not count a void duel as played", () => {
    const update = settledProfileUpdate(
      {
        played: 2,
        wins: 1,
        losses: 1,
        draws: 0,
        active: [],
        recentDuelIds: [],
      },
      "d1",
      { result: "void", ratingBefore: 1000, ratingAfter: 1000 },
      5,
    );
    expect(update.played).toBeUndefined();
    expect(update.rating).toBeUndefined();
    expect(update.recentDuelIds).toEqual(["d1"]);
  });
});

describe("toDuelView", () => {
  it("shows only the opponent's attempts while the duel runs", () => {
    const view = toDuelView(
      duel({ attempts: 1, bestScore: 300 }, { attempts: 4, bestScore: 999 }),
      "a",
    )!;
    expect(view.opponent).toEqual({
      revealed: false,
      attempts: 4,
      isReady: false,
    });
    expect(view.me.bestScore).toBe(300);
    expect(view.result).toBeNull();
    expect(JSON.stringify(view)).not.toContain("999");
    expect(JSON.stringify(view)).not.toContain('B"');
  });

  it("reveals everything once settled", () => {
    const settled = duel(
      { attempts: 1, bestScore: 300, ratingAfter: 984 },
      { attempts: 4, bestScore: 999, ratingAfter: 1016 },
      {
        status: "finished",
        outcome: { kind: "win", winnerId: "b", settledAt: 2000 },
      },
    );
    const view = toDuelView(settled, "a")!;
    expect(view.result).toBe("lost");
    expect(view.ratingDelta).toBe(-16);
    expect(view.opponent).toMatchObject({
      revealed: true,
      displayName: "B",
      bestScore: 999,
    });
  });

  it("says who pressed Ready, and when a settled duel was settled", () => {
    const running = toDuelView(
      duel({ attempts: 2, readyAt: 500 }, { attempts: 1 }),
      "b",
    )!;
    expect(running.me.isReady).toBe(false);
    expect(running.opponent).toMatchObject({ revealed: false, isReady: true });
    expect(running.settledAt).toBeNull();

    const settled = toDuelView(
      duel(
        { attempts: 2, readyAt: 500 },
        { attempts: 1, readyAt: 600 },
        {
          status: "finished",
          outcome: { kind: "win", winnerId: "a", settledAt: 600 },
        },
      ),
      "a",
    )!;
    expect(settled.me.isReady).toBe(true);
    expect(settled.settledAt).toBe(600);
  });

  it("returns nothing to somebody outside the duel", () => {
    expect(toDuelView(duel({}, {}), "zz")).toBeNull();
  });
});

describe("decidedFeed", () => {
  const settled = (kind: "win" | "void", [x, y]: [string, string]) =>
    toDuelFeedEntry(
      duel(
        {},
        {},
        {
          id: `${kind}-${x}${y}`,
          playerIds: [x, y],
          players: { [x]: player(x), [y]: player(y) },
          status: "finished",
          outcome: {
            kind,
            winnerId: kind === "void" ? null : x,
            settledAt: 1,
          },
        },
      ),
    )!;

  it("leaves out only the duels nobody played", () => {
    const first = settled("win", ["a", "b"]);
    const second = settled("win", ["c", "d"]);
    const empty = settled("void", ["c", "e"]);
    expect(decidedFeed([first, empty, second])).toEqual([first, second]);
  });
});

describe("toDuelFeedEntry", () => {
  it("keeps a running duel out of the feed", () => {
    expect(toDuelFeedEntry(duel({ attempts: 2 }, { attempts: 1 }))).toBeNull();
  });

  it("puts the winner first with both scores and rating moves", () => {
    const entry = toDuelFeedEntry(
      duel(
        { attempts: 1, bestScore: 300, ratingAfter: 984 },
        { attempts: 4, bestScore: 999, ratingAfter: 1016 },
        {
          status: "finished",
          outcome: { kind: "win", winnerId: "b", settledAt: 2000 },
        },
      ),
    )!;
    expect(entry.kind).toBe("win");
    expect(entry.settledAt).toBe(2000);
    expect(entry.players.map((side) => side.userId)).toEqual(["b", "a"]);
    expect(entry.players[0]).toMatchObject({
      displayName: "B",
      bestScore: 999,
      ratingBefore: DUEL_START_RATING,
      ratingAfter: 1016,
    });
    expect(entry.players[1].ratingAfter).toBe(984);
  });

  it("keeps the pairing order when nobody won", () => {
    const entry = toDuelFeedEntry(
      duel(
        {},
        {},
        {
          status: "finished",
          outcome: { kind: "void", winnerId: null, settledAt: 2000 },
        },
      ),
    )!;
    expect(entry.kind).toBe("void");
    expect(entry.players.map((side) => side.userId)).toEqual(["a", "b"]);
    // A void duel moves nobody — the rating after is the rating before.
    expect(entry.players[0].ratingAfter).toBe(DUEL_START_RATING);
  });
});

describe("isDuelOpenForRuns", () => {
  it("takes runs until the grace after the deadline runs out", () => {
    const d = { status: "active" as const, endsAt: 1000 };
    expect(isDuelOpenForRuns(d, 999)).toBe(true);
    expect(isDuelOpenForRuns(d, 1000 + DUEL_SUBMIT_GRACE_MS - 1)).toBe(true);
    expect(isDuelOpenForRuns(d, 1000 + DUEL_SUBMIT_GRACE_MS)).toBe(false);
    expect(isDuelOpenForRuns({ status: "finished", endsAt: 1000 }, 0)).toBe(
      false,
    );
  });
});

describe("canPlayerRun", () => {
  it("stops taking a player's runs once they pressed Ready", () => {
    const d = duel({ attempts: 1, readyAt: 500 }, { attempts: 1 });
    expect(canPlayerRun(d, "a", 600)).toBe(false);
    expect(canPlayerRun(d, "b", 600)).toBe(true);
  });

  it("follows the deadline like any run", () => {
    const d = duel({}, {});
    expect(canPlayerRun(d, "a", 1000 + DUEL_SUBMIT_GRACE_MS)).toBe(false);
  });
});

describe("readyRefusal", () => {
  it("needs a run to lock in", () => {
    expect(readyRefusal(duel({ attempts: 0 }, {}), "a", 500)).toBe("NO_RUN");
    expect(readyRefusal(duel({ attempts: 1 }, {}), "a", 500)).toBeNull();
  });

  it("is closed past the deadline and on a settled duel", () => {
    expect(readyRefusal(duel({ attempts: 1 }, {}), "a", 1000)).toBe("CLOSED");
    expect(
      readyRefusal(duel({ attempts: 1 }, {}, { status: "finished" }), "a", 500),
    ).toBe("CLOSED");
  });
});

describe("isEveryoneReady", () => {
  it("is true only once both sides pressed Ready", () => {
    expect(isEveryoneReady(duel({ readyAt: 1 }, {}))).toBe(false);
    expect(isEveryoneReady(duel({ readyAt: 1 }, { readyAt: 2 }))).toBe(true);
  });
});

describe("DUEL_DURATION_MS", () => {
  it("gives the two of them 48 hours", () => {
    expect(DUEL_DURATION_MS).toBe(48 * 60 * 60 * 1000);
  });
});

// ── 2026-12-03: groups, the "play first" rule, Fame, friendly duels, reminders ──

describe("pickOpponentTicket with groups", () => {
  const now = 100;
  const t = (
    id: string,
    userId: string,
    createdAt: number,
    categories?: DuelTicket["categories"],
  ): DuelTicket => ({ id, userId, createdAt, expiresAt: 1000, categories });

  it("skips a ticket whose pick doesn't meet yours", () => {
    const waiting = [
      t("1", "b", 1, ["fingers"]),
      t("2", "c", 2, ["ear", "riffs"]),
    ];
    expect(pickOpponentTicket(waiting, "me", new Set(), now, ["ear"])?.id).toBe(
      "2",
    );
    expect(
      pickOpponentTicket(waiting, "me", new Set(), now, ["fretboard"]),
    ).toBeNull();
  });

  it("pairs an old ticket with no pick with anybody", () => {
    expect(
      pickOpponentTicket([t("1", "b", 1)], "me", new Set(), now, ["ear"])?.id,
    ).toBe("1");
  });
});

// ── 2026-12-03: leagues ──

describe("pickOpponentTicket with leagues", () => {
  const now = 100;
  const t = (
    id: string,
    userId: string,
    createdAt: number,
    league?: DuelTicket["league"],
  ): DuelTicket => ({ id, userId, createdAt, expiresAt: 1000, league });

  it("pairs only inside the league, however long another league's ticket has waited", () => {
    const waiting = [t("1", "b", 1, "hard"), t("2", "c", 2, "easy")];
    expect(
      pickOpponentTicket(waiting, "me", new Set(), now, undefined, "easy")?.id,
    ).toBe("2");
    expect(
      pickOpponentTicket(waiting, "me", new Set(), now, undefined, "medium"),
    ).toBeNull();
  });

  it("puts an old ticket with no league in the medium one", () => {
    expect(
      pickOpponentTicket(
        [t("1", "b", 1)],
        "me",
        new Set(),
        now,
        undefined,
        "medium",
      )?.id,
    ).toBe("1");
    expect(
      pickOpponentTicket(
        [t("1", "b", 1)],
        "me",
        new Set(),
        now,
        undefined,
        "easy",
      ),
    ).toBeNull();
  });

  it("still needs a shared group inside the league", () => {
    const ticket: DuelTicket = {
      ...t("1", "b", 1, "easy"),
      categories: ["fingers"],
    };
    expect(
      pickOpponentTicket([ticket], "me", new Set(), now, ["ear"], "easy"),
    ).toBeNull();
  });
});

describe("the play-first rule", () => {
  const now = 500;
  const running = (attempts: number, patch: Partial<DuelDoc> = {}) =>
    duel({ attempts }, { attempts: 3 }, patch);

  it("blocks a new duel while one has no run from you", () => {
    expect(hasUnplayedDuel([running(0)], "a", now)).toBe(true);
    expect(hasUnplayedDuel([running(2)], "a", now)).toBe(false);
  });

  it("lets go of a duel whose clock is out or that is settled", () => {
    expect(hasUnplayedDuel([running(0)], "a", 1000)).toBe(false);
    expect(
      hasUnplayedDuel([running(0, { status: "finished" })], "a", now),
    ).toBe(false);
  });

  it("says why: the slots first, then the unplayed duel", () => {
    const free = { tickets: [], active: [] };
    expect(joinRefusal(free, [], "a", now)).toBeNull();
    expect(joinRefusal(free, [running(0)], "a", now)).toBe("UNPLAYED");
    const full = {
      tickets: [],
      active: [],
      invites: [
        { id: "i1", createdAt: 0, expiresAt: now + 1 },
        { id: "i2", createdAt: 0, expiresAt: now + 1 },
        { id: "i3", createdAt: 0, expiresAt: now + 1 },
      ],
    };
    expect(joinRefusal(full, [], "a", now)).toBe("LIMIT");
  });

  it("counts live challenges as open slots, lapsed ones not", () => {
    const profile = {
      tickets: [],
      active: [],
      invites: [
        { id: "i1", createdAt: 0, expiresAt: now + 1 },
        { id: "i2", createdAt: 0, expiresAt: now - 1 },
      ],
    };
    expect(openDuelCount(profile, now)).toBe(1);
  });
});

describe("duelFamePayout", () => {
  const now = Date.UTC(2026, 11, 3, 12);
  const today = duelFameDay(now);

  it("pays by result, with a run sent", () => {
    expect(duelFamePayout("won", 1, null, now).fame).toBe(DUEL_FAME.won);
    expect(duelFamePayout("draw", 2, null, now).fame).toBe(DUEL_FAME.draw);
    expect(duelFamePayout("lost", 1, null, now)).toEqual({
      fame: DUEL_FAME.lost,
      fameDay: today,
      fameDuels: 1,
    });
  });

  it("pays a no-show nothing, and a void duel nothing", () => {
    expect(duelFamePayout("lost", 0, null, now).fame).toBe(0);
    expect(duelFamePayout("void", 0, null, now).fame).toBe(0);
  });

  it("stops at the daily cap and starts over the next day", () => {
    const capped = { fameDay: today, fameDuels: DUEL_FAME_DAILY_DUELS };
    expect(duelFamePayout("won", 1, capped, now).fame).toBe(0);
    expect(duelFamePayout("won", 1, capped, now).fameDuels).toBe(
      DUEL_FAME_DAILY_DUELS,
    );
    const yesterday = {
      fameDay: "2026-12-02",
      fameDuels: DUEL_FAME_DAILY_DUELS,
    };
    expect(duelFamePayout("won", 1, yesterday, now)).toEqual({
      fame: DUEL_FAME.won,
      fameDay: today,
      fameDuels: 1,
    });
  });
});

describe("friendly duels", () => {
  const friendly = duel(
    { attempts: 2, bestScore: 900, ratingBefore: 1000 },
    { attempts: 1, bestScore: 400, ratingBefore: 1000 },
    { friendly: true },
  );
  const standings = {
    a: { rating: 1100, played: 20 },
    b: { rating: 900, played: 20 },
  };

  it("names a winner but moves no rating", () => {
    const settled = settleDuel(friendly, standings);
    expect(settled.outcome.winnerId).toBe("a");
    expect(settled.players.a.ratingAfter).toBe(1100);
    expect(settled.players.b.ratingAfter).toBe(900);
  });

  it("stays out of the ranked record but keeps the Fame count", () => {
    const profile = {
      played: 20,
      wins: 10,
      losses: 10,
      draws: 0,
      active: [{ duelId: "d1", opponentId: "b", endsAt: 1000 }],
      recentDuelIds: [],
    };
    const update = settledProfileUpdate(
      profile,
      "d1",
      { result: "won", ratingBefore: 1100, ratingAfter: 1100 },
      5,
      {
        friendly: true,
        fame: { fame: 100, fameDay: "2026-12-03", fameDuels: 1 },
      },
    );
    expect(update.played).toBeUndefined();
    expect(update.wins).toBeUndefined();
    expect(update.rating).toBeUndefined();
    expect(update.active).toEqual([]);
    expect(update.recentDuelIds).toEqual(["d1"]);
    expect(update.fameDuels).toBe(1);
  });

  it("shows the opponent by name while it runs, never the score", () => {
    const view = toDuelView({ ...friendly, status: "active" }, "a");
    expect(view?.isFriendly).toBe(true);
    expect(view?.opponent.revealed).toBe(false);
    expect(view?.opponent).toMatchObject({
      known: { userId: "b", displayName: "B" },
    });
    expect(view?.opponent).not.toHaveProperty("bestScore");
  });

  it("keeps a ranked duel anonymous", () => {
    const view = toDuelView(duel({}, {}), "a");
    expect(view?.opponent).not.toHaveProperty("known");
    expect(view?.isFriendly).toBeUndefined();
  });
});

describe("toDuelView Fame", () => {
  it("shows what the duel paid once it is settled", () => {
    const settled = duel(
      { attempts: 1, bestScore: 10, fameAwarded: 100 },
      { attempts: 1, bestScore: 5, fameAwarded: 40 },
      {
        status: "finished",
        outcome: { kind: "win", winnerId: "a", settledAt: 900 },
      },
    );
    expect(toDuelView(settled, "a")?.me.fameAwarded).toBe(100);
    expect(toDuelView(settled, "b")?.me.fameAwarded).toBe(40);
  });
});

describe("challenges", () => {
  const invite = {
    id: "i1",
    fromUserId: "a",
    fromName: "A",
    fromAvatar: "",
    toUserId: null as string | null,
    toName: null as string | null,
    categories: ["ear" as const],
    createdAt: 0,
    expiresAt: 1000,
  };

  it("lets anybody but the sender accept a link challenge", () => {
    expect(inviteAcceptRefusal(invite, "b", 10)).toBeNull();
    expect(inviteAcceptRefusal(invite, "a", 10)).toBe("FORBIDDEN");
  });

  it("lets only the named player accept a challenge by name", () => {
    const named = { ...invite, toUserId: "b", toName: "B" };
    expect(inviteAcceptRefusal(named, "b", 10)).toBeNull();
    expect(inviteAcceptRefusal(named, "c", 10)).toBe("FORBIDDEN");
  });

  it("is closed once it lapses", () => {
    expect(inviteAcceptRefusal(invite, "b", 1000)).toBe("CLOSED");
  });

  it("shows who sent it and to whom", () => {
    expect(toDuelInviteView({ ...invite, toUserId: "b", toName: "B" })).toEqual(
      {
        id: "i1",
        from: { userId: "a", displayName: "A", avatar: "" },
        to: { userId: "b", displayName: "B" },
        categories: ["ear"],
        league: "medium",
        createdAt: 0,
        expiresAt: 1000,
      },
    );
    expect(toDuelInviteView(invite).to).toBeNull();
  });

  it("carries the league, an old challenge with none as medium", () => {
    expect(toDuelInviteView({ ...invite, league: "easy" }).league).toBe("easy");
    expect(toDuelInviteView(invite).league).toBe("medium");
  });
});

describe("reminders", () => {
  const HOUR = 60 * 60 * 1000;
  const d = { endsAt: 48 * HOUR };

  it("follows the day-left reminder with the hours-left one, then stops", () => {
    const first = d.endsAt - DUEL_FIRST_REMIND_BEFORE_MS;
    expect(nextRemindAt(d, first)).toBe(d.endsAt - DUEL_REMIND_BEFORE_MS);
    expect(nextRemindAt(d, d.endsAt - DUEL_REMIND_BEFORE_MS)).toBeNull();
  });

  it("says how many hours are left, never zero", () => {
    expect(reminderHoursLeft(d, d.endsAt - 24 * HOUR)).toBe(24);
    expect(reminderHoursLeft(d, d.endsAt - 60_000)).toBe(1);
  });
});
