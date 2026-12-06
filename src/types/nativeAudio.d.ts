// Injected by the Electron preload (electron/preload.js). Present only in the
// desktop build; the web build leaves `window.nativeAudio` undefined.
export interface NativeAudioDevice {
  id: number;
  name: string;
  inputChannels: number;
  outputChannels: number;
  isDefaultInput: boolean;
  isDefaultOutput?: boolean;
  preferredSampleRate?: number;
  sampleRates?: number[];
}

export interface NativeAudioDeviceList {
  /** Active audio API, e.g. "ASIO" / "WASAPI". */
  api: string;
  devices: NativeAudioDevice[];
}

export interface NativeAudioStreamInfo {
  deviceId: number;
  deviceName: string;
  channel: number;
  sampleRate: number;
  frameSize: number;
  streamLatencyFrames: number;
  /** Measured capture latency (stream latency + one block) in ms. */
  latencyMs: number;
  /** The shell runs the note detection itself (asked for with `dsp` in the
   *  start options): readings come through onDsp, no blocks through onFrame. */
  dsp?: boolean;
}

export interface NativeAudioStartOpts {
  deviceId: number;
  channel?: number;
  sampleRate?: number;
  frameSize?: number;
  /** Not for capture: the output pair the app sound bridge plays on when it
   *  opens the stream without the amp. Shells without the bridge ignore it. */
  outputChannel?: number;
  /** Ask the shell to run the note detection itself. It does only when it
   *  ships the detectors with this hash (GUITAR_DSP_ENGINE_HASH). */
  dsp?: { hash: string; gain: number; bass: boolean; strum: boolean };
}

/** Fired when the shared native stream is lost (device disconnected, driver reset
 *  from its own control panel, system resume) and again as the engine retries in
 *  the background — see nativeAudioEngine.js's scheduleRecovery. `"lost"` fires
 *  once, `"retrying"` on each subsequent attempt, `"recovered"` once the stream is
 *  back, `"failed"` once retries are exhausted (the user needs to act: replug the
 *  interface, close whatever else is holding the ASIO driver, then restart). */
export interface ConnectionIssueInfo {
  status: "lost" | "retrying" | "recovered" | "failed";
  message?: string;
  attempt?: number;
}

export interface NativeAudioApi {
  isAvailable: true;
  listDevices: () => Promise<NativeAudioDeviceList>;
  start: (opts: NativeAudioStartOpts) => Promise<NativeAudioStreamInfo>;
  stop: () => Promise<boolean>;
  getStatus: () => Promise<{ isOpen: boolean; info: NativeAudioStreamInfo | null }>;
  /** Subscribe to captured FLOAT32 mono PCM blocks. Returns an unsubscribe fn.
   *  `sentAt` is the main process's Date.now() when this block was sent — main
   *  and renderer share the OS clock, so comparing it against Date.now() on
   *  receipt measures the actual main→renderer hand-off delay (IPC + however
   *  busy the renderer's event loop is right now), which isn't otherwise
   *  visible to the renderer-side latency estimate. */
  onFrame: (cb: (buf: Uint8Array, sentAt: number) => void) => () => void;
  /** The shell's own note detection, a message per analysis window, or
   *  { type: "lost" } when it stopped and the blocks come through onFrame
   *  again. `sentAt` as for onFrame. Absent in older shells. */
  onDsp?: (cb: (message: import("hooks/guitarDspEngine").EngineDspEvent, sentAt: number) => void) => () => void;
  /** Hands the detection back to the window: the blocks come through onFrame
   *  again. Absent in older shells. */
  stopDsp?: () => Promise<boolean>;
  /** Live settings of the shell's detection. Absent in older shells. */
  configureDsp?: (patch: { gain?: number; bass?: boolean; strum?: boolean }) => Promise<boolean>;
  /** Subscribe to stream-loss/recovery events. Returns an unsubscribe fn. */
  onConnectionIssue: (cb: (info: ConnectionIssueInfo) => void) => () => void;
  /** Subscribe to native device-list changes (hot-plug). Returns an unsubscribe fn. */
  onDevicesChanged: (cb: () => void) => () => void;
  /** App sound bridge (electron/appAudioMixer.js): the page's own sound played
   *  through the native ASIO stream. Absent in older shells. */
  setAppAudioMode?: (mode: AppAudioMode) => Promise<AppAudioStatus>;
  getAppAudioStatus?: () => Promise<AppAudioStatus>;
  onAppAudioStatus?: (cb: (status: AppAudioStatus) => void) => () => void;
}

