// Coordinates the single shared ASIO/WASAPI stream (see ./rtaudio) between the two
// features that want it: note-detection capture (audioBridge.js) and the amp
// simulator (ampSim.js). ASIO allows only one open stream on the device — previously
// each feature's start() unconditionally closed whatever the other had open, so
// turning the amp on permanently killed capture (and vice versa) for the rest of the
// session. Here both attach as "consumers" of one duplex stream: capture always gets
// forwarded the raw input block, and the amp DSP chain runs on the same block and
// writes the output — so both work at once. The stream only reopens when its actual
// shape (device/channel/rate/frameSize/duplex) needs to change, not on every
// attach/detach — attaching a second consumer onto an already-correctly-shaped
// stream is free.
const { RtAudioFormat, RtAudioApi, RtAudioErrorType, RtAudioStreamFlags } = require("./audify");
const { AmpChain } = require("./ampSim");
const { AppAudioMixer, addInto: addAppAudioInto, DEFAULT_TARGET_MS: APP_AUDIO_TARGET_MS } = require("./appAudioMixer");
const { OutputQueueMonitor } = require("./outputQueueMonitor");
const shared = require("./rtaudio");
const { pickRequestedFrameSize, shapesEqual } = require("./streamShape");
const toneStore = require("./toneStore");
const vstRack = require("./vst/vstRack");

// Where this module runs: inside the dedicated audio process (electron/
// audioProcess.js, spawned by audioEngineHost.js) — NOT the Electron main
// process anymore. Everything here is timing-critical: audify hands each
// hardware block to onInputBlock() through this process's event loop and pops
// our reply on its next hardware callback, so any stall of this loop longer
// than one block period is an audible dropout. Keep this process free of
// anything that isn't audio.

// RTAUDIO_SCHEDULE_REALTIME: ignored by ASIO (the driver owns its callback
// thread) but on WASAPI it makes RtAudio run its callback thread at
// time-critical priority, which is what every other low-latency WASAPI host
// does. No downside on either API.
//
// RTAUDIO_KEEP_DEVICE_RATE (our patched audify, see ./audify/README.md): an
// ASIO interface already running at 44.1 or 48 kHz stays there instead of
// being switched to the rate we ask for. Its clock is shared with the Windows
// side of the driver, so switching it garbles whatever Windows plays through
// the interface on some drivers (a Line 6 Helix buzzes). Stock audify ignores
// the bit; either way the rate a stream really got comes from
// readStreamSampleRate().
const STREAM_FLAGS = RtAudioStreamFlags.RTAUDIO_SCHEDULE_REALTIME | RtAudioStreamFlags.RTAUDIO_KEEP_DEVICE_RATE;

/** Resolves a cabinet `irId` and/or a NAM `namModelId` in an amp params patch to
 *  actual file contents (Float32 samples / raw .nam JSON) before handing the patch
 *  to AmpChain (which stays fs/Electron-free on purpose — see ampSim.js). Skips the
 *  disk read entirely when an id hasn't actually changed, so live slider tweaks
 *  (which never include these ids) never trigger it, and re-selecting the same
 *  IR/model twice doesn't re-read it either. */
function resolveAmpPatch(patch, chain) {
  if (!patch || !chain) return patch;
  let resolved = patch;
  if ("irId" in patch && patch.irId !== chain.params.irId) {
    const irSamples = patch.irId ? toneStore.getIRSamples(patch.irId, chain.sr) : null;
    resolved = { ...resolved, irSamples };
  }
  if ("namModelId" in patch && patch.namModelId !== chain.params.namModelId) {
    const namModelJson = patch.namModelId ? toneStore.getNamModelJson(patch.namModelId) : null;
    resolved = { ...resolved, namModelJson };
  }
  return resolved;
}

let captureConsumer = null; // { requested: {deviceId, channel, sampleRate, frameSize}, onFrame }
let ampConsumer = null;     // { requested: {deviceId, channel, sampleRate, frameSize, outputDeviceId}, params }
let ampChain = null;
// Some ASIO wrappers (observed with "Realtek ASIO") report a preferredSampleRate
// that they then refuse to actually switch to — probeDeviceOpen fails instead of
// negotiating. Once we've found a rate a given device will actually open at,
// remember it (per device id) so we ask for that rate directly next time instead
// of re-triggering the same failed attempt + retry dance. It is the rate we ASKED
// for that opened — with RTAUDIO_KEEP_DEVICE_RATE the stream may run at another
// one (openShape.sampleRate), and asking again for that one would make the
// device's own rate a ceiling for the rest of the session.
const negotiatedSampleRateByDevice = new Map();
// What's actually open right now: { deviceId, deviceName, channel, sampleRate
// (what the stream runs at), requestedSampleRate (what we asked for),
// requestedFrameSize, frameSize (actual negotiated), duplex, outDeviceId, outChannels,
// streamLatencyFrames } | null
let openShape = null;
let captureInfo = null;
let ampInfo = null;

// ── App sound bridge (see appAudioMixer.js) ──────────────────────────────────
// When on, the page's own sound (metronome, tab playback, backing tracks) is
// mixed into this stream instead of playing through Windows — for exclusive
// ASIO drivers (ASIO4ALL) that hold the outputs too. It never opens a stream by
// itself: it only makes an already wanted stream (capture and/or amp) duplex,
// so the page has somewhere to play while the driver is ours. ASIO only — on
// WASAPI the page can share the device as it always did.
// "off" (default: a page that never asks gets today's behaviour), "auto" (on for
// drivers known to hold the outputs — ASIO4ALL), "on" (the player asked for it).
let appAudioMode = "off";
const appMixer = new AppAudioMixer();
// Frames per message from the page's tap worklet (src/utils/audio/appAudioBridge.ts):
// a frame waits half of one on average before it leaves the page.
const APP_AUDIO_BATCH_FRAMES = 512;
let appAudioListener = null;
let lastAppAudioKey = null;
// The device whose outputs wouldn't open for the bridge: capture runs input-only
// there until the player changes the mode (or the device list changes) — the
// guitar matters more than the metronome. "id:name", or null.
let appAudioFailedOn = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Diagnostic-only latency instrumentation (AUDIO_LATENCY_DEBUG=1) ──────────
// electron/test-output-queue-latency.js measures audify's input/output hand-off
// in isolation (a bare RtAudio instance, trivial passthrough, no window). This
// hooks the same measurement into the REAL running app + REAL AmpChain DSP,
// because the isolated test can't see load from an actual open BrowserWindow/
// renderer, which the isolated test showed is NOT where audify's own overhead
// lives (~4ms there) — so if the real app measures much higher, the difference
// is coming from something specific to running inside the full app, not audify
// itself. Zero-cost when the env var isn't set: no timers, no arrays, no extra
// work on the audio callback.
const DEBUG_TIMING = !!process.env.AUDIO_LATENCY_DEBUG;
let debugPendingWrites = [];
let debugProcessMs = [];
let debugQueueDelaysMs = [];

