// @vitest-environment jsdom
import type { AppAudioStatus } from "types/nativeAudio";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Minimal stand-ins for the Web Audio pieces the bridge touches: nodes that
// record their connections, a context with a sink and a destination.
class FakeNode {
  connections = new Set<FakeNode>();
  connect(n: FakeNode) {
    this.connections.add(n);
    return n;
  }
  disconnect(n?: FakeNode) {
    if (n) this.connections.delete(n);
    else this.connections.clear();
  }
}
class FakeWorkletNode extends FakeNode {
  static created: FakeWorkletNode[] = [];
  port = { postMessage: vi.fn() };
  constructor() {
    super();
    FakeWorkletNode.created.push(this);
  }
}
class FakeBase {
  _dest = new FakeNode();
  get destination() {
    return this._dest;
  }
}
class FakeAudioContext extends FakeBase {
  state: "running" | "closed" = "running";
  sink: unknown;
  sinkCalls: unknown[] = [];
  audioWorklet = { addModule: vi.fn(() => Promise.resolve()) };
  constructor(options?: { sinkId?: unknown }) {
    super();
    this.sink = options?.sinkId ?? "";
  }
  get outputLatency() {
    return 0.02;
  }
  setSinkId(sink: unknown) {
    this.sinkCalls.push(sink);
    this.sink = sink;
    return Promise.resolve();
  }
  close() {
    this.state = "closed";
    return Promise.resolve();
  }
  createGain() {
    return new FakeNode();
  }
  mediaSources: HTMLMediaElement[] = [];
  createMediaElementSource(el: HTMLMediaElement) {
    this.mediaSources.push(el);
    FakeAudioContext.routed.push({ ctx: this, el });
    return new FakeNode();
  }
  resume() {
    return Promise.resolve();
  }
  static routed: { ctx: FakeAudioContext; el: HTMLMediaElement }[] = [];
}

let statusListener: ((s: AppAudioStatus) => void) | null = null;
const status = (active: boolean, latencyMs = 50): AppAudioStatus => ({ mode: "auto", active, latencyMs, sources: 0 });

async function load() {
  vi.resetModules();
  const mod = await import("./appAudioBridge");
  mod.installAppAudioBridge();
  await Promise.resolve();
  return mod;
}
const flush = () => new Promise((r) => setTimeout(r, 0));
type Ctx = FakeAudioContext & { destination: FakeNode };
const make = (opts?: { sinkId?: unknown }) => new (window.AudioContext as unknown as new (o?: unknown) => Ctx)(opts);

beforeEach(() => {
  FakeWorkletNode.created = [];
  FakeAudioContext.routed = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  statusListener = null;
  vi.stubGlobal("BaseAudioContext", FakeBase);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
  URL.createObjectURL = vi.fn(() => "blob:tap");
  vi.spyOn(window, "postMessage").mockImplementation(() => {});
  window.nativeAudio = {
    setAppAudioMode: vi.fn(() => Promise.resolve(status(false))),
    onAppAudioStatus: vi.fn((cb) => {
      statusListener = cb;
      return () => {};
    }),
  } as unknown as typeof window.nativeAudio;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.nativeAudio;
  localStorage.clear();
});

