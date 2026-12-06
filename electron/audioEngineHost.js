// Main-process side of the audio engine: spawns ./audioProcess.js as an Electron
// utilityProcess and presents ./nativeAudioEngine's API over it, so audioBridge.js
// / ampSim.js / main.js keep the same call shape they always had (now all async).
//
// Why the engine left the main process. audify (RtAudio) hands each hardware
// block to JS through a ThreadSafeFunction — i.e. through the event loop of the
// process that opened the stream — and takes output back through an internal
// queue that its next hardware callback pops from. So every block's DSP has to be
// scheduled, run, and written back within ONE block period (2.7ms at 128 frames,
// 1.3ms at 64) of that event loop. In the Electron main process that loop is
// shared with the whole browser process: every renderer IPC, window event,
// synchronous fs read in an IPC handler, and GC of the main isolate competes
// with it. Each time something there runs longer than a block period, the
// hardware callback finds nothing queued and plays silence (the crackle), and
// the late block is then appended anyway — permanently adding one block of
// latency (see outputQueueMonitor.js). That's why "128 crackles, 256 is fine but
// too laggy" was the typical field report, and why it got worse with a NAM model
// (less headroom per block, so smaller stalls tip it over).
//
// A utilityProcess gives the engine an event loop that does nothing else, its
// own isolate (no GC coupling), and its own OS process (so audioProcess.js can
// raise its scheduling priority without touching the browser process). The
// renderer-facing IPC in main.js is unchanged — it just awaits the RPC now.
const path = require("path");

const { createRpcClient } = require("./workerRpc");

let child = null;
let rpc = null;
let readyPromise = null;
let userDataDirOverride = null;

let frameListener = null;
let overloadListener = null;
let meterListener = null;
let connectionListener = null;
let devicesChangedListener = null;
let vstListener = null;
let takeListener = null;
let appAudioListener = null;
// Survives an engine restart: re-applied once the new process is up.
let appAudioMode = "off";
// Whether a consumer is (as far as the host knows) attached — used to decide
// if an unexpected process exit should surface to the user as a lost stream.
let captureAttached = false;
let ampAttached = false;

/** Test/CLI seam: where presets/IRs/NAM models live. Defaults to app.getPath("userData"). */
function configure({ userDataDir } = {}) {
  if (userDataDir) userDataDirOverride = userDataDir;
}

function safeCall(fn, ...args) {
  try { fn?.(...args); } catch { /* a bad listener must not break the host */ }
}

function handleEvent(name, payload) {
  switch (name) {
    case "frame": safeCall(frameListener, payload); break;
    case "overload": safeCall(overloadListener, payload); break;
    case "meter": safeCall(meterListener, payload); break;
    case "connection-issue": safeCall(connectionListener, payload); break;
    case "devices-changed": safeCall(devicesChangedListener); break;
    case "vst": safeCall(vstListener, payload); break;
    case "take": safeCall(takeListener, payload); break;
    case "app-audio": safeCall(appAudioListener, payload); break;
    case "error": console.error("[audio] engine process error:", payload && payload.message); break;
    default: break;
  }
}

function spawn() {
  const { utilityProcess, app } = require("electron");
  const userDataDir = userDataDirOverride || app.getPath("userData");

  const proc = utilityProcess.fork(path.join(__dirname, "audioProcess.js"), [], {
    serviceName: "riff.quest audio engine",
    stdio: "inherit", // engine console.warn/log lines stay visible in the terminal in dev
  });
  child = proc;
  rpc = createRpcClient(proc, { onEvent: handleEvent });
  // macOS: the engine's VST rack hosts its plugins here, in the main process
  // (AppKit needs a main thread that isn't carrying audio) — see vst/vstRemote.js.
  if (process.platform === "darwin") require("./vst/vstRemote").serveEngine(proc);

  proc.on("exit", (code) => {
    if (child !== proc) return; // an older instance we already replaced
    const hadConsumers = captureAttached || ampAttached;
    rpc.failAll(new Error(`Audio engine process exited (code ${code})`));
    child = null;
    rpc = null;
    readyPromise = null;
    captureAttached = false;
    ampAttached = false;
    console.warn(`[audio] engine process exited with code ${code}${hadConsumers ? " while a stream was open" : ""}`);
    // A plugin crash takes the engine (and the plugin) with it — let the UI
    // drop its "loaded / editor open" state instead of showing a ghost.
    safeCall(vstListener, { type: "engine-exit", code });
    // The page's contexts must go back to playing through Windows; their ports
    // died with the process (they re-attach when the bridge comes back).
    safeCall(appAudioListener, { mode: appAudioMode, active: false, latencyMs: 0, sources: 0 });
    if (hadConsumers) {
      safeCall(connectionListener, {
        status: "failed",
        message: "The audio engine stopped unexpectedly — turn monitoring back on to restart it.",
      });
    }
  });

  readyPromise = new Promise((resolve, reject) => {
    proc.once("spawn", () => {
      rpc.call("init", { userDataDir })
        .then((info) => {
          console.log(`[audio] engine process ready (pid ${info.pid}, api ${info.api})`);
          if (appAudioMode !== "off") rpc.call("setAppAudioMode", appAudioMode).catch(() => {});
          resolve(info);
        })
        .catch(reject);
    });
  });
  readyPromise.catch((err) => console.error("[audio] engine process failed to initialise:", err && err.message));
  return readyPromise;
}