/** "auto": on for drivers known to hold the outputs (ASIO4ALL). */
export type AppAudioMode = "off" | "auto" | "on";

export interface AppAudioStatus {
  mode: AppAudioMode;
  /** The stream is open with outputs: the page's sound should go through it now. */
  active: boolean;
  /** How late the page's sound reaches the interface while active. */
  latencyMs: number;
  deviceName?: string;
  sources: number;
}

export interface AmpParams {
  /** 0..1 — pre-gain into the first (preamp) gain stage, ahead of the tone
   *  stack. Gentler ceiling than `drive` below — cascades with it rather than
   *  replacing it, like a real amp's preamp section feeding its power amp. */
  preampGain: number;
  /** 0..1 — pre-gain into the power-amp (second/final) waveshaper (distortion amount). */
  drive: number;
  /** 0..1 — low shelf (~120Hz), 0.5 = flat/0dB, like a real tone stack. */
  bass: number;
  /** 0..1 — mid peaking (~800Hz), 0.5 = flat/0dB. */
  mid: number;
  /** 0..1 — high shelf (~3kHz), 0.5 = flat/0dB. */
  treble: number;
  /** 0..1 — output level. */
  level: number;
  /** Cabinet simulation on/off (master bypass — see `irId` for which model runs). */
  cab: boolean;
  /** Noise gate on/off — kills hum/hiss below the threshold ahead of the drive stage. */
  gate: boolean;
  /** Overdrive pedal (pre-amp, cubic soft-clip — a different clip character than the
   *  amp's own `drive`) on/off. No dry/wet blend, like a real stompbox: fully in the
   *  signal path or fully bypassed. */
  overdriveEnabled: boolean;
  /** 0..1 — pre-gain into the pedal's clipper. */
  overdriveDrive: number;
  /** 0..1 — post-clip lowpass brightness, 0 = dark, 1 = bright. */
  overdriveTone: number;
  /** 0..1 — output level/boost after clipping. */
  overdriveLevel: number;
  /** Delay effect (post-cabinet) on/off. */
  delayEnabled: boolean;
  /** 0-800ish ms delay time. */
  delayMs: number;
  /** 0..1 feedback (repeats), clamped internally below 1 for stability. */
  delayFeedback: number;
  /** 0..1 dry/wet mix. */
  delayMix: number;
  /** Loaded cabinet IR id (see toneStudio.d.ts), or null for the built-in biquad
   *  cabinet model. Only used when `cab` is true. */
  irId: string | null;
  /** NAM (Neural Amp Modeler) captured-amp model on/off. When true and a model is
   *  loaded, it REPLACES the preamp/tone-stack/power/cabinet block (drive, bass,
   *  mid, treble, cab, irId are all ignored) — gate/overdrive stay before it and
   *  delay stays after, same as pedals-into-amp-into-rack in a real rig.
   *  Falls back to the traditional chain if no model is loaded yet. */
  namEnabled: boolean;
  /** Imported NAM model id (see toneStudio.d.ts), or null. */
  namModelId: string | null;
  /** Which world the guitar plays through: the built-in chain above, or the
   *  player's own rack of VST3 plugins (Windows desktop — see vstHost.d.ts),
   *  which replaces that whole chain; only `level` (Master) still applies. */
  toneMode: "builtin" | "vst";
}

export interface AmpStreamInfo {
  deviceName: string;
  /** Output device actually in use. On ASIO this always equals the input device
   *  (see nativeAudioEngine.js) regardless of any requested `outputDeviceId`. */
  outDeviceName: string | null;
  sampleRate: number;
  frameSize: number;
  outChannels: number;
  /** First output channel actually in use (0-based) — e.g. 2 means the stream
   *  writes to the device's 3rd/4th channels instead of 1st/2nd. */
  outFirstChannel: number;
  inChannel: number;
  /** Estimated input→output round-trip latency in ms. */
  roundTripMs: number;
  params: AmpParams;
}

