import { describe, expect, it } from "vitest";

import { DEFAULT_FRAME_SIZE, pickRequestedFrameSize, shapesEqual } from "./streamShape";

describe("pickRequestedFrameSize", () => {
  it("uses capture's request when capture runs alone", () => {
    expect(pickRequestedFrameSize({ frameSize: 256 }, null)).toBe(256);
    expect(pickRequestedFrameSize({ frameSize: 512 }, undefined)).toBe(512);
  });

  it("uses the amp's request when the amp runs alone", () => {
    expect(pickRequestedFrameSize(null, { frameSize: 128 })).toBe(128);
    expect(pickRequestedFrameSize(undefined, { frameSize: 64 })).toBe(64);
  });

  it("lets the amp win when both are attached, so attaching capture never reshapes a live amp stream", () => {
    // The field case: amp running at 128 (or 64), Pitch Detect toggled on with
    // its fixed 256 request. The stream must keep the amp's size.
    expect(pickRequestedFrameSize({ frameSize: 256 }, { frameSize: 128 })).toBe(128);
    expect(pickRequestedFrameSize({ frameSize: 256 }, { frameSize: 64 })).toBe(64);
    // And the other way round — capture asking for less doesn't shrink the amp's buffer either.
    expect(pickRequestedFrameSize({ frameSize: 64 }, { frameSize: 256 })).toBe(256);
  });

  it("falls back to the default when nobody says", () => {
    expect(pickRequestedFrameSize(null, null)).toBe(DEFAULT_FRAME_SIZE);
    expect(pickRequestedFrameSize({}, {})).toBe(DEFAULT_FRAME_SIZE);
    expect(pickRequestedFrameSize({ frameSize: 0 }, { frameSize: 0 })).toBe(DEFAULT_FRAME_SIZE);
  });

  it("ignores an amp entry with no usable size instead of shadowing capture's", () => {
    expect(pickRequestedFrameSize({ frameSize: 256 }, {})).toBe(256);
  });
});

describe("shapesEqual", () => {
  const desired = {
    deviceId: 3,
    channel: 6,
    sampleRate: 48000,
    requestedFrameSize: 256,
    duplex: false,
    appAudio: false,
    outDeviceId: null,
    outFirstChannel: 0,
    outChannels: 0,
  };
  const open = { ...desired, requestedSampleRate: 48000, sampleRate: 48000, frameSize: 256 };

  it("matches the stream that was opened for the same request", () => {
    expect(shapesEqual(open, desired)).toBe(true);
  });

  it("still matches when the device kept its own rate instead of the one asked for", () => {
    // Helix at 44.1 kHz in Windows: asked for 48 kHz, RTAUDIO_KEEP_DEVICE_RATE
    // left it at 44.1. The next attach asks for 48 kHz again and must not reopen.
    expect(shapesEqual({ ...open, sampleRate: 44100 }, desired)).toBe(true);
  });

  it("reopens when the rate asked for changes", () => {
    expect(shapesEqual(open, { ...desired, sampleRate: 44100 })).toBe(false);
  });

  it("reopens on any other change of shape", () => {
    expect(shapesEqual(open, { ...desired, channel: 0 })).toBe(false);
    expect(shapesEqual(open, { ...desired, deviceId: 1 })).toBe(false);
    expect(shapesEqual(open, { ...desired, requestedFrameSize: 128 })).toBe(false);
    expect(shapesEqual(open, { ...desired, duplex: true })).toBe(false);
    expect(shapesEqual(open, { ...desired, outChannels: 2 })).toBe(false);
  });

  it("never matches a missing side", () => {
    expect(shapesEqual(null, desired)).toBe(false);
    expect(shapesEqual(open, null)).toBe(false);
  });
});
