// Audio side of test-app-audio-bridge.js: an Electron utilityProcess that opens a
// duplex ASIO stream (like nativeAudioEngine does with the amp on) and mixes the
// page's metronome into it through appAudioMixer. Prints stats every 5 s.
const { RtAudio, RtAudioApi, RtAudioFormat } = require("audify");

const { AppAudioMixer } = require("./appAudioMixer");

const FILTER = process.env.BRIDGE_FILTER || "ASIO4ALL";
const FRAME = parseInt(process.env.BRIDGE_FRAME, 10) || 256;
const AUDIBLE = !!process.env.BRIDGE_AUDIBLE;
const GAIN = AUDIBLE ? 0.5 : 0;

const rt = new RtAudio(RtAudioApi.WINDOWS_ASIO);
const dev = rt.getDevices().find((d) => d.name.includes(FILTER));
if (!dev) {
  console.error(`[audio] no ASIO device matching "${FILTER}"`);
  process.exit(1);
}
const outChannels = Math.min(2, dev.outputChannels);
const rate = dev.preferredSampleRate || 48000;

const mixer = new AppAudioMixer({ dstRate: rate });
let streamRate = rate;
let blocks = 0;
let asioFrames = 0;
let firstBlockAt = 0n;
let msgs = 0;
let lastMsgAt = 0n;
let maxMsgGapMs = 0;
let mixed = 0;
let peak = 0;
let out = new Float32Array(FRAME * outChannels);
let outBytes = Buffer.from(out.buffer);

function onInput(input) {
  const n = Math.floor(input.byteLength / 4);
  if (firstBlockAt === 0n) firstBlockAt = process.hrtime.bigint();
  blocks++;
  asioFrames += n;
  if (out.length !== n * outChannels) {
    out = new Float32Array(n * outChannels);
    outBytes = Buffer.from(out.buffer);
  } else out.fill(0);
  if (mixer.mixInto(out, n, outChannels)) {
    mixed++;
    for (let i = 0; i < out.length; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
      out[i] *= GAIN;
    }
  }
  try { rt.write(outBytes); } catch { /* closing */ }
}

const frame = rt.openStream(
  { deviceId: dev.id, nChannels: outChannels, firstChannel: 0 },
  { deviceId: dev.id, nChannels: 1, firstChannel: 0 },
  RtAudioFormat.RTAUDIO_FLOAT32,
  rate,
  FRAME,
  "bridge-proto",
  onInput,
  null,
);
streamRate = rate;
mixer.setDstRate(streamRate);
rt.start();
console.log(`[audio] opened "${dev.name}" duplex: ${outChannels} out ch, ${streamRate} Hz, ${frame} frames (asked ${FRAME}), latency ${rt.getStreamLatency()} frames, ${AUDIBLE ? "AUDIBLE" : "silent"}`);

function onPortMessage(ev) {
  const m = ev.data;
  if (!m) return;
  if (m.type === "hello") {
    mixer.add(m.id, m.rate);
    console.log(`[audio] source "${m.id}" at ${m.rate} Hz connected`);
    return;
  }
  if (m.type !== "pcm") return;
  const now = process.hrtime.bigint();
  if (lastMsgAt !== 0n) {
    const gap = Number(now - lastMsgAt) / 1e6;
    if (gap > maxMsgGapMs) maxMsgGapMs = gap;
  }
  lastMsgAt = now;
  msgs++;
  mixer.push("metronome", m.data);
}

process.parentPort.on("message", (e) => {
  if (e.data.type === "port") {
    const port = e.ports[0];
    port.on("message", onPortMessage);
    port.start();
    console.log("[audio] got the page's port");
  } else if (e.data.type === "stop") {
    report(true);
    try { rt.stop(); rt.closeStream(); } catch { /* ignore */ }
    process.exit(0);
  }
});

// Range of the smoothed delay once settled (after 30 s) — the drift verdict.
let latMin = Infinity;
let latMax = -Infinity;
setInterval(() => {
  const s = mixer.stats().metronome;
  const elapsed = firstBlockAt === 0n ? 0 : Number(process.hrtime.bigint() - firstBlockAt) / 1e9;
  if (!s || elapsed < 30) return;
  latMin = Math.min(latMin, s.latencyMs);
  latMax = Math.max(latMax, s.latencyMs);
}, 250);

function report(final) {
  const elapsed = firstBlockAt === 0n ? 0 : Number(process.hrtime.bigint() - firstBlockAt) / 1e9;
  if (final && latMin !== Infinity) {
    console.log(`[audio] settled delay range: ${latMin.toFixed(2)}–${latMax.toFixed(2)} ms (spread ${(latMax - latMin).toFixed(2)} ms)`);
  }
  const asioPpm = elapsed > 1 ? ((asioFrames / elapsed / streamRate) - 1) * 1e6 : 0;
  const s = mixer.stats().metronome;
  const src = s
    ? `fill=${s.fillMs.toFixed(1)}ms latency=${s.latencyMs.toFixed(1)}ms adj=${s.adjPpm.toFixed(0)}ppm underruns=${s.underruns} overflows=${s.overflows}`
    : "no source yet";
  console.log(
    `[audio]${final ? " FINAL" : ""} t=${elapsed.toFixed(0)}s asio-vs-wall=${asioPpm.toFixed(0)}ppm msgs=${msgs} maxMsgGap=${maxMsgGapMs.toFixed(1)}ms mixedBlocks=${mixed}/${blocks} peak=${peak.toFixed(2)} | ${src}`
  );
  maxMsgGapMs = 0;
  peak = 0;
}
setInterval(() => report(false), 5000);