describe("appAudioBridge", () => {
  it("does nothing in a browser (no shell bridge)", async () => {
    delete window.nativeAudio;
    await load();
    expect(window.AudioContext).toBe(FakeAudioContext);
  });

  it("asks the shell for the saved mode, auto by default", async () => {
    await load();
    expect(window.nativeAudio?.setAppAudioMode).toHaveBeenCalledWith("auto");
  });

  it("is transparent while the bridge is off: the bus feeds the real destination", async () => {
    await load();
    const ctx = make();
    const real = (ctx as unknown as { _dest: FakeNode })._dest;
    expect(ctx.destination).not.toBe(real);
    expect(ctx.destination.connections.has(real)).toBe(true);
    expect(ctx.sinkCalls).toEqual([]);
    expect(ctx.outputLatency).toBe(0.02);
  });

  it("moves a running context onto the bridge and back", async () => {
    await load();
    const ctx = make();
    const real = (ctx as unknown as { _dest: FakeNode })._dest;
    const bus = ctx.destination;

    statusListener!(status(true, 52));
    await flush();
    expect(ctx.sink).toEqual({ type: "none" });
    expect(bus.connections.has(real)).toBe(false);
    const tap = FakeWorkletNode.created[0];
    expect(bus.connections.has(tap)).toBe(true);
    expect(window.postMessage).toHaveBeenCalledWith({ type: "rq:app-audio-port" }, window.location.origin, expect.any(Array));
    expect(ctx.outputLatency).toBeCloseTo(0.052);

    statusListener!(status(false));
    expect(bus.connections.has(real)).toBe(true);
    expect(bus.connections.has(tap)).toBe(false);
    expect(tap.port.postMessage).toHaveBeenLastCalledWith({ type: "bye" });
    expect(ctx.sink).toBe("");
    expect(ctx.outputLatency).toBe(0.02);
  });

  it("remembers that the bridge has carried the sound here, until it is switched off", async () => {
    const mod = await load();
    expect(mod.hasAppAudioBridgeBeenActive()).toBe(false);
    statusListener!(status(true));
    statusListener!(status(false));
    expect(mod.hasAppAudioBridgeBeenActive()).toBe(true);
    localStorage.setItem(mod.APP_AUDIO_MODE_STORAGE_KEY, "off");
    expect(mod.hasAppAudioBridgeBeenActive()).toBe(false);
  });

  it("remembers the output the app picks while bridged and restores it after", async () => {
    await load();
    const ctx = make();
    statusListener!(status(true));
    await flush();
    await (ctx as unknown as { setSinkId(s: string): Promise<void> }).setSinkId("headset-id");
    expect(ctx.sink).toEqual({ type: "none" });
    statusListener!(status(false));
    expect(ctx.sink).toBe("headset-id");
  });

  it("starts a context made while bridged on the none sink, never on the device", async () => {
    await load();
    statusListener!(status(true));
    const ctx = make({ sinkId: "headset-id" });
    await flush();
    expect(ctx.sinkCalls).toEqual([]);
    expect(ctx.sink).toEqual({ type: "none" });
    expect(FakeWorkletNode.created).toHaveLength(1);
    statusListener!(status(false));
    expect(ctx.sink).toBe("headset-id");
  });

  it("doesn't finish a bridge that was undone while the worklet loaded", async () => {
    await load();
    const ctx = make();
    let release!: () => void;
    ctx.audioWorklet.addModule = vi.fn(() => new Promise<void>((r) => (release = r)));
    statusListener!(status(true));
    statusListener!(status(false));
    release();
    await flush();
    expect(FakeWorkletNode.created).toHaveLength(0);
    expect(ctx.destination.connections.has((ctx as unknown as { _dest: FakeNode })._dest)).toBe(true);
  });

  it("falls back to the device when the worklet can't load", async () => {
    await load();
    const ctx = make();
    ctx.audioWorklet.addModule = vi.fn(() => Promise.reject(new Error("no")));
    statusListener!(status(true));
    await flush();
    expect(ctx.sink).toBe("");
    expect(ctx.destination.connections.has((ctx as unknown as { _dest: FakeNode })._dest)).toBe(true);
  });

  it("says goodbye to the shell when a bridged context closes", async () => {
    await load();
    const ctx = make();
    statusListener!(status(true));
    await flush();
    const tap = FakeWorkletNode.created[0];
    await ctx.close();
    expect(tap.port.postMessage).toHaveBeenLastCalledWith({ type: "bye" });
  });

  describe("media elements", () => {
    const audio = (src: string, playing = false) => {
      const el = document.createElement("audio");
      el.src = src;
      Object.defineProperty(el, "paused", { configurable: true, get: () => !playing });
      return el;
    };

    it("leaves elements alone while the bridge is off", async () => {
      await load();
      await audio("blob:http://localhost/stem").play();
      expect(FakeAudioContext.routed).toHaveLength(0);
    });

    it("moves a blob: element into a bridged context when it plays", async () => {
      await load();
      statusListener!(status(true));
      const el = audio("blob:http://localhost/stem");
      await el.play();
      await el.play();
      expect(FakeAudioContext.routed).toHaveLength(1);
      expect(FakeAudioContext.routed[0].el).toBe(el);
      expect(FakeAudioContext.routed[0].ctx.sink).toEqual({ type: "none" });
    });

    it("never moves a cross-origin element without CORS (it would go silent)", async () => {
      await load();
      statusListener!(status(true));
      await audio("rq-media://course/a/b").play();
      expect(FakeAudioContext.routed).toHaveLength(0);
      const withCors = audio("rq-media://course/a/c");
      withCors.crossOrigin = "anonymous";
      await withCors.play();
      expect(FakeAudioContext.routed).toHaveLength(1);
    });

    it("moves what is already playing when the bridge comes on", async () => {
      await load();
      const playing = audio("blob:http://localhost/a", true);
      const paused = audio("blob:http://localhost/b", false);
      await playing.play();
      await paused.play();
      statusListener!(status(true));
      expect(FakeAudioContext.routed.map((r) => r.el)).toEqual([playing]);
    });

    it("puts the shared context back on the app's output when the bridge lets go", async () => {
      localStorage.setItem("native_output_device_id", "headset-id");
      await load();
      statusListener!(status(true));
      await audio("blob:http://localhost/a").play();
      const ctx = FakeAudioContext.routed[0].ctx;
      statusListener!(status(false));
      expect(ctx.sink).toBe("headset-id");
    });
  });
});