function debugOnFrameOutput() {
  const tConsumed = process.hrtime.bigint();
  const tWrite = debugPendingWrites.shift();
  if (tWrite !== undefined) debugQueueDelaysMs.push(Number(tConsumed - tWrite) / 1e6);
}

function debugStats(arr) {
  if (arr.length < 10) return null;
  const n = arr.length;
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const max = Math.max(...arr);
  return `mean=${mean.toFixed(3)}ms max=${max.toFixed(3)}ms n=${n}`;
}

if (DEBUG_TIMING) {
  const timer = setInterval(() => {
    const processStats = debugStats(debugProcessMs);
    const queueStats = debugStats(debugQueueDelaysMs);
    if (processStats || queueStats) {
      console.log(
        `[audio-latency-debug] callback->write (DSP): ${processStats || "n/a"}  |  write->consumed (audify queue): ${queueStats || "n/a"}`
      );
    }
    debugProcessMs = [];
    debugQueueDelaysMs = [];
  }, 3000);
  if (timer.unref) timer.unref();
}

// Some ASIO drivers hand back an oversized "safe" buffer on the first open right
// after a stream teardown — before settling into their real low-latency path —
// instead of the small size we asked for. That's what makes latency read as fine
// one time the amp is turned on and audibly high (a few hundred ms) the next,
// with nothing else about the request having changed. Closing and reopening
// again (with a short pause so the driver fully releases the previous buffer)
// consistently gets the small buffer instead of carrying the inflated one for
// the rest of the session.
const MAX_OPEN_ATTEMPTS = 3;
const REOPEN_DELAY_MS = 150;
// Upper bound on how long an open waits for the NAM WASM + model to be ready
// before starting the stream anyway (a broken/huge model must not leave the amp
// silent forever — the chain just runs its classic path until the load lands).
const MODEL_LOAD_WAIT_MS = 5000;
function isOversized(actualFrame, requestedFrameSize) {
  return actualFrame > requestedFrameSize * 2;
}

const MAX_SAMPLE_RATE_CANDIDATES = 5;

/** Builds an ordered list of sample rates to try opening at: the desired rate
 *  first, then the usual suspects, then whatever else the driver claims to
 *  support. Exists because some ASIO drivers report a rate as supported
 *  (preferredSampleRate, or even in their own `sampleRates` list) and then
 *  fail probeDeviceOpen for that exact rate — the only reliable way to know
 *  what a given driver will actually open at is to try. */
function buildSampleRateCandidates(desiredRate, supportedRates) {
  const ordered = [desiredRate, 44100, 48000, ...(supportedRates || [])];
  const candidates = [];
  for (const rate of ordered) {
    if (rate && !candidates.includes(rate)) candidates.push(rate);
    if (candidates.length >= MAX_SAMPLE_RATE_CANDIDATES) break;
  }
  return candidates;
}

/** Opens the stream, first across sample-rate candidates (falling through to the
 *  next one once the driver has thrown at the previous one on every paused
 *  retry — see buildSampleRateCandidates), then within the winning rate retrying
 *  (close + short pause + reopen) while the driver keeps handing back a
 *  way-oversized buffer. Leaves the stream open but NOT started — the caller starts it once
 *  the DSP chain is ready — so a discarded oversized attempt never audibly
 *  starts and the first callbacks never race a model load. */
async function openStreamWithRetry(rt, outParams, inParams, sampleRateCandidates, requestedFrameSize) {
  let lastErr;
  for (const sampleRate of sampleRateCandidates) {
    let actualFrame;
    let opened = false;
    for (let attempt = 1; attempt <= MAX_OPEN_ATTEMPTS; attempt++) {
      try {
        actualFrame = rt.openStream(
          outParams,
          inParams,
          RtAudioFormat.RTAUDIO_FLOAT32,
          sampleRate,
          requestedFrameSize,
          "CwiczymyRazem-native",
          onInputBlock,
          onFrameOutput,
          STREAM_FLAGS,
          onStreamError
        );
      } catch (err) {
        lastErr = err;
        shared.closeStream(); // defensive: make sure a failed open never blocks the next attempt
        // Same driver quirk as the oversized-buffer retry below, just the ruder
        // form of it: right after a teardown some ASIO drivers don't hand back a
        // "safe" buffer, they refuse the open outright for a moment. That's the
        // path a quick Pitch Detect off→on (or the mount-time init→close→init)
        // used to die on. Give the driver the same short pause and try the same
        // rate again before concluding this rate is genuinely unsupported.
        if (attempt < MAX_OPEN_ATTEMPTS) { await sleep(REOPEN_DELAY_MS); continue; }
        break;
      }
      opened = true;
      if (!isOversized(actualFrame, requestedFrameSize) || attempt === MAX_OPEN_ATTEMPTS) break;
      opened = false;
      shared.closeStream();
      await sleep(REOPEN_DELAY_MS);
    }
    if (!opened) continue; // every attempt at this rate threw — next candidate
    if (isOversized(actualFrame, requestedFrameSize)) {
      // All MAX_OPEN_ATTEMPTS retries came back oversized — the driver is stuck
      // in its "safe" mode for this open and we're giving up rather than retry
      // forever. This is exactly what makes latency feel random session-to-
      // session with nothing else changed: usually a retry or two shakes the
      // driver loose, but not always, and the caller only ever sees the final
      // (possibly still-oversized) frameSize/roundTripMs — silently. Log it so
      // "why does it feel different this time" has a real answer to check
      // against, instead of being invisible.
      console.warn(
        `[audio] Stream opened with an oversized buffer after ${MAX_OPEN_ATTEMPTS} attempts: got ${actualFrame} frames, asked for ${requestedFrameSize} — this session's latency will be noticeably higher than usual until the amp is restarted (and may or may not shake loose next time).`
      );
    }
    return { frame: actualFrame, sampleRate, streamSampleRate: readStreamSampleRate(rt, sampleRate) };
  }
  throw lastErr;
}

/** The rate an open stream really runs at. Not always the one asked for: with
 *  RTAUDIO_KEEP_DEVICE_RATE an ASIO device already at 44.1 kHz stays there when
 *  48 kHz was asked for. Stock audify reports the asked rate, which is then right. */
function readStreamSampleRate(rt, asked) {
  try {
    const rate = rt.getStreamSampleRate();
    return rate > 0 ? rate : asked;
  } catch {
    return asked;
  }
}

