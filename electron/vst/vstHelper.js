// macOS: the rack's plugins run in a small native process of their own,
// bin/darwin-arm64/vsthost-helper (src/vsthost.cpp built with RQ_HELPER), the
// way DAWs host them — not inside Electron's main process, which is a
// Chromium browser: UADx plugins (JUCE with an embedded web view, behind PACE
// copy protection) opened stuck on their splash screen there.
//
// createHelperAddon() looks like the addon itself to ./vstRemote's createHost
// (init / serveAudio / load / unload / setChain / configure / getState /
// setState / openEditor / closeEditor / getInfo / shutdown) and forwards every
// call to the helper over its stdin/stdout, one JSON message per line, in
// ../workerRpc's wire format. Settings blobs travel as base64. The audio
// itself never passes through here: the helper serves the same shared-memory
// bridge the audio process connects to.
//
// A plugin that crashes now takes down only the helper. The rack is told, and
// the next call starts a fresh helper (with a fresh bridge, announced as a
// "bridge" event so the audio process reconnects).
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const { createRpcClient } = require("../workerRpc");

const EXECUTABLE = "vsthost-helper";
const QUIT_GRACE_MS = 3000;

/** electron-builder unpacks the helper next to app.asar (asarUnpack). */
function helperPath() {
  const file = path.join(__dirname, "bin", `${process.platform}-${process.arch}`, EXECUTABLE);
  return file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

function available() {
  return process.platform === "darwin" && fs.existsSync(helperPath());
}

/** Electron's own variables mean nothing to the helper — and a plugin's
 *  embedded browser must not pick them up as its own. */
function helperEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(ELECTRON_|CHROME_|NODE_OPTIONS$)/.test(key)) continue;
    env[key] = value;
  }
  return env;
}

function spawnHelper() {
  const file = helperPath();
  try { fs.accessSync(file, fs.constants.X_OK); } catch { fs.chmodSync(file, 0o755); }
  return spawn(file, [], { stdio: ["pipe", "pipe", "pipe"], env: helperEnv() });
}

/** A child's stdin/stdout as the { postMessage, on("message") } port that
 *  ../workerRpc speaks. */
function createLinePort(child, onNoise = () => {}) {
  const listeners = [];
  let buffered = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffered += chunk;
    let nl;
    while ((nl = buffered.indexOf("\n")) >= 0) {
      const line = buffered.slice(0, nl);
      buffered = buffered.slice(nl + 1);
      if (!line.trim()) continue;
      let message;
      try { message = JSON.parse(line); } catch { onNoise(line); continue; }
      for (const listener of listeners) listener(message);
    }
  });
  return {
    postMessage(message) {
      if (!child.stdin.writable) throw new Error("The plugin host has stopped");
      child.stdin.write(`${JSON.stringify(message)}\n`);
    },
    on(event, listener) {
      if (event === "message") listeners.push(listener);
    },
  };
}

const toBase64 = (bytes) => (bytes ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64") : null);
const fromBase64 = (text) => (typeof text === "string" ? Buffer.from(text, "base64") : null);

function createHelperAddon({ spawn: spawnChild = spawnHelper, log = console } = {}) {
  const infos = new Map(); // slot -> last info, for the synchronous getInfo()
  let listener = null;
  let session = null; // { child, rpc, ready: Promise<bridgeName> }
  let lastBridge = null;

  const emit = (type, payload) => {
    try { listener?.(type, payload); } catch { /* a bad listener must not break the host */ }
  };

  function onHostEvent({ type, payload } = {}) {
    if (type === "restart" && payload && payload.slot && payload.info) infos.set(payload.slot, payload.info);
    emit(type, payload);
  }

  function start() {
    if (session) return session.ready;
    const child = spawnChild();
    const current = { child, rpc: null, ready: null };
    session = current;
    const port = createLinePort(child, (line) => log.warn?.(`[vst-helper] ${line}`));
    current.ready = new Promise((resolve, reject) => {
      current.rpc = createRpcClient(port, {
        onEvent(name, payload) {
          if (name === "ready") resolve(payload.bridgeName);
          else if (name === "failed") reject(new Error(payload.message));
          else if (name === "vst") onHostEvent(payload);
        },
      });
      child.stderr?.on("data", (chunk) => log.warn?.(`[vst-helper] ${String(chunk).trimEnd()}`));
      child.stdin.on("error", () => { /* the exit below reports it */ });
      child.on("error", (err) => {
        // Could not start at all (no "exit" follows): let the next call retry.
        reject(err);
        if (session === current) session = null;
      });
      child.on("exit", (code, signal) => {
        const why = signal ? `signal ${signal}` : `code ${code}`;
        const error = new Error(`The plugin host stopped (${why})`);
        reject(error);
        current.rpc.failAll(error);
        if (session !== current) return; // replaced or shut down on purpose
        session = null;
        const hadPlugins = infos.size > 0;
        infos.clear();
        if (hadPlugins) {
          emit("error", { message: "The VST plugin host stopped — most likely a plugin crashed. Restart riff.quest to load your rack again." });
        }
      });
    });
    current.ready.then(
      (bridgeName) => {
        if (lastBridge && bridgeName !== lastBridge) emit("bridge", { bridgeName });
        lastBridge = bridgeName;
      },
      () => {},
    );
    return current.ready;
  }

  async function call(method, ...args) {
    start();
    const current = session;
    await current.ready;
    return current.rpc.call(method, ...args);
  }

  return {
    init(onEvent) {
      listener = onEvent;
      start().catch(() => { /* the first call reports it */ });
    },
    /** The bridge's name, once the helper is up. */
    serveAudio() {
      return start();
    },
    async load(opts) {
      const info = await call("load", { ...opts, state: toBase64(opts.state) });
      if (info) infos.set(opts.slot, info);
      return info;
    },
    async unload(slot) {
      infos.delete(slot);
      return fromBase64(await call("unload", slot));
    },
    setChain(chain) {
      call("setChain", chain).catch(() => { /* reported by the next load/edit */ });
    },
    async configure(sampleRate, maxBlock) {
      const { infos: next, error } = await call("configure", sampleRate, maxBlock);
      for (const [slot, info] of Object.entries(next || {})) infos.set(slot, info);
      if (error) throw new Error(error);
      return true;
    },
    async getState(slot) {
      return fromBase64(await call("getState", slot));
    },
    setState(slot, state) {
      return call("setState", slot, toBase64(state));
    },
    openEditor(slot) {
      return call("openEditor", slot);
    },
    closeEditor(slot) {
      return call("closeEditor", slot);
    },
    getInfo(slot) {
      return infos.get(slot) || null;
    },
    /** Closing stdin is the helper's cue to unload everything and exit. */
    shutdown() {
      const current = session;
      session = null;
      infos.clear();
      if (!current) return;
      current.child.stdin.end();
      const timer = setTimeout(() => current.child.kill("SIGKILL"), QUIT_GRACE_MS);
      timer.unref?.();
      current.child.once("exit", () => clearTimeout(timer));
    },
  };
}

module.exports = { available, createHelperAddon, createLinePort, helperPath };
