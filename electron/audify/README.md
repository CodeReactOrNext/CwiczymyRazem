# Patched audify (Windows)

`bin/win32-x64/audify.node` is audify 1.10.1's RtAudio binding with one patch,
loaded by `index.js` in place of `node_modules/audify`. Other platforms, or a
missing or broken build, fall back to stock audify.

## Why

When RtAudio opens an ASIO device, it switches the device to the rate we ask
for (`ASIOSetSampleRate`). An interface has one clock, and Windows plays
through the same driver. If Windows has the interface at 44.1 kHz and we
switch it to 48 kHz, some drivers garble everything Windows plays through it,
the app's own metronome included: a Line 6 Helix gives a sawtooth buzz
(GitHub issue from LordApoth, 2026-12).

## The patch

A new stream flag, `RTAUDIO_KEEP_DEVICE_RATE` (`0x40`), handled in
`RtApiAsio::probeDeviceOpen`. A device already running at a rate from 44.1 kHz
up to the requested one keeps it. `nativeAudioEngine.js` always passes the
flag and reads the rate the stream really got from `getStreamSampleRate()`.

The ceiling is the requested rate (48 kHz in practice), so a device at
88.2/96 kHz is still switched to 48 kHz, as before:

- the pitch detectors' 2048-sample windows miss the lowest notes of the low E
  string above 48 kHz;
- NAM models are captured at 48 kHz.

Stock RtAudio ignores the unknown bit, so the same JS runs on either build.

The patch itself lives in `build.mjs` (`PATCHES`) as find/replace pairs
anchored to audify 1.10.1's sources. The build stops if an anchor doesn't
match exactly once.

The build leaves Opus out (`src/module.cpp`). The engine never uses it, and
without it, `cl.exe` alone can build the addon, with no CMake.

## Rebuild

After changing a patch or upgrading audify:

```
npm i --no-save node-api-headers@1.9.0   # or set NAPI_HEADERS to an unpacked copy
node electron/audify/build.mjs
```

Needs MSVC (Visual Studio or Build Tools 2017+ with the C++ workload); the
script finds `vcvars64.bat` through vswhere, or takes `VCVARS`. The build
uses a static CRT (`/MT`), so users need no VC++ redistributable. Commit the
new `bin/win32-x64/audify.node`.