// ── Connection loss / hot-plug recovery ──────────────────────────────────────
// RtAudio's own ASIO backend closes the stream out from under us, from an internal
// thread, whenever: the driver's control panel buffer/sample rate is changed while
// the stream is open, the interface is physically disconnected, or (in practice) a
// laptop resumes from sleep with a USB interface that came back in a different state
// (see vendor/rtaudio/RtAudio.cpp's asioMessages/sampleRateChanged → asioStopStream →
// closeStream()). None of that reaches our onInputBlock callback — the only way to
// notice is the errorCallback wired into openStreamWithRetry below (for the cases
// RtAudio does surface one) and the periodic isStreamOpen() health check further down
// (for when it just closes silently, which is what ASIO actually does above).
const RECOVERY_DELAYS_MS = [300, 800, 2000, 5000];
const MAX_RECOVERY_ATTEMPTS = 6; // beyond this, stop retrying and tell the user instead

let connectionListener = null; // single BrowserWindow, same shape as onOverload below
function onConnectionIssue(fn) {
  connectionListener = fn;
}
function notifyConnectionIssue(info) {
  try { connectionListener?.(info); } catch { /* ignore */ }
}

let devicesChangedListener = null;
function onDevicesChanged(fn) {
  devicesChangedListener = fn;
}

let recoveryTimer = null;
let recoveryAttempt = 0;
// Stops the health poll from re-triggering a "lost" notification every tick forever
// after MAX_RECOVERY_ATTEMPTS gives up — otherwise a genuinely-gone device (user
// closed the interface on purpose) would spam recovery cycles indefinitely. Cleared
// by whatever gives a reopen a real chance of succeeding: a fresh attach, the device
// list actually changing (hot-plug), or a resume-from-sleep.
let recoveryGaveUp = false;

/** ASIO drivers only allow one client — the most common real cause of an open
 *  failure is something else (a DAW, Discord/OBS set to ASIO) already holding the
 *  device, but RtAudio doesn't give us a distinguishable error code for that on
 *  Windows, so this is a best-effort hint rather than a definitive diagnosis. */
function decorateOpenError(err) {
  try {
    if (err && /asio/i.test(shared.getRt().getApi())) {
      err.message = `${err.message} — if another app (a DAW, Discord, OBS, ...) has this ASIO device open, close it and try again.`;
    }
  } catch { /* best-effort hint only */ }
  return err;
}

/** Debounced to one recovery cycle at a time. Each attempt is just a normal
 *  ensureOpen() — computeDesiredShape() re-resolves the device from a fresh
 *  getDevices() every call, so a replugged/rebooted interface is picked up for
 *  free, and a still-missing one fails exactly like a first attach would. */
function scheduleRecovery(reason) {
  if (recoveryTimer || recoveryGaveUp) return; // already scheduled/in flight, or already gave up
  if (!captureConsumer && !ampConsumer) return; // nothing to recover for

  // The page's sound has nowhere to go until the stream is back: let it play
  // through its own output meanwhile (a no-op unless the bridge was carrying it).
  notifyAppAudio();
  recoveryAttempt++;
  notifyConnectionIssue({
    status: recoveryAttempt === 1 ? "lost" : "retrying",
    message: reason,
    attempt: recoveryAttempt,
  });

  if (recoveryAttempt > MAX_RECOVERY_ATTEMPTS) {
    recoveryAttempt = 0;
    recoveryGaveUp = true;
    notifyConnectionIssue({ status: "failed", message: decorateOpenError(new Error(reason || "Audio stream lost")).message });
    return;
  }

  const delay = RECOVERY_DELAYS_MS[Math.min(recoveryAttempt - 1, RECOVERY_DELAYS_MS.length - 1)];
  recoveryTimer = setTimeout(async () => {
    recoveryTimer = null;
    try { await ensureOpen(); } catch { /* checked via isStreamOpen() below either way */ }
    if (shared.isStreamOpen()) {
      recoveryAttempt = 0;
      notifyConnectionIssue({ status: "recovered" });
    } else {
      scheduleRecovery(reason);
    }
  }, delay);
}

/** Called from main.js on Electron's powerMonitor "resume". A USB interface commonly
 *  comes back in a state isStreamOpen() still (wrongly) reports as fine, so this forces
 *  a clean close+reopen unconditionally instead of waiting for the health poll to notice. */
function recoverAfterResume() {
  if (!captureConsumer && !ampConsumer) return;
  recoveryGaveUp = false;
  shared.closeStream();
  scheduleRecovery("System resumed from sleep");
}

function devicesKey(devices) {
  return devices.map((d) => `${d.id}:${d.name}:${d.inputChannels}:${d.outputChannels}`).join("|");
}

let lastDevicesKey = null;
const HEALTH_POLL_MS = 2000;
const healthPollTimer = setInterval(() => {
  shared.maybeUpgradeToAsio();

  try {
    const key = devicesKey(shared.getRt().getDevices());
    if (lastDevicesKey !== null && key !== lastDevicesKey) {
      recoveryGaveUp = false; // device list changed — worth another shot even after giving up
      appAudioFailedOn = null; // same for the bridge's outputs
      try { devicesChangedListener?.(); } catch { /* ignore */ }
    }
    lastDevicesKey = key;
  } catch { /* device enumeration itself failing isn't fatal here */ }

  // openShape says the stream should be open, but it isn't anymore — RtAudio closed
  // it out from under us (see comment above) without ever reaching our error callback.
  if (openShape && (captureConsumer || ampConsumer) && !shared.isStreamOpen()) {
    scheduleRecovery("Audio stream closed unexpectedly (device disconnected or driver reset)");
  }
}, HEALTH_POLL_MS);
if (healthPollTimer.unref) healthPollTimer.unref();

function onStreamError(type, msg) {
  if (type === RtAudioErrorType.WARNING || type === RtAudioErrorType.DEBUG_WARNING) return;
  console.warn(`[audio] RtAudio error (type=${type}): ${msg}`);
  scheduleRecovery(msg);
}

function listDevices() {
  const rt = shared.getRt();
  const devices = rt.getDevices();
  let apiName = "unknown";
  try {
    const api = rt.getApi();
    apiName = RtAudioApi ? Object.keys(RtAudioApi).find((k) => RtAudioApi[k] === api) || String(api) : String(api);
  } catch { /* ignore */ }
  return {
    api: apiName,
    devices: devices.map((d, idx) => ({
      id: typeof d.id === "number" ? d.id : idx,
      name: d.name,
      inputChannels: d.inputChannels,
      outputChannels: d.outputChannels,
      isDefaultInput: !!d.isDefaultInput,
      isDefaultOutput: !!d.isDefaultOutput,
      preferredSampleRate: d.preferredSampleRate,
      sampleRates: d.sampleRates,
    })),
  };
}

// Matches audioBridge.js's original lookup (falls back to array index when a device
// has no numeric id) — capture's device match stays strict either way.
function findDeviceStrict(devices, deviceId) {
  return devices.find((d, idx) => (typeof d.id === "number" ? d.id : idx) === deviceId);
}

function isAsioApi(rt) {
  try { return /asio/i.test(rt.getApi()); } catch { return false; }
}

