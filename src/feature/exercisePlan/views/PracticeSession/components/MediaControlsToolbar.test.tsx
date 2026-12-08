// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MediaControlsToolbar } from "./MediaControlsToolbar";

vi.mock("hooks/useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../contexts/GuitarTuningContext", () => ({
  useGuitarTuningContext: () => ({
    tuning: { id: "standard", name: "Standard" },
    isLocked: false,
    openModal: vi.fn(),
    instrument: "guitar",
  }),
}));
vi.mock("./VolumeButton", () => ({
  VolumeButton: () => <button type='button'>volume</button>,
}));
vi.mock("./SessionTooltip", () => ({
  SessionTooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("feature/takes/components/TakeRecorderButton", () => ({
  TakeRecorderButton: () => null,
}));
vi.mock("feature/toneStudio/components/AmpSimButton", () => ({
  AmpSimButton: () => null,
}));
vi.mock("feature/tuner/components/TunerDialog", () => ({ TunerDialog: () => null }));

afterEach(cleanup);

const renderToolbar = (
  props: Partial<ComponentProps<typeof MediaControlsToolbar>> = {},
) =>
  render(
    <MediaControlsToolbar
      hasMetronome
      hasAudioTrack
      hasMicControls
      speedMultiplier={1}
      onSpeedMultiplierChange={vi.fn()}
      isAudioMuted
      isRiddleMode={false}
      onAudioToggle={vi.fn()}
      isMicEnabled={false}
      onMicToggle={vi.fn()}
      onRecalibrate={vi.fn()}
      masterVolume={1}
      onMasterVolumeChange={vi.fn()}
      metronome={{ volume: 0.5, setVolume: vi.fn() } as never}
      isMetronomeMuted
      setIsMetronomeMuted={vi.fn()}
      audioTracks={[{ id: "main", measures: [], volume: 1, isMuted: true }]}
      setTrackConfigs={vi.fn()}
      {...props}
    />,
  );

describe("MediaControlsToolbar", () => {
  it("offers Play tab and the volume menu in an ordinary session", () => {
    renderToolbar();

    expect(screen.getByRole("button", { name: "media.playback" })).toBeDefined();
    expect(screen.getByText("volume")).toBeDefined();
  });

  it("has no way to turn the tab or the click back on under a challenge's video", () => {
    renderToolbar({ soundLocked: true });

    expect(screen.queryByRole("button", { name: "media.playback" })).toBeNull();
    expect(screen.queryByText("volume")).toBeNull();
    // The rest of the bar stays.
    expect(screen.getByText("toolbar.standard_tuning")).toBeDefined();
  });
});
