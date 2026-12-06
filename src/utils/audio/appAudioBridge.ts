// App sound bridge, page side (desktop only). The shell half is
// electron/appAudioMixer.js — read its header for the why.
//
// In short: an exclusive ASIO driver (ASIO4ALL) holds the sound card, outputs
// included, so the page's Web Audio (metronome, tab playback, backing tracks,
// UI sounds) has nowhere to play. While the shell says the bridge is active,
// every page AudioContext renders with no output device of its own
// (sinkId {type: "none"}) and a tap worklet streams what it renders to the audio
// process, which mixes it into the ASIO stream it already owns.
//
// How every context gets there without touching each call site: window.AudioContext
// is replaced, once at boot, by a subclass whose `destination` is a gain "bus".
// Normally the bus feeds the real destination — the same samples as before, one
// unity-gain node later. While bridged it feeds the tap instead. That covers our
// own contexts and AlphaTab's (it constructs the global AudioContext too).
//
// setSinkId calls the app makes while bridged (output picker, AlphaTab's device
// choice, the metronome's stall fallback) are remembered, not applied, and the
// last one is restored when the bridge lets go. outputLatency reports the
// bridge's delay while bridged, so code that compensates for it keeps working.
//
// <audio>/<video> (backing tracks, course lessons, Jam Room) don't go through a
// context of ours, so the first time one plays while the bridge is active it is
// moved into a shared context with createMediaElementSource. That can't be undone
// — the element plays through that context from then on, which simply goes back
// to the normal output when the bridge lets go. Only sources that won't come out
// silent are moved: blob:, data:, same-origin, or an element asking for CORS
// (course media — electron/courseProtocol.js answers with CORS headers).
// YouTube plays inside its own frame and can't be reached at all.
import { onOutputDeviceChange, readPersistedOutputDeviceId } from "hooks/useNativeOutputDevice";
import type { AppAudioMode, AppAudioStatus } from "types/nativeAudio";

export const APP_AUDIO_MODE_STORAGE_KEY = "native_app_audio_mode";
/** Set once the bridge has carried this computer's sound — see hasAppAudioBridgeBeenActive. */
const APP_AUDIO_SEEN_STORAGE_KEY = "native_app_audio_seen";
const WORKLET_NAME = "rq-app-audio-tap";
// Frames per message — must match APP_AUDIO_BATCH_FRAMES in electron/nativeAudioEngine.js.
const BATCH_FRAMES = 512;

// Copies what reaches it into stereo batches and posts them to the audio
// process. Copied, not transferred: an ArrayBuffer in the transfer list of a
// port whose other end lives in another process arrives there as null. A batch
// of pure silence — most of them, for most contexts — goes as a frame count
// instead, which the audio process turns back into zeros.
const WORKLET_CODE = `
class AppAudioTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = null;
    this.alive = true;
    this.buf = new Float32Array(${BATCH_FRAMES} * 2);
    this.n = 0;
    this.loud = false;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d && d.port) {
        this.out = d.port;
        this.out.postMessage({ type: "hello", id: d.id, rate: sampleRate });
      } else if (d && d.type === "bye") {
        if (this.out) {
          this.out.postMessage({ type: "bye" });
          this.out.close();
        }
        this.out = null;
        this.alive = false;
      }
    };
  }
  process(inputs) {
    if (!this.alive) return false;
    if (!this.out) return true;
    const ch = inputs[0];
    const L = ch && ch[0];
    const R = (ch && ch[1]) || L;
    const len = L ? L.length : 128;
    for (let i = 0; i < len; i++) {
      const l = L ? L[i] : 0;
      const r = R ? R[i] : 0;
      this.buf[this.n * 2] = l;
      this.buf[this.n * 2 + 1] = r;
      if (l !== 0 || r !== 0) this.loud = true;
      if (++this.n === ${BATCH_FRAMES}) {
        if (this.loud) this.out.postMessage({ type: "pcm", data: this.buf });
        else this.out.postMessage({ type: "silence", frames: ${BATCH_FRAMES} });
        this.n = 0;
        this.loud = false;
      }
    }
    return true;
  }
}
registerProcessor("${WORKLET_NAME}", AppAudioTap);
`;