/** The bridge needs an ASIO stream on a device that has outputs to play through. */
function wantsAppAudioOutput(rt, inDev) {
  if (!inDev || !(inDev.outputChannels > 0) || !isAsioApi(rt)) return false;
  if (appAudioFailedOn === appAudioDeviceKey(inDev)) return false;
  if (appAudioMode === "on") return true;
  return appAudioMode === "auto" && isExclusiveAsioDriver(inDev.name);
}

function appAudioDeviceKey(dev) {
  return `${dev.id}:${dev.name}`;
}

/** ASIO4ALL opens the hardware in kernel-streaming mode and takes every device
 *  it wraps, outputs included — Windows (and the page) can't play through them
 *  while our stream runs. Same test as src/hooks/useNativeOutputDevice.ts. */
function isExclusiveAsioDriver(name) {
  return /asio4all/i.test(name || "");
}

/** Resolves the one stream shape that satisfies whichever consumers are attached.
 *  Throws (without touching the live stream) if a requested device can't be found —
 *  callers must resolve/validate before mutating any state. */
function computeDesiredShape() {
  if (!captureConsumer && !ampConsumer) return null;

  const rt = shared.getRt();
  const devices = rt.getDevices();

  // Capture wins the shared input device/channel when both are attached — it's
  // the timing-sensitive side. In practice both already agree (same persisted
  // device). Frame size is decided separately below (the amp wins that one).
  let inDev;
  let primary;
  if (captureConsumer) {
    primary = captureConsumer.requested;
    inDev = findDeviceStrict(devices, primary.deviceId);
    if (!inDev) throw new Error(`Audio device ${primary.deviceId} not found`);
  } else {
    primary = ampConsumer.requested;
    // Amp's original fallback chain (no idx-fallback matching — matches ampSim.js as it was).
    inDev =
      devices.find((d) => d.id === primary.deviceId && d.inputChannels > 0) ||
      devices.find((d) => d.isDefaultInput && d.inputChannels > 0) ||
      devices.find((d) => d.inputChannels > 0);
    if (!inDev) throw new Error("No suitable input device for amp sim");
  }

  const sampleRate =
    primary.sampleRate || negotiatedSampleRateByDevice.get(inDev.id) || inDev.preferredSampleRate || 48000;
  // Frame size is the one thing capture must NOT win: the buffer size is the
  // amp's monitoring latency (the user picks 64/128/256 in Tone Studio), while
  // capture just accumulates blocks into 2048-sample analysis windows and works
  // identically at any block size. Letting capture's hardcoded 256 override the
  // amp's 128 meant every "Pitch Detect" toggle during a live amp session forced
  // a close + reopen of the ASIO stream (an audible gap, a NAM rebuild, doubled
  // amp latency) — and ASIO drivers routinely refuse an immediate reopen, which
  // is what made pitch detection fail to start until the user clicked it a few
  // more times. With the amp's size adopted here, attaching/detaching capture
  // onto a running amp stream is a no-reopen no-op, as the header promises.
  const requestedFrameSize = pickRequestedFrameSize(
    captureConsumer && captureConsumer.requested,
    ampConsumer && ampConsumer.requested
  );
  const channel = Math.max(0, Math.min(primary.channel || 0, Math.max(0, inDev.inputChannels - 1)));

  const bridgeApp = wantsAppAudioOutput(rt, inDev);
  const duplex = !!ampConsumer || bridgeApp;
  // Where the output goes: the amp's choice when it is on, otherwise the bridge's
  // (ASIO → the input device itself, on the output pair the player picked for
  // the amp — capture sends it along for exactly this).
  const outRequest = ampConsumer
    ? ampConsumer.requested
    : { outputDeviceId: null, outputChannel: (captureConsumer && captureConsumer.requested.outputChannel) || 0 };
  let outDeviceId = null;
  let outDeviceName = null;
  let outFirstChannel = 0;
  let outChannels = 0;

  if (duplex) {
    const api = (() => { try { return rt.getApi(); } catch { return ""; } })();
    const isAsio = /asio/i.test(api);
    const requestedOutId = outRequest.outputDeviceId;

    // ASIO is one driver for both directions → output = input device. WASAPI/CoreAudio/DS:
    // input (mic/interface) has no output, so route to the default render device
    // (or the explicitly chosen output) instead. (verbatim from ampSim.js)
    let outDev;
    if (isAsio) {
      outDev = inDev;
    } else if (requestedOutId != null) {
      outDev = devices.find((d) => d.id === requestedOutId && d.outputChannels > 0);
    }
    if (!outDev) {
      const defOutId = (() => { try { return rt.getDefaultOutputDevice(); } catch { return undefined; } })();
      outDev =
        devices.find((d) => d.id === defOutId && d.outputChannels > 0) ||
        devices.find((d) => d.outputChannels > 0);
    }
    if (!outDev) throw new Error("No output device available for amp monitoring");
    outDeviceId = outDev.id;
    outDeviceName = outDev.name;
    outFirstChannel = Math.max(0, Math.min(outRequest.outputChannel || 0, Math.max(0, (outDev.outputChannels || 1) - 1)));
    outChannels = Math.min(2, Math.max(1, (outDev.outputChannels || 2) - outFirstChannel));
  }

  return {
    deviceId: inDev.id,
    deviceName: inDev.name,
    appAudio: bridgeApp,
    channel,
    sampleRate,
    sampleRates: inDev.sampleRates,
    requestedFrameSize,
    duplex,
    outDeviceId,
    outDeviceName,
    outFirstChannel,
    outChannels,
  };
}

function recomputeInfos() {
  captureInfo = !captureConsumer || !openShape ? null : {
    deviceId: openShape.deviceId,
    deviceName: openShape.deviceName,
    channel: openShape.channel,
    sampleRate: openShape.sampleRate,
    frameSize: openShape.frameSize,
    streamLatencyFrames: openShape.streamLatencyFrames,
    // capture latency ≈ stream latency + one block, in ms
    latencyMs: ((openShape.streamLatencyFrames + openShape.frameSize) / openShape.sampleRate) * 1000,
  };

  ampInfo = !ampConsumer || !openShape ? null : {
    deviceName: openShape.deviceName,
    outDeviceName: openShape.outDeviceName,
    sampleRate: openShape.sampleRate,
    frameSize: openShape.frameSize,
    outChannels: openShape.outChannels,
    outFirstChannel: openShape.outFirstChannel,
    inChannel: openShape.channel,
    roundTripMs: ((openShape.streamLatencyFrames + openShape.frameSize * 2) / openShape.sampleRate) * 1000,
    params: ampChain ? ampChain.params : ampConsumer.params,
  };
}

