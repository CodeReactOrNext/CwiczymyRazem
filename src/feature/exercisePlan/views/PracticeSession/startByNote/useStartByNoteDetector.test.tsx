// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { useSessionTunerStore } from "feature/tuner/store/sessionTunerStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StartGate } from "../components/StartGate";
import { useStartByNoteLive, useStartByNoteSettings } from "./startByNoteStore";
import { START_NOTE_ARM_MS, START_NOTE_HOLD_MS } from "./startNoteHold";
import { useStartByNoteDetector } from "./useStartByNoteDetector";

vi.mock("hooks/useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const A2 = 110;

interface HarnessProps {
  input: { frequency: { current: number }; volume: { current: number } };
  active?: boolean;
  onStart: () => void;
}

const Harness = ({ input, active = true, onStart }: HarnessProps) => {
  useStartByNoteDetector({
    frequencyRef: input.frequency,
    volumeRef: input.volume,
    targetHz: A2,
    active,
  });
  return <StartGate onStart={onStart} countsIn />;
};

const silence = () => ({ frequency: { current: 0 }, volume: { current: 0 } });
const pluck = (input: HarnessProps["input"], frequency: number) => {
  input.frequency.current = frequency;
  input.volume.current = 0.1;
};
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
  useStartByNoteSettings.setState({ enabled: true });
  useStartByNoteLive.setState({ keys: [], listening: false, phase: "idle", progress: 0 });
  useSessionTunerStore.setState({ isDialogOpen: false });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("start by playing the open A string", () => {
  it("presses Start once the string has rung, and says so on the way", () => {
    const onStart = vi.fn();
    const input = silence();
    render(<Harness input={input} onStart={onStart} />);
    expect(screen.getByText("start_note.title")).toBeTruthy();

    advance(START_NOTE_ARM_MS + 100);
    pluck(input, A2);
    advance(START_NOTE_HOLD_MS / 2);
    expect(screen.getByText("start_note.hearing")).toBeTruthy();
    expect(screen.getByText("start_gate.start").closest("button")!.style.backgroundImage).toContain("linear-gradient");
    expect(onStart).not.toHaveBeenCalled();

    advance(START_NOTE_HOLD_MS / 2 + 100);
    expect(onStart).toHaveBeenCalledTimes(1);
    // Pressed bare, like the key: onStart can take a delay.
    expect(onStart).toHaveBeenCalledWith();
  });

  it("takes the string an octave up for the string", () => {
    const onStart = vi.fn();
    const input = silence();
    render(<Harness input={input} onStart={onStart} />);
    advance(START_NOTE_ARM_MS + 100);
    pluck(input, A2 * 2);
    advance(START_NOTE_HOLD_MS + 200);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("waits out a string still ringing when the key comes up", () => {
    const onStart = vi.fn();
    const input = silence();
    pluck(input, A2);
    render(<Harness input={input} onStart={onStart} />);
    advance(3000);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("ignores the other strings", () => {
    const onStart = vi.fn();
    const input = silence();
    render(<Harness input={input} onStart={onStart} />);
    advance(START_NOTE_ARM_MS + 100);
    pluck(input, 146.83); // D
    advance(3000);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("stays out of the tuner's way", () => {
    useSessionTunerStore.setState({ isDialogOpen: true });
    const onStart = vi.fn();
    const input = silence();
    render(<Harness input={input} onStart={onStart} />);
    expect(screen.queryByText("start_note.title")).toBeNull();
    advance(START_NOTE_ARM_MS + 100);
    pluck(input, A2);
    advance(3000);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("does nothing once turned off, or with nothing listening", () => {
    const onStart = vi.fn();
    const input = silence();
    useStartByNoteSettings.setState({ enabled: false });
    const { rerender } = render(<Harness input={input} onStart={onStart} />);
    expect(screen.queryByText("start_note.title")).toBeNull();

    act(() => useStartByNoteSettings.setState({ enabled: true }));
    rerender(<Harness input={input} active={false} onStart={onStart} />);
    expect(screen.queryByText("start_note.title")).toBeNull();

    advance(START_NOTE_ARM_MS + 100);
    pluck(input, A2);
    advance(3000);
    expect(onStart).not.toHaveBeenCalled();
  });
});
