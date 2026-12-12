// @vitest-environment jsdom

import { act, cleanup, render as rtlRender, screen } from "@testing-library/react";
import { TooltipProvider } from "assets/components/ui/tooltip";
import type { NoteJudgement } from "feature/exercisePlan/views/PracticeSession/hooks/useNoteMatching";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { bossCuePlayer } from "../audio/bossCuePlayer";
import { FRETWEAVER } from "../data/fretweaver";
import { useBossFightStore } from "../store/bossFightStore";
import type { BossFightState } from "../utils/bossEngine";
import { PHASE_HEAL, SLAM_DAMAGE } from "../utils/bossEngine";
import { fightWith } from "../utils/fightFixtures";
import { BossArena } from "./BossArena";

/** Rendered as on the site: the app's tooltips need their provider (it sits in _app there). */
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: TooltipProvider });

vi.mock("store/hooks", () => ({
  useAppSelector: () => undefined,
  useAppDispatch: () => vi.fn(),
}));

const note = (hit: boolean): NoteJudgement => ({
  noteKey: "0-0-0",
  hit,
  grade: hit ? 3 : null,
  perfect: false,
  combo: 0,
});

const judge = (...notes: NoteJudgement[]) =>
  act(() => notes.forEach((n) => useBossFightStore.getState().judge(n)));

const renderArena = (fight: BossFightState) => {
  useBossFightStore.setState({ fight, draftOpen: false });
  return render(<BossArena boss={FRETWEAVER} />);
};

/** An HP readout — the number and its "/ max" sit in nested spans. */
const hp = (value: number, max: number) =>
  screen.getByText(
    (_content, element) =>
      element?.tagName === "SPAN" &&
      element.textContent === `${value} / ${max}` &&
      !element.parentElement?.textContent?.startsWith(`${value} / ${max}`),
  );