// Reused output block for onInputBlock, keyed by (n, outChannels) — avoids a
// fresh Float32Array + Buffer allocation on every single callback (750+/sec at
// a 64-sample buffer). Those were previously garbage the very next callback;
// harmless individually, but at that rate they add real GC churn to the same
// process that's also running Chromium/IPC/rendering work, which shows up as
// exactly the kind of sporadic multi-ms callback spike the overrun watchdog
// below flags — indistinguishable from DSP being slow unless you stop
// allocating and check whether the spikes go away.
let outBufCache = { n: 0, outChannels: 0, out: null, outBytes: null };
function getOutBuffer(n, outChannels) {
  if (outBufCache.n !== n || outBufCache.outChannels !== outChannels) {
    const out = new Float32Array(n * outChannels);
    outBufCache = { n, outChannels, out, outBytes: Buffer.from(out.buffer, out.byteOffset, out.byteLength) };
  } else {
    outBufCache.out.fill(0);
  }
  return outBufCache;
}

// Mono DSP output for one block, reused the same way as getOutBuffer above.
let monoBufCache = null;
function getMonoBuffer(n) {
  if (!monoBufCache || monoBufCache.length < n) monoBufCache = new Float32Array(n);
  return monoBufCache;
}

// Right side of a stereo block (a hosted plugin is the only stereo source).
let rightBufCache = null;
function getRightBuffer(n) {
  if (!rightBufCache || rightBufCache.length < n) rightBufCache = new Float32Array(n);
  return rightBufCache;
}

// ── Per-stream accounting: output-queue monitor + diagnostics ────────────────
// The monitor is what keeps a stall from turning into permanent latency (see
// outputQueueMonitor.js — it replaced the old "accumulated DSP drift" watchdog,
// which could only see time spent in our own DSP and was blind to the actual
// common cause, the event loop delivering a block late). The counters are cheap
// enough to be always on (a few hrtime reads and comparisons per block, next to
// the DSP already running here) and are what getDiagnostics() reports to the
// UI, so a client's "it crackles" arrives with numbers instead of a guess.
const queueMonitor = new OutputQueueMonitor();
const OVERLOAD_WARN_INTERVAL_MS = 2000;
let lastOverloadWarnAt = 0;
let lastBlockAt = 0n; // hrtime of the previous onInputBlock; 0n = first block of this stream
let stats = null;
function resetStreamAccounting() {
  queueMonitor.reset();
  lastBlockAt = 0n;
  stats = { blocks: 0, lateBlocks: 0, maxGapMs: 0, lastGapMs: 0, overruns: 0, dspTotalMs: 0, dspMaxMs: 0 };
}
resetStreamAccounting();

// main.js (via the host) registers this to forward recovery events to the
// renderer (a console warning is invisible to a real client) — kept as a plain
// settable callback rather than a full EventEmitter since there's only ever one
// subscriber and one event.
let overloadListener = null;
function onOverload(fn) {
  overloadListener = fn;
}

// ── Level meter ──────────────────────────────────────────────────────────────
// Peak of the raw input and of the processed output, pushed to the UI a few
// times per second — not per block: ~375 IPC hops/s at 128 smp would be pure
// event-loop noise for a bar that only needs ~20 readings/s (the UI adds its own
// decay). Only measured while the amp is attached; a max() over the block costs
// nothing next to the DSP that just ran on the same samples. Answers the most
// common "amp is on but I hear nothing" support question (wrong channel / no
// signal) without leaving the practice session.
const METER_INTERVAL_MS = 50;
let meterListener = null;
const meterAcc = { inPeak: 0, outPeak: 0, sentAt: 0 };
function onMeter(fn) {
  meterListener = fn;
}
function accumulateMeter(inF, mono, n, right) {
  let inPeak = meterAcc.inPeak;
  let outPeak = meterAcc.outPeak;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(inF[i]);
    if (a > inPeak) inPeak = a;
    const b = Math.abs(mono[i]);
    if (b > outPeak) outPeak = b;
    if (right) {
      const c = Math.abs(right[i]);
      if (c > outPeak) outPeak = c;
    }
  }
  const now = Date.now();
  if (now - meterAcc.sentAt < METER_INTERVAL_MS) {
    meterAcc.inPeak = inPeak;
    meterAcc.outPeak = outPeak;
    return;
  }
  meterAcc.sentAt = now;
  meterAcc.inPeak = 0;
  meterAcc.outPeak = 0;
  try { meterListener({ inPeak, outPeak }); } catch { /* ignore */ }
}

// Runs from a setImmediate queued right after each rt.write(). By then, whatever
// the hardware callback that delivered THIS block sent before the block itself
// (its frame-output notification for the block it just popped — audify sends
// those first, then the input) has been dispatched too: the monitor sees the
// consume that belongs to this callback, and never one from a later callback
// that hasn't happened yet. So its reading is exact, or one LOW if the next
// callback already fired while we were working — never high. That's the
// property outputQueueMonitor.js relies on to never drop a block by mistake.
function evaluateOutputQueue() {
  const { drops, hard } = queueMonitor.evaluate();
  if (drops > 0 && hard && openShape) {
    const blockMs = (openShape.frameSize / openShape.sampleRate) * 1000;
    const now = Date.now();
    // Rate-limited: a burst of backlogged blocks evaluates once per block, and
    // every one of those readings is "behind" until the drops land.
    if (now - lastHardDropWarnAt > OVERLOAD_WARN_INTERVAL_MS) {
      lastHardDropWarnAt = now;
      console.warn(
        `[audio] Output queue ${drops} blocks behind real time (~${(drops * blockMs).toFixed(0)}ms; writes=${queueMonitor.writes} consumed=${queueMonitor.consumed} lastGap=${stats ? stats.lastGapMs.toFixed(2) : "?"}ms) — dropping them to restore latency (expect a brief click).`
      );
      try {
        overloadListener?.({
          driftMs: drops * blockMs,
          namEnabled: !!(ampChain && ampChain.params.namEnabled),
          vstEnabled: !!(ampChain && ampChain.params.toneMode === "vst" && vstRack.isActive()),
        });
      } catch { /* ignore */ }
    }
  }
}
let lastHardDropWarnAt = 0;

function onFrameOutput() {
  queueMonitor.onConsumed();
  if (DEBUG_TIMING) debugOnFrameOutput();
}

// ── Take recording tap (electron/takeRecorder.js) ───────────────────────────
// What the player's guitar sounds like, handed out block by block while a take
// is being recorded: the amp's output (after the VST rack / built-in chain,
// Master and the limiter — exactly what goes to the interface) when the amp is
// on, the raw input otherwise. Null when nothing records, which is the only
// cost a session that isn't recording pays: one comparison a block.
//
// tap(left, right|null, frames, sampleRate, wet, arrivedAtMs, appLeft|null, appRight|null)
// — appLeft/appRight are the page's sound in the same block while the app sound
// bridge carries it (null otherwise, and in blocks where nothing played). The
// buffers are the engine's own and are reused on the next block, so the tap
// must copy.
let takeTap = null;

function setTakeTap(fn) {
  takeTap = typeof fn === "function" ? fn : null;
}

