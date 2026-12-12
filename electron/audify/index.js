// The audify the desktop engine uses: our patched build of its RtAudio binding
// where one exists for this platform (bin/<platform>-<arch>/audify.node, built
// by ./build.mjs; why it is patched: ./README.md), stock audify from
// node_modules otherwise. Only RtAudio is exported: the patched build leaves
// out Opus, which nothing here uses.
//
// The stock package is never loaded next to the patched one: both would bring
// their own RtAudio into one process.
const path = require("path");

// Same values as node_modules/audify/index.js, plus our flag.
const RtAudioApi = {
  UNSPECIFIED: 0,
  MACOSX_CORE: 1,
  LINUX_ALSA: 2,
  UNIX_JACK: 3,
  LINUX_PULSE: 4,
  LINUX_OSS: 5,
  WINDOWS_ASIO: 6,
  WINDOWS_WASAPI: 7,
  WINDOWS_DS: 8,
  RTAUDIO_DUMMY: 9,
};

const RtAudioFormat = {
  RTAUDIO_SINT8: 0x1,
  RTAUDIO_SINT16: 0x2,
  RTAUDIO_SINT24: 0x4,
  RTAUDIO_SINT32: 0x8,
  RTAUDIO_FLOAT32: 0x10,
  RTAUDIO_FLOAT64: 0x20,
};

const RtAudioStreamFlags = {
  RTAUDIO_NONINTERLEAVED: 0x1,
  RTAUDIO_MINIMIZE_LATENCY: 0x2,
  RTAUDIO_HOG_DEVICE: 0x4,
  RTAUDIO_SCHEDULE_REALTIME: 0x8,
  RTAUDIO_ALSA_USE_DEFAULT: 0x10,
  RTAUDIO_JACK_DONT_CONNECT: 0x20,
  // Patched build only (ASIO): a device already running at a rate from 44.1 kHz
  // up to the requested one keeps it instead of being switched. Stock RtAudio
  // ignores the bit, so passing it is always safe; read the rate a stream
  // really got from getStreamSampleRate().
  RTAUDIO_KEEP_DEVICE_RATE: 0x40,
};

const RtAudioErrorType = {
  WARNING: 0,
  DEBUG_WARNING: 1,
  UNSPECIFIED: 2,
  NO_DEVICES_FOUND: 3,
  INVALID_DEVICE: 4,
  MEMORY_ERROR: 5,
  INVALID_PARAMETER: 6,
  INVALID_USE: 7,
  DRIVER_ERROR: 8,
  SYSTEM_ERROR: 9,
  THREAD_ERROR: 10,
};

function loadPatched() {
  const file = path.join(__dirname, "bin", `${process.platform}-${process.arch}`, "audify.node");
  try {
    return require(file);
  } catch (err) {
    // No build for this platform is the normal case (macOS, Linux); a build
    // that exists but won't load is worth a line in the log before falling back.
    if (err && err.code !== "MODULE_NOT_FOUND") console.warn(`[audio] patched audify failed to load (${err.message}) — using stock audify`);
    return null;
  }
}

const patched = loadPatched();
const native = patched || require("audify");

module.exports = {
  RtAudio: native.RtAudio,
  RtAudioApi,
  RtAudioFormat,
  RtAudioStreamFlags,
  RtAudioErrorType,
  /** True when the patched build is in use, i.e. RTAUDIO_KEEP_DEVICE_RATE works. */
  isPatched: !!patched,
};