async function call(method, ...args) {
  if (!child) spawn();
  await readyPromise;
  return rpc.call(method, ...args);
}

/** Spawn the engine process ahead of time (app ready) so the first "turn on"
 *  doesn't pay process start + audify/WASM load on top of the ASIO open. */
function warmUp() {
  if (!child) spawn();
  return readyPromise;
}

function listDevices() {
  return call("listDevices");
}

async function attachCapture(opts, onFrame) {
  frameListener = onFrame;
  captureAttached = true;
  try {
    return await call("attachCapture", opts);
  } catch (err) {
    frameListener = null;
    captureAttached = false;
    throw err;
  }
}

async function detachCapture() {
  frameListener = null;
  captureAttached = false;
  if (!child) return;
  try { await call("detachCapture"); } catch { /* process gone — nothing to detach */ }
}

function getCaptureStatus() {
  if (!child) return Promise.resolve({ isOpen: false, info: null });
  return call("getCaptureStatus");
}

async function attachAmp(opts) {
  ampAttached = true;
  try {
    return await call("attachAmp", opts);
  } catch (err) {
    ampAttached = false;
    throw err;
  }
}

function updateAmpParams(params) {
  return call("updateAmpParams", params);
}

async function detachAmp() {
  ampAttached = false;
  if (!child) return;
  try { await call("detachAmp"); } catch { /* process gone — nothing to detach */ }
}

function getAmpStatus() {
  if (!child) return Promise.resolve({ isOpen: false, info: null });
  return call("getAmpStatus");
}

function getDiagnostics() {
  if (!child) return Promise.resolve(null);
  return call("getDiagnostics");
}

function recoverAfterResume() {
  if (!child) return Promise.resolve();
  return call("recoverAfterResume").catch(() => {});
}

/** Take recording: `onChunk` gets the guitar in stereo batches (see
 *  takeBatcher.js) until takeStop. Resolves what is being recorded — { sampleRate,
 *  wet, inputLatencyMs } — or null while no stream is open. */
async function takeStart(onChunk) {
  takeListener = onChunk;
  try {
    return await call("takeStart");
  } catch (err) {
    takeListener = null;
    throw err;
  }
}

/** Resolves once the last batch has been handed over. */
async function takeStop() {
  if (child) {
    try { await call("takeStop"); } catch { /* process gone — nothing more is coming */ }
  }
  takeListener = null;
}

/** App sound bridge (appAudioMixer.js). Remembered across engine restarts. */
async function setAppAudioMode(mode) {
  appAudioMode = mode === "on" || mode === "auto" ? mode : "off";
  return call("setAppAudioMode", appAudioMode);
}

function getAppAudioStatus() {
  if (!child) return Promise.resolve({ mode: appAudioMode, active: false, latencyMs: 0, sources: 0 });
  return call("getAppAudioStatus");
}

/** Hands one page AudioContext's MessagePort (a MessagePortMain) to the engine. */
function attachAppAudioPort(port) {
  if (!child) spawn();
  const proc = child;
  readyPromise
    .then(() => {
      if (child === proc) proc.postMessage({ type: "app-audio-port" }, [port]);
      else port.close();
    })
    .catch(() => { try { port.close(); } catch { /* ignore */ } });
}

function onAppAudio(fn) { appAudioListener = fn; }

/** VST rack (electron/vst/vstRack.js) — lives in the engine process, so these
 *  spawn it if needed: building a rack works before the amp is ever turned on.
 *  Each resolves with the rack's new status. */
function rackCall(method, ...args) {
  return call(method, ...args);
}
function onVstEvent(fn) { vstListener = fn; }

function onOverload(fn) { overloadListener = fn; }
function onMeter(fn) { meterListener = fn; }
function onConnectionIssue(fn) { connectionListener = fn; }
function onDevicesChanged(fn) { devicesChangedListener = fn; }

const SHUTDOWN_TIMEOUT_MS = 700;

/** Ask the engine process to close its stream (releases the ASIO driver) and exit;
 *  kills it if it doesn't within a short grace period. Safe to call repeatedly. */
async function shutdown() {
  const proc = child;
  if (!proc) return;
  captureAttached = false;
  ampAttached = false;
  frameListener = null;
  const exited = new Promise((resolve) => proc.once("exit", resolve));
  try {
    await Promise.race([
      readyPromise.then(() => rpc.call("shutdown")),
      new Promise((_, reject) => setTimeout(() => reject(new Error("shutdown timeout")), SHUTDOWN_TIMEOUT_MS)),
    ]);
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, SHUTDOWN_TIMEOUT_MS))]);
  } catch { /* fall through to kill */ }
  if (child === proc) {
    try { proc.kill(); } catch { /* already gone */ }
  }
}

module.exports = {
  configure, warmUp, shutdown,
  listDevices,
  attachCapture, detachCapture, getCaptureStatus,
  attachAmp, updateAmpParams, detachAmp, getAmpStatus, getDiagnostics,
  onOverload, onMeter, onConnectionIssue, onDevicesChanged, recoverAfterResume,
  rackCall, onVstEvent,
  takeStart, takeStop,
  setAppAudioMode, getAppAudioStatus, attachAppAudioPort, onAppAudio,
};