/** What a take would record right now, or null when no stream is open. */
function getTakeSource() {
  if (!openShape) return null;
  return {
    sampleRate: openShape.sampleRate,
    wet: !!(openShape.duplex && ampConsumer && ampChain),
    // The driver's own latency, split evenly when the figure covers both
    // directions of a duplex stream — how long before a block arrives the
    // string was actually played.
    inputLatencyMs:
      ((openShape.streamLatencyFrames || 0) / (openShape.duplex ? 2 : 1) / openShape.sampleRate) * 1000,
    // The page's own sound, while the bridge carries it: it never reaches the
    // window's capture then, so it comes with the guitar instead, frame for
    // frame. Written into the output as each input block arrives, it is heard
    // one block plus the output half of the stream latency later than the
    // guitar's frames of that block reached the engine.
    appAudio: !!openShape.appAudio,
    appLatencyMs: openShape.appAudio
      ? (((openShape.streamLatencyFrames || 0) / 2 + (openShape.frameSize || 0)) / openShape.sampleRate) * 1000
      : 0,
  };
}

/** `app` is this block's bridge mix ({ left, right }) or null. */
function runTakeTap(left, right, n, wet, app) {
  try {
    takeTap(left, right, n, openShape.sampleRate, wet, Date.now(), app ? app.left : null, app ? app.right : null);
  } catch { /* a recorder bug must not reach the audio */ }
}

/** Shared input callback for the one open stream — forwards to capture, runs the amp
 *  DSP chain and writes output (or silence, if amp isn't attached but the stream is
 *  duplex anyway) when duplex. Reads live module state on every call so attach/detach
 *  that doesn't change the stream's shape needs no new callback. */
function onInputBlock(inputBuffer) {
  const tStart = process.hrtime.bigint();
  if (stats && openShape) {
    stats.blocks++;
    if (lastBlockAt !== 0n) {
      const gapMs = Number(tStart - lastBlockAt) / 1e6;
      const blockMs = (openShape.frameSize / openShape.sampleRate) * 1000;
      stats.lastGapMs = gapMs;
      if (gapMs > stats.maxGapMs) stats.maxGapMs = gapMs;
      if (gapMs > blockMs * 1.5) {
        stats.lateBlocks++;
        // This block sat in audify's hand-off queue through a stall of this
        // event loop; everything that arrived during it is about to follow
        // back to back. Shed the backlog (all but the freshest block) instead
        // of turning the stall into permanent latency — see outputQueueMonitor.
        if (openShape.duplex) queueMonitor.onLateDelivery(gapMs / blockMs);
      }
    }
    lastBlockAt = tStart;
  }

  if (captureConsumer) {
    try { captureConsumer.onFrame(inputBuffer); } catch { /* isolate: a bad consumer must not break amp output */ }
  }
  const tCapture = process.hrtime.bigint();

  if (!openShape) return;
  if (!openShape.duplex && !takeTap) return;

  const n = Math.floor(inputBuffer.byteLength / 4);
  let inF;
  if (inputBuffer.byteOffset % 4 === 0) {
    inF = new Float32Array(inputBuffer.buffer, inputBuffer.byteOffset, n);
  } else {
    const c = Buffer.from(inputBuffer); inF = new Float32Array(c.buffer, c.byteOffset, n);
  }

  if (!openShape.duplex) {
    // Capture on its own: no amp, so the take gets the guitar as it came in.
    runTakeTap(inF, null, n, false);
    return;
  }

  const rt = shared.getRt();

  const outChannels = openShape.outChannels;
  const { out, outBytes } = getOutBuffer(n, outChannels); // .out zero-filled = silence by default
  // The page's sound (app sound bridge), rendered once: it goes on top of the
  // guitar below and, while a take runs, into the take beside it.
  const app = openShape.appAudio && appMixer.size ? appMixer.render(n) : null;

  const activeChain = ampChain;
  if (ampConsumer && activeChain) {
    const mono = getMonoBuffer(n);
    if (outChannels === 1) {
      activeChain.processBlock(inF, mono, n);
      if (meterListener) accumulateMeter(inF, mono, n);
      out.set(mono.subarray(0, n));
      if (takeTap) runTakeTap(mono, null, n, true, app);
    } else {
      // Left on even outputs, right on odd ones: identical for every mono
      // path, apart only when a hosted plugin produces real stereo.
      const right = getRightBuffer(n);
      activeChain.processBlockStereo(inF, mono, right, n);
      if (meterListener) accumulateMeter(inF, mono, n, right);
      for (let i = 0; i < n; i++) {
        const l = mono[i];
        const r = right[i];
        for (let ch = 0; ch < outChannels; ch++) out[i * outChannels + ch] = ch % 2 === 0 ? l : r;
      }
      if (takeTap) runTakeTap(mono, right, n, true, app);
    }
  } else if (takeTap) {
    // Duplex stream with the amp off (it is closing, or only capture is left).
    runTakeTap(inF, null, n, false, app);
  }
  if (app) addAppAudioInto(out, app, n, outChannels);
  const tDsp = process.hrtime.bigint();

  if (!queueMonitor.shouldDropWrite()) {
    try {
      rt.write(outBytes);
      queueMonitor.onWritten();
      setImmediate(evaluateOutputQueue);
    } catch { /* stream closing — drop this block */ }
  }
  // else: deliberately not written (see outputQueueMonitor.js) — the DSP above
  // still ran, so every stage's state stays continuous across the dropped block.

  const tWrite = process.hrtime.bigint();
  const elapsedMs = Number(tWrite - tStart) / 1e6;
  const budgetMs = (n / openShape.sampleRate) * 1000;
  if (stats) {
    stats.dspTotalMs += elapsedMs;
    if (elapsedMs > stats.dspMaxMs) stats.dspMaxMs = elapsedMs;
    if (elapsedMs > budgetMs) stats.overruns++;
  }
  const now = Date.now();
  if (elapsedMs > budgetMs * 1.5 && now - lastOverloadWarnAt > OVERLOAD_WARN_INTERVAL_MS) {
    // Split so an overrun tells us WHERE the time went instead of just that it
    // went somewhere: captureMs is note-detection forwarding, dspMs is our own
    // chain (incl. NAM), writeMs is audify's native write() — which
    // synchronously memcpy's + locks a mutex against the real-time audio thread
    // (see node_modules/audify/src/rt_audio.cpp), so it's a real, separate
    // place time can go missing that isn't "our" DSP.
    const captureMs = Number(tCapture - tStart) / 1e6;
    const dspMs = Number(tDsp - tCapture) / 1e6;
    const writeMs = Number(tWrite - tDsp) / 1e6;
    console.warn(
      `[audio] Block overrun: total ${elapsedMs.toFixed(2)}ms for a ${budgetMs.toFixed(2)}ms block (${(elapsedMs / budgetMs).toFixed(1)}x budget) — capture=${captureMs.toFixed(2)}ms dsp=${dspMs.toFixed(2)}ms write=${writeMs.toFixed(2)}ms — output is falling behind real time.`
    );
    lastOverloadWarnAt = now;
  }

  if (DEBUG_TIMING) {
    debugProcessMs.push(elapsedMs);
    debugPendingWrites.push(tWrite);
  }
}