describe("BossArena", () => {
  afterEach(cleanup);

  it("faces the player's HP and sword off against the boss's, with the phase between", () => {
    renderArena(fightWith({ bossHp: 300 }));
    const { bpm } = useBossFightStore.getState().fight.plan.variation;
    expect(screen.getByText("The Fretweaver")).toBeTruthy();
    expect(screen.getByText("Phase 1")).toBeTruthy();
    expect(screen.getByText(new RegExp(`^${bpm} BPM · `))).toBeTruthy();
    expect(hp(300, 300)).toBeTruthy();
    expect(hp(100, 100)).toBeTruthy();
    expect(screen.getByRole("meter", { name: "Sword" }).getAttribute("aria-valuenow")).toBe("0");
  });

  it("shows every threat of the phase as an icon — bites, never called, aren't one", () => {
    renderArena(fightWith({}, { slams: true, weakSpots: true, affixes: ["venom", "regen"] }));
    for (const name of ["Slams", "Weak spots", "Venom", "Regeneration"]) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    expect(screen.queryByLabelText("Bites")).toBeNull();
  });

  it("names each side once, with nothing under the name", () => {
    renderArena(fightWith());
    expect(screen.getByText("The Fretweaver")).toBeTruthy();
    // The difficulty, the record and the boss's title are the poster's and the result's.
    expect(screen.queryByText(/Record: phase/)).toBeNull();
    expect(screen.queryByText("Queen of the chromatic web")).toBeNull();
  });

  it("puts a combo's payout over the boss as bare damage — its multiplier is the board's to show", () => {
    renderArena(fightWith());
    act(() => {
      const { fight } = useBossFightStore.getState();
      useBossFightStore.setState({
        fight: {
          ...fight,
          bankTick: fight.bankTick + 1,
          lastCombo: { tricks: ["onTheOne", "smooth"], points: 6, multiplier: 2, value: 12 },
        },
      });
    });
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.queryByText("+12")).toBeNull();
    expect(screen.queryByText("Combo ×2")).toBeNull();
  });

  it("charges the sword with hits and strikes when it is full", () => {
    renderArena(fightWith({ bossHp: 300 }));
    judge(note(true));
    expect(screen.getByRole("meter", { name: "Sword" }).getAttribute("aria-valuenow")).toBe("3");
    judge(note(true), note(true));
    // 9 points at a streak of 3: ×1.1.
    expect(hp(290, 300)).toBeTruthy();
    expect(screen.getByText("10")).toBeTruthy();
  });

  it("calls the sword ready when it is nearly full", () => {
    renderArena(fightWith({ bossHp: 300, chargeMax: 10 }));
    judge(note(true), note(true));
    expect(screen.queryByText("Ready to strike")).toBeNull();
    judge(note(true));
    expect(screen.getByText("Ready to strike")).toBeTruthy();
  });

  it("takes HP off the player on a miss, and warns when it runs low", () => {
    renderArena({ ...fightWith(), playerHp: 30 });
    judge(note(false));
    expect(hp(20, 100)).toBeTruthy();
    // On a desktop the boss's shot shows the −10 on the note it hit (BossShots): not twice.
    expect(screen.queryByText("−10")).toBeNull();
    expect(hp(20, 100).className).toContain("text-orange-300");
  });

  it("shows a bite's damage over the player's HP on a phone, where the boss doesn't shoot", () => {
    useBossFightStore.setState({ fight: { ...fightWith(), playerHp: 30 }, draftOpen: false });
    render(<BossArena boss={FRETWEAVER} compact />);
    judge(note(false));
    expect(screen.getByText("−10")).toBeTruthy();
  });

  it("warns of a slam, and shows it land on a player off their streak", () => {
    renderArena(fightWith({ bossHp: 900, slamEvery: 8, slamWindup: 3 }, { slams: true }));
    judge(note(true), note(true), note(true), note(true));
    expect(screen.queryByText(/Slam incoming/)).toBeNull();
    judge(note(true));
    expect(screen.getByText(/Slam incoming/)).toBeTruthy();
    judge(note(true), note(false), note(true));
    expect(hp(100 - 10 - SLAM_DAMAGE, 100)).toBeTruthy();
  });

  it("shows a block when the player holds a streak through the slam", () => {
    renderArena(fightWith({ bossHp: 900, slamEvery: 8 }, { slams: true }));
    judge(...Array.from({ length: 8 }, () => note(true)));
    expect(screen.getByText("Blocked")).toBeTruthy();
  });

  it("calls out an open weak spot", () => {
    renderArena(fightWith({ bossHp: 900, weakSpotEvery: 2 }, { weakSpots: true }));
    judge(note(true), note(true));
    expect(screen.getByText("Weak spot — your sword charges ×2")).toBeTruthy();
  });

  it("marks the sword while venom slows it", () => {
    renderArena(fightWith({}, { affixes: ["venom"] }));
    judge(note(false));
    expect(screen.getByText("Poisoned")).toBeTruthy();
  });

  it("shows the heal and the next phase when the boss breaks", () => {
    renderArena({ ...fightWith({ bossHp: 9 }), playerHp: 50 });
    judge(note(true), note(true), note(true));
    expect(screen.getByText("Phase 2")).toBeTruthy();
    expect(screen.getByText(`+${PHASE_HEAL}`)).toBeTruthy();
    expect(hp(50 + PHASE_HEAL, 100)).toBeTruthy();
  });

  it("holds a strike's number for the band's beat, but not one that broke the phase", () => {
    const beat = vi.spyOn(bossCuePlayer, "strikeDelayMs").mockReturnValue(300);
    renderArena(fightWith({ bossHp: 300 }));
    judge(note(true), note(true), note(true));
    expect(screen.queryByText("10")).toBeNull();
    cleanup();

    renderArena({ ...fightWith({ bossHp: 9 }), playerHp: 50 });
    judge(note(true), note(true), note(true));
    // The next phase is already up: the number lands with it, not over its full HP.
    expect(screen.getByText("Phase 2")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
    beat.mockRestore();
  });

  it("shows a shield catching a bite, and the run's build", () => {
    renderArena({ ...fightWith({ bossHp: 300 }), boons: { shield: 1, armor: 2 }, shieldCharges: 3 });
    expect(screen.getByLabelText("Armor ×2")).toBeTruthy();
    expect(screen.getByLabelText("Shield (3)")).toBeTruthy();
    judge(note(false));
    expect(screen.getByText("Shield")).toBeTruthy();
    expect(hp(100, 100)).toBeTruthy();
    expect(screen.getByLabelText("Shield (2)")).toBeTruthy();
  });
});
