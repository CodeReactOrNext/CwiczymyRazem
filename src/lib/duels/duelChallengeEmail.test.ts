import { isOnEmailCooldown } from "lib/email/cooldown";
import { describe, expect, it, vi } from "vitest";

vi.mock("utils/firebase/api/firebase.config", () => ({ firestore: {}, auth: {} }));
vi.mock("lib/email/send", () => ({ sendDuelChallengeEmail: vi.fn() }));

const {
  DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
  duelChallengeEmailUrl,
  duelChallengeHoursLeft,
} = await import("./duelChallengeEmail");

const HOUR = 60 * 60 * 1000;

describe("duel challenge email", () => {
  it("allows one email per rolling day", () => {
    const sentAt = new Date("2026-12-05T20:00:00.000Z");
    const cooldown = { duel_challenge: sentAt.toISOString() };
    const at = (hours: number) => new Date(sentAt.getTime() + hours * HOUR);

    expect(
      isOnEmailCooldown(
        cooldown,
        "duel_challenge",
        at(5),
        DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
      ),
    ).toBe(true);
    // Past midnight UTC is not enough: the window is 24 hours, not a date.
    expect(
      isOnEmailCooldown(
        cooldown,
        "duel_challenge",
        at(23.9),
        DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
      ),
    ).toBe(true);
    expect(
      isOnEmailCooldown(
        cooldown,
        "duel_challenge",
        at(24),
        DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
      ),
    ).toBe(false);
    expect(
      isOnEmailCooldown(
        {},
        "duel_challenge",
        at(0),
        DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
      ),
    ).toBe(false);
  });

  it("quotes the hours left, never below one", () => {
    expect(duelChallengeHoursLeft(24 * HOUR, 0)).toBe(24);
    expect(duelChallengeHoursLeft(10 * 60 * 1000, 0)).toBe(1);
  });

  it("links to the challenge screen", () => {
    expect(duelChallengeEmailUrl("ab/c", "https://riff.quest")).toBe(
      "https://riff.quest/duels?invite=ab%2Fc",
    );
  });
});