/** Live health of the open stream (null when nothing is open). Counters reset
 *  on every (re)open. `underruns` is the number the user actually hears: each
 *  one is a hardware callback that found nothing to play. */
function getDiagnostics() {
  if (!openShape || !stats) return null;
  const q = queueMonitor.stats();
  return {
    frameSize: openShape.frameSize,
    sampleRate: openShape.sampleRate,
    blocks: stats.blocks,
    lateBlocks: stats.lateBlocks,
    maxGapMs: stats.maxGapMs,
    overruns: stats.overruns,
    dspAvgMs: stats.blocks ? stats.dspTotalMs / stats.blocks : 0,
    dspMaxMs: stats.dspMaxMs,
    underruns: q.underruns,
    drops: q.drops,
    hardEvents: q.hardEvents,
    softEvents: q.softEvents,
    stallEvents: q.stallEvents,
    maxExcess: q.maxExcess,
    queueDepth: q.depth,
    safetyBlocks: q.safetyBlocks,
  };
}

/** Compiles the NAM WASM once at process start (V8 caches the compiled module
 *  per isolate, so every later AmpChain instantiates it in a few ms instead of
 *  paying the full compile on the user's first "turn on"). */
let warmUpChain = null;
function warmUp() {
  if (!warmUpChain) warmUpChain = new AmpChain(48000);
  return warmUpChain.whenReady();
}

// ensureOpen() now awaits across retried opens (see openStreamWithRetry above),
// where previously it ran start-to-finish synchronously. Two overlapping callers
// (e.g. capture attaching while the amp's reopen is mid-retry-sleep) would
// otherwise both touch the single shared `rt` stream at once. Queue keeps calls
// serialized — each caller still gets its own resolution/rejection, only the
// underlying work is ordered.
let ensureOpenQueue = Promise.resolve();
function ensureOpen() {
  const result = ensureOpenQueue.then(ensureOpenInner);
  ensureOpenQueue = result.catch(() => {});
  return result;
}

async function ensureOpenInner() {
  try {
    await reconcileStream();
  } finally {
    // Every way out — reopened, closed, or failed halfway with the old stream
    // already shut — may have changed whether the bridge carries the page's
    // sound; the page hears only about real changes (see notifyAppAudio).
    notifyAppAudio();
  }
}

/** Reconciles the live stream with whatever consumers are currently attached.
 *  Validates/resolves devices before touching anything, so a bad request throws
 *  without disturbing an already-running session. */
async function reconcileStream() {
  const desired = computeDesiredShape(); // may throw — nothing mutated yet if it does

  if (!desired) {
    shared.closeStream();
    if (DEBUG_TIMING) debugPendingWrites = []; // a closed stream will never consume these — don't let a future reopen dequeue stale timestamps
    openShape = null;
    ampChain = null;
    resetStreamAccounting();
    if (recoveryTimer) { clearTimeout(recoveryTimer); recoveryTimer = null; } // nothing left to recover for
    recoveryAttempt = 0;
    recoveryGaveUp = false;
    recomputeInfos();
    return;
  }

  const rt = shared.getRt();

  if (shapesEqual(openShape, desired) && shared.isStreamOpen()) {
    if (ampConsumer) {
      if (!ampChain) {
        ampChain = new AmpChain(openShape.sampleRate);
        ampChain.setInsert(vstRack);
      }
      ampChain.setParams(resolveAmpPatch(ampConsumer.params || {}, ampChain));
    } else {
      ampChain = null;
    }
    recomputeInfos();
    return;
  }

  shared.closeStream();
  if (DEBUG_TIMING) debugPendingWrites = []; // same — the old queue is gone, don't dequeue stale entries against the new stream
  resetStreamAccounting(); // fresh stream — nothing queued yet, so no depth/drift carried over from the last one

  const outParams = desired.duplex ? { deviceId: desired.outDeviceId, nChannels: desired.outChannels, firstChannel: desired.outFirstChannel } : null;
  const inParams = { deviceId: desired.deviceId, nChannels: 1, firstChannel: desired.channel };

  const sampleRateCandidates = buildSampleRateCandidates(desired.sampleRate, desired.sampleRates);
  let opened;
  try {
    opened = await openStreamWithRetry(rt, outParams, inParams, sampleRateCandidates, desired.requestedFrameSize);
  } catch (err) {
    // Only the bridge asked for the outputs (no amp): the input on its own may
    // well open — and pitch detection must not stop working because the
    // metronome couldn't come along. Input-only on this device from now on.
    if (!desired.appAudio || ampConsumer) throw err;
    console.warn(`[audio] app sound bridge: ${desired.deviceName} wouldn't open with its outputs (${err && err.message}) — trying without the bridge`);
    appAudioFailedOn = `${desired.deviceId}:${desired.deviceName}`;
    try {
      return await reconcileStream();
    } catch {
      // Not even the input alone: the device is the problem, not its outputs —
      // nothing to hold against the bridge, and the first error says more.
      appAudioFailedOn = null;
      throw err;
    }
  }
  const { frame: actualFrame, sampleRate: askedSampleRate, streamSampleRate: actualSampleRate } = opened;
  negotiatedSampleRateByDevice.set(desired.deviceId, askedSampleRate);
  if (actualSampleRate !== askedSampleRate) {
    console.log(`[audio] ${desired.deviceName} kept its own ${actualSampleRate} Hz (asked for ${askedSampleRate} Hz)`);
  }

  // Built from the rate that actually opened, not the (possibly wrong) guess in
  // desired.sampleRate — AmpChain's filters/delay lines are tuned to it.
  // Duplex without the amp is the app sound bridge on its own: no chain to build.
  ampChain = desired.duplex && ampConsumer ? new AmpChain(actualSampleRate) : null;
  if (ampChain) ampChain.setInsert(vstRack);
  if (ampChain && ampConsumer) {
    ampChain.setParams(resolveAmpPatch(ampConsumer.params || {}, ampChain));
    // Finish the (synchronous, tens-of-ms) NAM model build BEFORE the first
    // hardware callback can fire — on a running stream it was a guaranteed
    // dropout + backlog on every "turn on" with a model selected. Same for a
    // hosted plugin switching sample rate (a reactivation + warm-up).
    await Promise.race([
      Promise.all([ampChain.whenReady(), vstRack.configure(actualSampleRate)]),
      sleep(MODEL_LOAD_WAIT_MS),
    ]);
  }
  rt.start();

  let streamLatencyFrames = 0;
  try { streamLatencyFrames = rt.getStreamLatency ? rt.getStreamLatency() : 0; } catch { /* ignore */ }

  openShape = {
    ...desired,
    requestedSampleRate: askedSampleRate,
    sampleRate: actualSampleRate,
    frameSize: actualFrame || desired.requestedFrameSize,
    streamLatencyFrames,
  };
  appMixer.setDstRate(actualSampleRate);
  recomputeInfos();
}