type SinkTarget = string | { type: "none" };
type SetSinkId = (this: AudioContext, sink: SinkTarget) => Promise<void>;

interface BridgeState {
  id: string;
  bus: GainNode;
  realDestination: AudioDestinationNode;
  /** The last sink the app asked for; applied whenever the bridge lets go. */
  wantedSink: SinkTarget | null;
  tap: AudioWorkletNode | null;
  bridged: boolean;
  /** Bumped on every bridge/unbridge, so a slow worklet load can't finish a
   *  switch that has since been undone. */
  generation: number;
  workletReady: Promise<void> | null;
}

const states = new WeakMap<AudioContext, BridgeState>();
const live = new Set<WeakRef<AudioContext>>();
const listeners = new Set<(status: AppAudioStatus) => void>();
let installed = false;
let nativeSetSinkId: SetSinkId | null = null;
let workletUrl: string | null = null;
let seq = 0;
let status: AppAudioStatus = { mode: "off", active: false, latencyMs: 0, sources: 0 };

export function readAppAudioMode(): AppAudioMode {
  try {
    const v = localStorage.getItem(APP_AUDIO_MODE_STORAGE_KEY);
    if (v === "on" || v === "off" || v === "auto") return v;
  } catch {
    /* storage unavailable */
  }
  return "auto";
}

/**
 * Whether the bridge has carried this computer's sound before and isn't
 * switched off since. Course media asks for CORS only then
 * (feature/courses/services/coursesBridge.ts): for everyone the bridge never
 * comes on for, their files load exactly as they always did.
 */
export function hasAppAudioBridgeBeenActive(): boolean {
  if (readAppAudioMode() === "off") return false;
  try {
    return localStorage.getItem(APP_AUDIO_SEEN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberActive(): void {
  try {
    if (localStorage.getItem(APP_AUDIO_SEEN_STORAGE_KEY) !== "1") localStorage.setItem(APP_AUDIO_SEEN_STORAGE_KEY, "1");
  } catch {
    /* storage unavailable */
  }
}

function setSink(ctx: AudioContext, sink: SinkTarget): void {
  if (!nativeSetSinkId || ctx.state === "closed") return;
  void nativeSetSinkId.call(ctx, sink).catch(() => {
    /* device gone or the switch was refused — the next status change retries */
  });
}

function stopTap(st: BridgeState): void {
  const tap = st.tap;
  if (!tap) return;
  st.tap = null;
  try {
    st.bus.disconnect(tap);
  } catch {
    /* already disconnected */
  }
  tap.port.postMessage({ type: "bye" });
  try {
    tap.disconnect();
  } catch {
    /* already disconnected */
  }
}

function unbridge(ctx: AudioContext, st: BridgeState): void {
  if (!st.bridged) return;
  st.bridged = false;
  st.generation++;
  stopTap(st);
  if (ctx.state === "closed") return;
  st.bus.connect(st.realDestination);
  setSink(ctx, st.wantedSink ?? "");
}

async function startTap(ctx: AudioContext, st: BridgeState, generation: number): Promise<void> {
  try {
    if (!workletUrl) workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: "application/javascript" }));
    if (!st.workletReady) st.workletReady = ctx.audioWorklet.addModule(workletUrl);
    await st.workletReady;
  } catch {
    // No worklet, no bridge for this context: back to the device it had.
    if (generation === st.generation) unbridge(ctx, st);
    return;
  }
  if (generation !== st.generation || !st.bridged || ctx.state === "closed") return;
  const tap = new AudioWorkletNode(ctx, WORKLET_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: "explicit",
  });
  const channel = new MessageChannel();
  tap.port.postMessage({ port: channel.port1, id: st.id }, [channel.port1]);
  // The preload forwards it to the shell (a MessagePort can't cross contextBridge).
  window.postMessage({ type: "rq:app-audio-port" }, window.location.origin, [channel.port2]);
  st.bus.connect(tap);
  // Keeps the tap pulled; it outputs silence into a destination that plays nowhere.
  tap.connect(st.realDestination);
  st.tap = tap;
}

