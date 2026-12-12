// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTakeStore } from "../store/takeStore";

const { startAudioTake, startVideoTake, openCamera } = vi.hoisted(() => ({
  startAudioTake: vi.fn(),
  startVideoTake: vi.fn(),
  openCamera: vi.fn(),
}));

vi.mock("./audioTake", () => ({ startAudioTake }));
vi.mock("./videoTake", () => ({
  startVideoTake,
  NoBoardError: class NoBoardError extends Error {},
}));
vi.mock("./cameraStream", () => ({
  openCamera,
  cameraModeOf: () => ({ width: 1920, height: 1080, fps: 60 }),
  sameCameraMode: () => true,
}));

import { startTake, stopTake } from "./takeController";

const runningTake = { guitar: null, stop: vi.fn(async () => null) };

/** Lets the promises a step started settle. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("startTake", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.takes = { isAvailable: true } as unknown as typeof window.takes;
    useTakeStore.setState({
      ...useTakeStore.getInitialState(),
      mode: "audio",
    });
    startAudioTake.mockResolvedValue(runningTake);
    startVideoTake.mockResolvedValue(runningTake);
  });

  afterEach(async () => {
    await stopTake(true);
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("counts down before the take begins", async () => {
    const started = startTake("Riff", 3000);
    expect(useTakeStore.getState().status).toBe("countdown");
    expect(useTakeStore.getState().countdownEndsAt).not.toBeNull();

    await vi.advanceTimersByTimeAsync(2999);
    expect(startAudioTake).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await started;
    expect(startAudioTake).toHaveBeenCalledOnce();
    expect(useTakeStore.getState().status).toBe("recording");
    expect(useTakeStore.getState().countdownEndsAt).toBeNull();
  });

  it("is called off by a stop during the countdown", async () => {
    const started = startTake("Riff", 3000);
    await stopTake();
    await started;
    await vi.advanceTimersByTimeAsync(5000);

    expect(startAudioTake).not.toHaveBeenCalled();
    const state = useTakeStore.getState();
    expect(state.status).toBe("idle");
    expect(state.failure).toBeNull();
  });

  it("opens the camera during the countdown and films with it after", async () => {
    const stream = { getTracks: () => [] };
    openCamera.mockResolvedValue(stream);
    useTakeStore.setState({
      mode: "video",
      withCamera: true,
      cameraId: "cam-1",
      cameraLabel: "Desk camera",
      cameraSync: { "Desk camera": { delayMs: 110, width: 1920, height: 1080, fps: 60, measuredAt: 1 } },
    });

    const started = startTake("Riff", 3000);
    await settle();
    expect(openCamera).toHaveBeenCalledWith("cam-1");
    expect(startVideoTake).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(3000);
    await started;
    expect(startVideoTake).toHaveBeenCalledOnce();
    const camera = startVideoTake.mock.calls[0][0].camera;
    expect(camera.stream).toBe(stream);
    expect(camera.delayMs).toBe(110);
    expect(camera.framing).toEqual({ zoom: 1, x: 0.5, y: 0.5, mirror: false });
  });

  it("stops the countdown at once when the camera cannot be opened", async () => {
    openCamera.mockRejectedValue(new Error("busy"));
    useTakeStore.setState({
      mode: "video",
      withCamera: true,
      cameraId: "cam-1",
      cameraLabel: "Desk camera",
      cameraSync: { "Desk camera": { delayMs: 110, width: 1920, height: 1080, fps: 60, measuredAt: 1 } },
    });

    await startTake("Riff", 3000);
    const state = useTakeStore.getState();
    expect(state.status).toBe("idle");
    expect(state.failure).toBe("camera_failed");
    expect(startVideoTake).not.toHaveBeenCalled();
  });

  it("records the tab alone when the camera is switched off", async () => {
    useTakeStore.setState({ mode: "video", withCamera: false, cameraId: "cam-1", cameraLabel: "Desk camera" });

    const started = startTake("Riff", 3000);
    await vi.advanceTimersByTimeAsync(3000);
    await started;
    expect(openCamera).not.toHaveBeenCalled();
    expect(startVideoTake.mock.calls[0][0].camera).toBeNull();
    expect(useTakeStore.getState().activeCamera).toBe(false);
  });
});