async function attachCapture(opts, onFrame) {
  captureConsumer = {
    requested: {
      deviceId: opts.deviceId,
      channel: opts.channel || 0,
      sampleRate: opts.sampleRate,
      frameSize: opts.frameSize || 256,
      // Not for capture itself: where the app sound bridge plays when it opens
      // the stream without the amp (the amp's own choice wins when it is on).
      outputChannel: opts.outputChannel || 0,
    },
    onFrame,
  };
  recoveryGaveUp = false; // a fresh attach always deserves a real attempt
  try {
    await ensureOpen();
  } catch (err) {
    captureConsumer = null;
    await restoreAfterFailedAttach();
    throw decorateOpenError(err);
  }
  return captureInfo;
}

/** A failed attach that needed a reshape has already closed the stream the OTHER
 *  consumer was happily using (ensureOpenInner closes before it reopens). Put that
 *  consumer's stream back right away instead of leaving it dead until the health
 *  poll's next tick notices (up to HEALTH_POLL_MS plus the first recovery delay) —
 *  the amp going silent for seconds every time pitch detection fails to start
 *  reads as a second bug on top of the first. Best-effort: if the driver is
 *  genuinely stuck, the poll-driven recovery still takes over exactly as before.
 *  No-op when nothing was disturbed (a request rejected by computeDesiredShape
 *  before it touched the stream, or no other consumer attached). */
async function restoreAfterFailedAttach() {
  if (!captureConsumer && !ampConsumer) return;
  if (shared.isStreamOpen()) return;
  try { await ensureOpen(); } catch { /* recovery poll takes it from here */ }
}

async function detachCapture() {
  captureConsumer = null;
  try { await ensureOpen(); } catch { /* best-effort reconcile of whatever's left attached */ }
}

function getCaptureStatus() {
  return { isOpen: !!captureConsumer, info: captureInfo };
}

async function attachAmp(opts = {}) {
  ampConsumer = {
    requested: {
      deviceId: opts.deviceId,
      channel: opts.channel || 0,
      sampleRate: opts.sampleRate,
      frameSize: opts.frameSize || 256,
      outputDeviceId: opts.outputDeviceId,
      outputChannel: opts.outputChannel || 0,
    },
    params: opts.params || {},
  };
  vstRack.applyParams(ampConsumer.params);
  recoveryGaveUp = false; // a fresh attach always deserves a real attempt
  try {
    await ensureOpen();
  } catch (err) {
    ampConsumer = null;
    await restoreAfterFailedAttach();
    throw decorateOpenError(err);
  }
  return ampInfo;
}

function updateAmpParams(params) {
  if (ampConsumer) ampConsumer.params = { ...ampConsumer.params, ...(params || {}) };
  // Even with the amp off: switching to the VST rack loads its plugins, so
  // their windows can be opened (and the next "turn on" doesn't wait for them).
  vstRack.applyParams(params);
  if (ampChain) ampChain.setParams(resolveAmpPatch(params || {}, ampChain));
  if (ampInfo && ampChain) ampInfo.params = ampChain.params;
  // Any backlog a too-heavy NAM model left in the output queue is shed by the
  // queue monitor in onInputBlock within a few dozen blocks of NAM being
  // switched off (or of anything else that lets DSP get back under budget) —
  // no explicit flush needed here anymore.
  return ampInfo;
}

async function detachAmp() {
  ampConsumer = null;
  try { await ensureOpen(); } catch { /* best-effort reconcile of whatever's left attached */ }
}

function getAmpStatus() {
  return { isOpen: !!ampConsumer, info: ampInfo };
}

// ── App sound bridge API ─────────────────────────────────────────────────────

/** Whether the page should play through this stream right now, and how late its
 *  sound reaches the interface: the bridge FIFO, half a batch of waiting in the
 *  page, and the driver's output half of the stream latency. */
function getAppAudioStatus() {
  const active = !!(openShape && openShape.appAudio && shared.isStreamOpen());
  if (!active) return { mode: appAudioMode, active: false, latencyMs: 0, sources: appMixer.size };
  const outputMs = ((openShape.streamLatencyFrames || 0) / 2 / openShape.sampleRate) * 1000;
  const batchMs = (APP_AUDIO_BATCH_FRAMES / 2 / openShape.sampleRate) * 1000;
  return {
    mode: appAudioMode,
    active: true,
    latencyMs: APP_AUDIO_TARGET_MS + batchMs + outputMs,
    deviceName: openShape.outDeviceName,
    sources: appMixer.size,
  };
}

function onAppAudio(fn) {
  appAudioListener = fn;
}

/** Tells the page when the bridge starts or stops carrying its sound — on every
 *  reconcile, but only sent when something it acts on changed. */
function notifyAppAudio() {
  const status = getAppAudioStatus();
  const key = `${status.mode}|${status.active}|${status.latencyMs.toFixed(1)}`;
  if (key === lastAppAudioKey) return;
  lastAppAudioKey = key;
  try { appAudioListener?.(status); } catch { /* ignore */ }
}

/** "off" | "auto" | "on". Reopens the stream when that changes its shape
 *  (capture alone is input-only; the bridge needs the outputs). */
async function setAppAudioMode(mode) {
  const next = mode === "on" || mode === "auto" ? mode : "off";
  if (next !== appAudioMode) {
    appAudioMode = next;
    appAudioFailedOn = null; // the player changed it — worth another try
    if (captureConsumer || ampConsumer) {
      try { await ensureOpen(); } catch (err) { console.warn(`[audio] app sound bridge: reopen failed: ${err && err.message}`); }
    }
  }
  notifyAppAudio();
  return getAppAudioStatus();
}

function addAppAudioSource(id, sampleRate) {
  appMixer.add(id, sampleRate);
}

function removeAppAudioSource(id) {
  appMixer.remove(id);
}

function pushAppAudio(id, data) {
  appMixer.push(id, data);
}

function pushAppAudioSilence(id, frames) {
  appMixer.pushSilence(id, frames);
}

function getAppAudioStats() {
  return { ...getAppAudioStatus(), streams: appMixer.stats() };
}

module.exports = {
  listDevices,
  attachCapture, detachCapture, getCaptureStatus,
  attachAmp, updateAmpParams, detachAmp, getAmpStatus, getDiagnostics, warmUp,
  onOverload, onMeter,
  onConnectionIssue, onDevicesChanged, recoverAfterResume,
  setTakeTap, getTakeSource,
  setAppAudioMode, getAppAudioStatus, getAppAudioStats, onAppAudio,
  addAppAudioSource, removeAppAudioSource, pushAppAudio, pushAppAudioSilence,
};
