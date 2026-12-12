// Which consumer's requested block size the one shared ASIO/WASAPI stream opens
// with — see nativeAudioEngine.js's computeDesiredShape. Kept as a pure module so
// the rule can be unit-tested: the engine itself can't be required outside the
// Electron audio process (audify loads a native binary and probes drivers at
// module load).
const DEFAULT_FRAME_SIZE = 256;

/**
 * The amp's request wins whenever the amp is attached: the block size IS the
 * amp's monitoring latency (a user-facing 64/128/256 choice in Tone Studio),
 * while note-detection capture accumulates blocks into fixed 2048-sample
 * analysis windows and behaves identically at any block size. Capture's own
 * request only applies when it runs alone. This is what makes attaching or
 * detaching capture onto a running amp stream a no-reopen no-op — the opposite
 * ("capture wins") forced a close + reopen of the ASIO stream on every Pitch
 * Detect toggle during a live amp session, which drivers routinely refuse right
 * after a close.
 * @param {{frameSize?: number} | null | undefined} captureRequested
 * @param {{frameSize?: number} | null | undefined} ampRequested
 * @returns {number}
 */
function pickRequestedFrameSize(captureRequested, ampRequested) {
  if (ampRequested && ampRequested.frameSize > 0) return ampRequested.frameSize;
  if (captureRequested && captureRequested.frameSize > 0) return captureRequested.frameSize;
  return DEFAULT_FRAME_SIZE;
}

/**
 * Whether the open stream already is the stream `desired` asks for, so no
 * reopen is needed. The rate compared is the one the open stream was ASKED for
 * (`requestedSampleRate`), not the one it runs at (`sampleRate`): with
 * RTAUDIO_KEEP_DEVICE_RATE an ASIO device at 44.1 kHz stays there when 48 kHz
 * is asked for, and comparing the running rate would reopen the stream on
 * every attach — every Pitch Detect toggle, every amp setting — for good.
 * @param {object | null} open  the engine's openShape
 * @param {object | null} desired  computeDesiredShape()'s result
 * @returns {boolean}
 */
function shapesEqual(open, desired) {
  if (!open || !desired) return false;
  return (
    open.deviceId === desired.deviceId &&
    open.channel === desired.channel &&
    open.requestedSampleRate === desired.sampleRate &&
    open.requestedFrameSize === desired.requestedFrameSize &&
    open.duplex === desired.duplex &&
    open.appAudio === desired.appAudio &&
    open.outDeviceId === desired.outDeviceId &&
    open.outFirstChannel === desired.outFirstChannel &&
    open.outChannels === desired.outChannels
  );
}

module.exports = { pickRequestedFrameSize, shapesEqual, DEFAULT_FRAME_SIZE };