function bridge(ctx: AudioContext, st: BridgeState): void {
  if (st.bridged || ctx.state === "closed") return;
  st.bridged = true;
  const generation = ++st.generation;
  try {
    st.bus.disconnect(st.realDestination);
  } catch {
    /* not connected */
  }
  setSink(ctx, { type: "none" });
  void startTap(ctx, st, generation);
}

// ── <audio> / <video> ────────────────────────────────────────────────────────

const playedMedia = new Set<WeakRef<HTMLMediaElement>>();
const trackedMedia = new WeakSet<HTMLMediaElement>();
const routedMedia = new WeakSet<HTMLMediaElement>();
let mediaContext: AudioContext | null = null;

/** Whether Web Audio may hear this element: a cross-origin source without CORS
 *  comes out of createMediaElementSource as silence. */
export function canRouteMedia(el: HTMLMediaElement): boolean {
  const src = el.currentSrc || el.src;
  if (!src) return false;
  if (src.startsWith("blob:") || src.startsWith("data:")) return true;
  if (el.crossOrigin === "anonymous" || el.crossOrigin === "use-credentials") return true;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

function getMediaContext(): AudioContext | null {
  if (mediaContext && mediaContext.state !== "closed") return mediaContext;
  try {
    // The bridging subclass: it joins the bridge like every other context.
    mediaContext = new window.AudioContext();
  } catch {
    return null;
  }
  // Where it plays when the bridge isn't carrying it: the app's output choice,
  // which elements used to get through their own setSinkId.
  const ctx = mediaContext as AudioContext & { setSinkId?: (sink: string) => Promise<void> };
  const follow = (deviceId: string | null) => {
    if (deviceId) void ctx.setSinkId?.(deviceId).catch(() => {});
  };
  follow(readPersistedOutputDeviceId());
  onOutputDeviceChange(follow);
  return mediaContext;
}

function routeMedia(el: HTMLMediaElement): void {
  if (routedMedia.has(el) || !canRouteMedia(el)) return;
  const ctx = getMediaContext();
  if (!ctx) return;
  try {
    ctx.createMediaElementSource(el).connect(ctx.destination);
    routedMedia.add(el);
  } catch {
    /* it already feeds another context — leave it where it is */
    return;
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

function onMediaPlay(el: HTMLMediaElement): void {
  if (!trackedMedia.has(el)) {
    trackedMedia.add(el);
    playedMedia.add(new WeakRef(el));
  }
  if (status.active) routeMedia(el);
}

/** Bridge just came on: move whatever is playing right now. */
function routePlayingMedia(): void {
  for (const ref of playedMedia) {
    const el = ref.deref();
    if (!el) {
      playedMedia.delete(ref);
      continue;
    }
    if (!el.paused) routeMedia(el);
  }
}

function applyStatus(next: AppAudioStatus): void {
  status = next;
  if (next.active) rememberActive();
  for (const ref of live) {
    const ctx = ref.deref();
    const st = ctx && states.get(ctx);
    if (!ctx || !st || ctx.state === "closed") {
      live.delete(ref);
      continue;
    }
    if (next.active) bridge(ctx, st);
    else unbridge(ctx, st);
  }
  if (next.active) routePlayingMedia();
  for (const cb of listeners) {
    try {
      cb(next);
    } catch {
      /* a bad listener must not stop the others */
    }
  }
}

/** Saves the player's choice and tells the shell. "auto" = on for ASIO4ALL. */
export async function setAppAudioMode(mode: AppAudioMode): Promise<void> {
  try {
    localStorage.setItem(APP_AUDIO_MODE_STORAGE_KEY, mode);
  } catch {
    /* storage unavailable — still applies for this run */
  }
  const next = await window.nativeAudio?.setAppAudioMode?.(mode).catch(() => null);
  if (next) applyStatus(next);
}

export function getAppAudioStatus(): AppAudioStatus {
  return status;
}

export function onAppAudioStatus(cb: (status: AppAudioStatus) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** True when this shell can bridge (it has the API) — whether or not it is on. */
export function isAppAudioBridgeSupported(): boolean {
  return installed;
}

function register(ctx: AudioContext, realDestination: AudioDestinationNode, wantedSink: SinkTarget | null, startBridged: boolean): void {
  const st: BridgeState = {
    id: `ctx-${++seq}`,
    bus: ctx.createGain(),
    realDestination,
    wantedSink,
    tap: null,
    bridged: false,
    generation: 0,
    workletReady: null,
  };
  states.set(ctx, st);
  live.add(new WeakRef(ctx));
  if (startBridged) {
    // Constructed straight onto the "none" sink: it never touched the device.
    st.bridged = true;
    void startTap(ctx, st, ++st.generation);
  } else {
    st.bus.connect(realDestination);
  }
}

/**
 * Replaces window.AudioContext with the bridging subclass and starts following
 * the shell's bridge status. Desktop only, once, before the page makes contexts;
 * a no-op in the browser and in shells without the bridge.
 */
export function installAppAudioBridge(): void {
  if (installed || typeof window === "undefined") return;
  const native = window.nativeAudio;
  if (!native?.setAppAudioMode || !native.onAppAudioStatus) return;
  if (typeof window.AudioContext !== "function" || typeof AudioWorkletNode === "undefined" || typeof WeakRef === "undefined") return;

  const Native = window.AudioContext;
  const destinationGetter = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "destination")?.get;
  const latencyGetter = Object.getOwnPropertyDescriptor(Native.prototype, "outputLatency")?.get;
  const originalSetSinkId = (Native.prototype as unknown as { setSinkId?: SetSinkId }).setSinkId;
  const originalClose = Native.prototype.close;
  if (!destinationGetter || !originalSetSinkId) return;
  installed = true;
  nativeSetSinkId = originalSetSinkId;

  class BridgedAudioContext extends Native {
    constructor(options?: AudioContextOptions) {
      const asked = (options as { sinkId?: SinkTarget } | undefined)?.sinkId ?? null;
      const startBridged = status.active;
      super(startBridged ? ({ ...options, sinkId: { type: "none" } } as AudioContextOptions) : options);
      register(this, destinationGetter!.call(this) as AudioDestinationNode, asked, startBridged);
    }
  }

  Object.defineProperty(BridgedAudioContext.prototype, "destination", {
    configurable: true,
    get(this: AudioContext) {
      return states.get(this)?.bus ?? destinationGetter.call(this);
    },
  });
  Object.defineProperty(BridgedAudioContext.prototype, "outputLatency", {
    configurable: true,
    get(this: AudioContext) {
      if (states.get(this)?.bridged) return status.latencyMs / 1000;
      return latencyGetter ? latencyGetter.call(this) : 0;
    },
  });
  Object.defineProperty(BridgedAudioContext.prototype, "setSinkId", {
    configurable: true,
    writable: true,
    value(this: AudioContext, sink: SinkTarget) {
      const st = states.get(this);
      if (st) st.wantedSink = sink;
      if (st?.bridged) return Promise.resolve();
      return originalSetSinkId.call(this, sink);
    },
  });
  Object.defineProperty(BridgedAudioContext.prototype, "close", {
    configurable: true,
    writable: true,
    value(this: AudioContext) {
      const st = states.get(this);
      if (st) {
        stopTap(st);
        st.bridged = false;
        st.generation++;
      }
      return originalClose.call(this);
    },
  });

  window.AudioContext = BridgedAudioContext;

  // Media elements: play() covers ones started from code (including detached
  // `new Audio()` stems), the capture listener the ones started by their own
  // controls (media events don't bubble, but they do pass the capture phase).
  const originalPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
    onMediaPlay(this);
    return originalPlay.call(this);
  };
  document.addEventListener(
    "play",
    (e) => {
      if (e.target instanceof HTMLMediaElement) onMediaPlay(e.target);
    },
    true,
  );

  native.onAppAudioStatus(applyStatus);
  void native.setAppAudioMode(readAppAudioMode()).then(applyStatus, () => {});
}
