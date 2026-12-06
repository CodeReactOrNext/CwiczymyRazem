// Prototype / diagnostic (not pass/fail) for the "app sound through ASIO" bridge.
// Checks, on real hardware, the three things appAudioMixer.test.js can't:
//
//   1. A page AudioContext created with sinkId {type: "none"} keeps rendering in
//      real time while an exclusive ASIO driver (ASIO4ALL) holds the sound card —
//      and, for comparison, whether a default-sink context stalls meanwhile.
//   2. Samples get from an AudioWorklet straight to an Electron utilityProcess
//      over a MessagePort (page → preload → main → utility), never touching the
//      page's main thread or the main process event loop per batch.
//   3. How far the context's clock and the interface's clock drift apart, and
//      whether appAudioMixer holds its FIFO steady against that on a live stream.
//
// The page plays a metronome click every 0.5 s through the bridge. Silent by
// default (the stream writes zeros, stats only); pass "audible" to hear it.
//
// Run: node_modules\.bin\electron.cmd electron\test-app-audio-bridge.js [deviceNameFilter] [seconds] [frameSize] [audible]
const { app, BrowserWindow, ipcMain, utilityProcess } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");

const NAME_FILTER = process.argv[2] || "ASIO4ALL";
const SECONDS = parseFloat(process.argv[3]) || 120;
const FRAME = parseInt(process.argv[4], 10) || 256;
const AUDIBLE = process.argv.includes("audible");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

const WORKLET = `
const BATCH = 512;
class BridgeTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = null;
    this.buf = new Float32Array(BATCH * 2);
    this.n = 0;
    this.port.onmessage = (e) => {
      this.out = e.data.port;
      this.out.postMessage({ type: "hello", id: e.data.id, rate: sampleRate });
    };
  }
  process(inputs) {
    if (!this.out) return true;
    const ch = inputs[0];
    const L = ch && ch[0];
    const R = (ch && ch[1]) || L;
    const len = L ? L.length : 128;
    for (let i = 0; i < len; i++) {
      this.buf[this.n * 2] = L ? L[i] : 0;
      this.buf[this.n * 2 + 1] = R ? R[i] : 0;
      if (++this.n === BATCH) {
        // Copied, not transferred: an ArrayBuffer in the transfer list of a port
        // whose other end lives in another process arrives as null.
        this.out.postMessage({ type: "pcm", data: this.buf });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("bridge-tap", BridgeTap);
`;

const PAGE = `<!doctype html><html><body style="background:#111;color:#ccc;font:13px monospace">
<pre id="log">app-audio bridge prototype</pre>
<script>
const log = (s) => { document.getElementById("log").textContent += "\\n" + s; window.proto.log(s); };
(async () => {
  // (1a) The bridged context: no output device of its own.
  let ctx;
  try {
    ctx = new AudioContext({ sinkId: { type: "none" }, latencyHint: "interactive" });
  } catch (err) {
    log("FAIL: AudioContext({sinkId:{type:'none'}}) threw: " + err.message);
    return;
  }
  log("bridged ctx: rate=" + ctx.sampleRate + " sinkId.type=" + (ctx.sinkId && ctx.sinkId.type) + " state=" + ctx.state);
  await ctx.audioWorklet.addModule("worklet.js");
  const tap = new AudioWorkletNode(ctx, "bridge-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  tap.connect(ctx.destination); // keeps it pulled; the destination plays nowhere
  const bus = ctx.createGain();
  bus.connect(tap);

  // (2) Hand one end of a channel to the worklet, the other to the audio process.
  const mc = new MessageChannel();
  tap.port.postMessage({ port: mc.port1, id: "metronome" }, [mc.port1]);
  window.postMessage("bridge-port", "*", [mc.port2]);

  // Metronome: a 1 kHz blip every 0.5 s, scheduled ahead on the context clock.
  let next = ctx.currentTime + 0.2;
  setInterval(() => {
    while (next < ctx.currentTime + 0.3) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 1000;
      g.gain.setValueAtTime(0.5, next);
      g.gain.exponentialRampToValueAtTime(0.001, next + 0.03);
      o.connect(g).connect(bus);
      o.start(next);
      o.stop(next + 0.035);
      next += 0.5;
    }
  }, 50);

  // (1b) A default-sink context for comparison: does ASIO4ALL freeze it?
  const plain = new AudioContext();
  const plainStart = plain.currentTime;
  setTimeout(() => log("default-sink ctx after 3 s: state=" + plain.state + " advanced=" + (plain.currentTime - plainStart).toFixed(3) + " s"), 3000);

  // (3) Context clock against the page's wall clock.
  const t0 = performance.now(), c0 = ctx.currentTime;
  setInterval(() => {
    const wall = (performance.now() - t0) / 1000, audio = ctx.currentTime - c0;
    log("ctx clock: wall=" + wall.toFixed(1) + " s, ctx-vs-wall=" + (((audio / wall) - 1) * 1e6).toFixed(0) + " ppm, state=" + ctx.state);
  }, 10000);
})();
</script></body></html>`;

const PRELOAD = `
const { contextBridge, ipcRenderer } = require("electron");
window.addEventListener("message", (e) => {
  if (e.data === "bridge-port" && e.ports && e.ports.length) ipcRenderer.postMessage("bridge-port", null, [...e.ports]);
});
contextBridge.exposeInMainWorld("proto", { log: (s) => ipcRenderer.send("proto-log", String(s)) });
`;

app.whenReady().then(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rq-bridge-"));
  fs.writeFileSync(path.join(dir, "worklet.js"), WORKLET);
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  fs.writeFileSync(path.join(dir, "preload.js"), PRELOAD);

  const child = utilityProcess.fork(path.join(__dirname, "test-app-audio-bridge-proc.js"), [], {
    serviceName: "bridge prototype audio",
    stdio: "pipe",
    env: { ...process.env, BRIDGE_FILTER: NAME_FILTER, BRIDGE_FRAME: String(FRAME), BRIDGE_AUDIBLE: AUDIBLE ? "1" : "" },
  });
  child.stdout.on("data", (d) => process.stdout.write(d));
  child.stderr.on("data", (d) => process.stderr.write(d));
  child.on("exit", (code) => console.log(`[main] audio process exited (${code})`));
  await new Promise((resolve) => child.once("spawn", resolve));

  ipcMain.on("bridge-port", (e) => {
    console.log(`[main] got ${e.ports.length} port(s) from the page, forwarding to the audio process`);
    child.postMessage({ type: "port" }, e.ports);
  });
  ipcMain.on("proto-log", (_e, s) => console.log(`[page] ${s}`));

  // Let the stream open first, so the page starts with ASIO4ALL already holding the card.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const win = new BrowserWindow({
    width: 640, height: 360, show: true, title: "app-audio bridge prototype",
    webPreferences: { preload: path.join(dir, "preload.js"), contextIsolation: true, backgroundThrottling: false },
  });
  win.loadFile(path.join(dir, "index.html"));

  setTimeout(() => {
    child.postMessage({ type: "stop" });
    setTimeout(() => app.quit(), 500);
  }, SECONDS * 1000);
});
