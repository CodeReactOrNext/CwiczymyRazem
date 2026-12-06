// Diagnostic (not pass/fail): the app sound bridge end to end through the REAL
// pieces — audioEngineHost → audioProcess → nativeAudioEngine (capture attached,
// bridge mode "auto" → on for ASIO4ALL), and the real electron/preload.js
// forwarding the page's port. The page does what src/utils/audio/appAudioBridge.ts
// does for a bridged context (sink "none" + tap worklet) and plays a click every
// 0.5 s. Prints the engine's own bridge stats every 5 s and the settled delay
// range at the end.
//
// Run: node_modules\.bin\electron.cmd electron\test-app-audio-engine.js [deviceNameFilter] [seconds] [mode]
//   mode: auto (default) | on | off
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");

const audioEngine = require("./audioEngineHost");

const NAME_FILTER = process.argv[2] || "ASIO4ALL";
const SECONDS = parseFloat(process.argv[3]) || 60;
const MODE = process.argv[4] || "auto";

app.setName("riff.quest");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

// Same tap as src/utils/audio/appAudioBridge.ts (BATCH_FRAMES = 512).
const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() {
    super(); this.out = null; this.buf = new Float32Array(1024); this.n = 0;
    this.port.onmessage = (e) => { if (e.data && e.data.port) { this.out = e.data.port; this.out.postMessage({ type: "hello", id: e.data.id, rate: sampleRate }); } };
  }
  process(inputs) {
    if (!this.out) return true;
    const ch = inputs[0], L = ch && ch[0], R = (ch && ch[1]) || L, len = L ? L.length : 128;
    for (let i = 0; i < len; i++) {
      const l = L ? L[i] : 0, r = R ? R[i] : 0;
      this.buf[this.n * 2] = l; this.buf[this.n * 2 + 1] = r;
      if (l !== 0 || r !== 0) this.loud = true;
      if (++this.n === 512) {
        if (this.loud) this.out.postMessage({ type: "pcm", data: this.buf });
        else this.out.postMessage({ type: "silence", frames: 512 });
        this.n = 0; this.loud = false;
      }
    }
    return true;
  }
}
registerProcessor("tap", Tap);
`;

const PAGE = `<!doctype html><html><body style="background:#111;color:#ccc;font:13px monospace"><pre id="log"></pre><script>
const log = (s) => { document.getElementById("log").textContent += s + "\\n"; console.log(s); };
(async () => {
  const status = await window.nativeAudio.setAppAudioMode(${JSON.stringify(MODE)});
  log("mode set, status: " + JSON.stringify(status));
  window.nativeAudio.onAppAudioStatus((s) => log("status: " + JSON.stringify(s)));
  const ctx = new AudioContext({ sinkId: { type: "none" } });
  await ctx.audioWorklet.addModule("worklet.js");
  const tap = new AudioWorkletNode(ctx, "tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  tap.connect(ctx.destination);
  const mc = new MessageChannel();
  tap.port.postMessage({ port: mc.port1, id: "test-metronome" }, [mc.port1]);
  window.postMessage({ type: "rq:app-audio-port" }, "*", [mc.port2]);
  let next = ctx.currentTime + 0.2;
  setInterval(() => {
    while (next < ctx.currentTime + 0.3) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 1000;
      g.gain.setValueAtTime(0.5, next);
      g.gain.exponentialRampToValueAtTime(0.001, next + 0.03);
      o.connect(g).connect(tap);
      o.start(next); o.stop(next + 0.035);
      next += 0.5;
    }
  }, 50);
})();
</script></body></html>`;

app.whenReady().then(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rq-bridge-engine-"));
  fs.writeFileSync(path.join(dir, "worklet.js"), WORKLET);
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);

  const { devices, api } = await audioEngine.listDevices();
  const dev = devices.find((d) => d.name.includes(NAME_FILTER) && d.inputChannels > 0);
  if (!dev) {
    console.error(`no input device matching "${NAME_FILTER}" (api ${api})`);
    app.quit();
    return;
  }
  let frames = 0;
  const info = await audioEngine.attachCapture({ deviceId: dev.id, channel: 0, frameSize: 256 }, () => { frames++; });
  console.log(`[test] capture on "${info.deviceName}" @ ${info.sampleRate} Hz, ${info.frameSize} frames`);

  let win;
  ipcMain.on("app-audio:port", (e) => {
    if (!win || e.sender !== win.webContents) return;
    if (e.ports[0]) audioEngine.attachAppAudioPort(e.ports[0]);
  });
  ipcMain.handle("app-audio:set-mode", (_e, mode) => audioEngine.setAppAudioMode(mode));
  ipcMain.handle("app-audio:status", () => audioEngine.getAppAudioStatus());
  audioEngine.onAppAudio((s) => win && !win.isDestroyed() && win.webContents.send("app-audio:status", s));

  win = new BrowserWindow({
    width: 640, height: 360, show: true, title: "app sound bridge — engine test",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.webContents.on("console-message", (e) => console.log(`[page] ${e.message}`));
  win.loadFile(path.join(dir, "index.html"));

  let latMin = Infinity;
  let latMax = -Infinity;
  const startedAt = Date.now();
  const sampler = setInterval(async () => {
    const s = await audioEngine.getAppAudioStatus().catch(() => null);
    const stream = s && s.streams && Object.values(s.streams)[0];
    if (stream && Date.now() - startedAt > 30000) {
      latMin = Math.min(latMin, stream.latencyMs);
      latMax = Math.max(latMax, stream.latencyMs);
    }
  }, 250);
  const reporter = setInterval(async () => {
    const s = await audioEngine.getAppAudioStatus().catch(() => null);
    const stream = s && s.streams && Object.values(s.streams)[0];
    const diag = await audioEngine.getDiagnostics().catch(() => null);
    console.log(
      `[test] t=${((Date.now() - startedAt) / 1000).toFixed(0)}s active=${s && s.active} bridgeLatency=${s && s.latencyMs ? s.latencyMs.toFixed(1) : "-"}ms captureBlocks=${frames}` +
        (stream ? ` | fill=${stream.fillMs.toFixed(1)}ms latency=${stream.latencyMs.toFixed(1)}ms adj=${stream.adjPpm.toFixed(0)}ppm underruns=${stream.underruns} overflows=${stream.overflows}` : " | no source") +
        (diag ? ` | engine underruns=${diag.underruns} late=${diag.lateBlocks} drops=${diag.drops}` : "")
    );
  }, 5000);

  setTimeout(async () => {
    clearInterval(sampler);
    clearInterval(reporter);
    if (latMin !== Infinity) console.log(`[test] settled delay range: ${latMin.toFixed(2)}–${latMax.toFixed(2)} ms (spread ${(latMax - latMin).toFixed(2)} ms)`);
    await audioEngine.detachCapture();
    await audioEngine.shutdown();
    app.quit();
  }, SECONDS * 1000);
});