export interface AmpStartOpts {
  /** Omit to auto-pick the default input device. */
  deviceId?: number;
  channel?: number;
  sampleRate?: number;
  frameSize?: number;
  /** Optional output device (defaults to the input device — required for ASIO). */
  outputDeviceId?: number;
  /** First output channel (0-based) to write to on the output device. */
  outputChannel?: number;
  params?: Partial<AmpParams>;
}

/** Fired when the DSP chain (usually a NAM model too heavy for the current
 *  buffer size) or a stall left the output queue far enough behind real time
 *  that the engine had to drop the backlog to recover — a real, audible click
 *  just happened. */
export interface AmpOverloadInfo {
  /** How much accumulated drift (ms) triggered the recovery. */
  driftMs: number;
  namEnabled: boolean;
  /** The VST rack was playing. Absent from older shells. */
  vstEnabled?: boolean;
}

/** Peak sample levels of the running amp stream over the last ~50 ms window,
 *  linear (1.0 = full scale; above it the converter clipped). */
export interface AmpMeterLevels {
  inPeak: number;
  outPeak: number;
}

/** Live health counters of the open stream since it was (re)opened — see
 *  electron/nativeAudioEngine.js getDiagnostics. */
export interface AmpDiagnostics {
  frameSize: number;
  sampleRate: number;
  /** Hardware blocks processed. */
  blocks: number;
  /** Blocks whose delivery to the DSP was more than 1.5× a block period late. */
  lateBlocks: number;
  /** Longest gap (ms) between two consecutive blocks reaching the DSP. */
  maxGapMs: number;
  /** Blocks whose DSP took longer than the block's own real-time budget. */
  overruns: number;
  dspAvgMs: number;
  dspMaxMs: number;
  /** Hardware callbacks that found nothing queued to play — each one was an
   *  audible gap. This is the number the user hears. */
  underruns: number;
  /** Blocks deliberately dropped to shed accumulated latency (each a small click). */
  drops: number;
  hardEvents: number;
  softEvents: number;
  /** Worst backlog seen (blocks beyond the one normally in flight). */
  maxExcess: number;
  queueDepth: number;
  /** Extra blocks the engine now deliberately keeps in flight (each one block
   *  period of latency) after repeated underruns — its automatic safety margin. */
  safetyBlocks: number;
}

export interface NativeAmpApi {
  isAvailable: true;
  listDevices: () => Promise<NativeAudioDeviceList>;
  start: (opts?: AmpStartOpts) => Promise<AmpStreamInfo>;
  setParams: (params: Partial<AmpParams>) => Promise<AmpStreamInfo | null>;
  stop: () => Promise<boolean>;
  getStatus: () => Promise<{ isOpen: boolean; info: AmpStreamInfo | null }>;
  /** Live stream health since the stream was (re)opened; null when nothing is
   *  open. Optional: older desktop shells don't expose it. */
  getDiagnostics?: () => Promise<AmpDiagnostics | null>;
  /** Subscribe to overload-recovery events. Returns an unsubscribe fn. */
  onOverload: (cb: (info: AmpOverloadInfo) => void) => () => void;
  /** Subscribe to input/output peak levels (~20/s while monitoring). Optional:
   *  older desktop shells don't expose it. Returns an unsubscribe fn. */
  onMeter?: (cb: (levels: AmpMeterLevels) => void) => () => void;
  /** Subscribe to stream-loss/recovery events (the amp shares the one underlying
   *  stream with capture, so it can be affected too). Returns an unsubscribe fn. */
  onConnectionIssue: (cb: (info: ConnectionIssueInfo) => void) => () => void;
  /** Subscribe to native device-list changes (hot-plug). Returns an unsubscribe fn. */
  onDevicesChanged: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    nativeAudio?: NativeAudioApi;
    nativeAmp?: NativeAmpApi;
  }
}

export {};
