// Builds electron/audify/bin/win32-x64/audify.node: audify's RtAudio binding
// with riff.quest's patch applied (why: README.md next to this file). The
// binary is committed like electron/vst/bin, so a release never needs a C++
// toolchain; rerun this after changing a patch or upgrading audify.
//
//   node electron/audify/build.mjs
//
// Needs (Windows only): MSVC ("Desktop development with C++" or the 2017+
// Build Tools) and node-api-headers — either in node_modules
// (npm i --no-save node-api-headers@1.9.0) or unpacked anywhere, with
// NAPI_HEADERS pointing at the folder that holds include/ and def/.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const AUDIFY = join(ROOT, "node_modules", "audify");
const ADDON_API = join(ROOT, "node_modules", "node-addon-api");
const NAPI = process.env.NAPI_HEADERS || join(ROOT, "node_modules", "node-api-headers");
// The patches below are anchored to this exact release's sources.
const AUDIFY_VERSION = "1.10.1";

const BUILD = join(HERE, "build");
const SRC = join(BUILD, "src");
const OBJ = join(BUILD, "obj");
const OUT = join(HERE, "bin", "win32-x64");

/** Each `find` must occur exactly once in the file, or the build stops: a
 *  silently skipped patch would ship a binary that behaves like stock audify. */
const PATCHES = [
  {
    file: "rtaudio/RtAudio.h",
    find: "static const RtAudioStreamFlags RTAUDIO_JACK_DONT_CONNECT = 0x20; // Do not automatically connect ports (JACK only).\n",
    replace:
      "static const RtAudioStreamFlags RTAUDIO_JACK_DONT_CONNECT = 0x20; // Do not automatically connect ports (JACK only).\n" +
      "static const RtAudioStreamFlags RTAUDIO_KEEP_DEVICE_RATE = 0x40; // riff.quest: keep the device's running rate when it is 44.1 kHz..requested (ASIO only).\n",
  },
  {
    file: "rtaudio/RtAudio.cpp",
    find: "  // Verify the sample rate is supported.\n  result = ASIOCanSampleRate( (ASIOSampleRate) sampleRate );\n",
    replace: [
      "  // riff.quest patch (RTAUDIO_KEEP_DEVICE_RATE): an ASIO interface has one",
      "  // clock, shared with the Windows side of the same driver. Switching it here",
      "  // switches it under whatever Windows plays through the interface too, and",
      "  // some drivers (Line 6 Helix) then turn that sound into a sawtooth buzz.",
      "  // With the flag, a device already running at a rate from 44.1 kHz up to",
      "  // the requested one keeps it; the caller reads the rate it got back from",
      "  // getStreamSampleRate(). Runs for both halves of a duplex open, so input",
      "  // and output agree.",
      "  if ( options && ( options->flags & RTAUDIO_KEEP_DEVICE_RATE ) ) {",
      "    ASIOSampleRate runningRate;",
      "    if ( ASIOGetSampleRate( &runningRate ) == ASE_OK ) {",
      "      unsigned int running = (unsigned int) ( runningRate + 0.5 );",
      "      if ( running >= 44100 && running <= sampleRate && ASIOCanSampleRate( runningRate ) == ASE_OK )",
      "        sampleRate = running;",
      "    }",
      "  }",
      "",
      "  // Verify the sample rate is supported.",
      "  result = ASIOCanSampleRate( (ASIOSampleRate) sampleRate );",
      "",
    ].join("\n"),
  },
];

function fail(message) {
  console.error(`build.mjs: ${message}`);
  process.exit(1);
}

function copySources() {
  const version = JSON.parse(readFileSync(join(AUDIFY, "package.json"), "utf8")).version;
  if (version !== AUDIFY_VERSION) {
    fail(`node_modules/audify is ${version}, the patches were written against ${AUDIFY_VERSION}. Check them against the new sources, then update AUDIFY_VERSION.`);
  }
  rmSync(SRC, { recursive: true, force: true });
  mkdirSync(join(SRC, "rtaudio", "include"), { recursive: true });
  mkdirSync(join(SRC, "audify"), { recursive: true });

  const rtaudio = join(AUDIFY, "vendor", "rtaudio");
  for (const f of ["RtAudio.cpp", "RtAudio.h"]) copyFileSync(join(rtaudio, f), join(SRC, "rtaudio", f));
  for (const f of readdirSync(join(rtaudio, "include"))) {
    copyFileSync(join(rtaudio, "include", f), join(SRC, "rtaudio", "include", f));
  }
  for (const f of ["rt_audio.cpp", "rt_audio.h", "rt_audio_converter.cpp", "rt_audio_converter.h"]) {
    copyFileSync(join(AUDIFY, "src", f), join(SRC, "audify", f));
  }
}

function applyPatches() {
  for (const { file, find, replace } of PATCHES) {
    const path = join(SRC, file);
    // The vendored sources are CRLF; match on LF and write LF (cl doesn't mind).
    const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    const count = text.split(find).length - 1;
    if (count !== 1) fail(`patch anchor found ${count} times in ${file} (expected 1)`);
    writeFileSync(path, text.replace(find, replace));
  }
}

function findVcvars() {
  if (process.env.VCVARS) return process.env.VCVARS;
  const vswhere = join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft Visual Studio", "Installer", "vswhere.exe");
  if (!existsSync(vswhere)) fail("vswhere.exe not found — install Visual Studio (Build Tools) with the C++ workload, or set VCVARS to vcvars64.bat");
  const found = spawnSync(vswhere, ["-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"], { encoding: "utf8" });
  const vcvars = join((found.stdout || "").trim(), "VC", "Auxiliary", "Build", "vcvars64.bat");
  if (!existsSync(vcvars)) fail(`no vcvars64.bat at ${vcvars} — set VCVARS to one`);
  return vcvars;
}

function compile() {
  if (!existsSync(join(NAPI, "include", "node_api.h"))) {
    fail(`node-api-headers not found at ${NAPI}: npm i --no-save node-api-headers@1.9.0, or set NAPI_HEADERS`);
  }
  if (!existsSync(join(ADDON_API, "napi.h"))) fail(`node-addon-api not found at ${ADDON_API} (npm install)`);
  mkdirSync(OBJ, { recursive: true });
  mkdirSync(OUT, { recursive: true });

  const sources = [
    join(HERE, "src", "module.cpp"),
    join(SRC, "audify", "rt_audio.cpp"),
    join(SRC, "audify", "rt_audio_converter.cpp"),
    join(SRC, "rtaudio", "RtAudio.cpp"),
    join(SRC, "rtaudio", "include", "asio.cpp"),
    join(SRC, "rtaudio", "include", "asiodrivers.cpp"),
    join(SRC, "rtaudio", "include", "asiolist.cpp"),
    join(SRC, "rtaudio", "include", "iasiothiscallresolver.cpp"),
    // Same "node.exe" → host executable redirect the VST addon uses.
    join(HERE, "..", "vst", "src", "delay_load_hook.cpp"),
  ];
  const q = (p) => `"${p}"`;
  const script = [
    "@echo off",
    `if "%VCToolsInstallDir%"=="" call ${q(findVcvars())} >nul || exit /b 1`,
    `lib /nologo /def:${q(join(NAPI, "def", "node_api.def"))} /out:${q(join(OBJ, "node.lib"))} /machine:x64 || exit /b 1`,
    // /MT: static CRT, so the .node needs no VC++ redistributable. No UNICODE:
    // the ASIO SDK's registry code is written against the ANSI API.
    [
      "cl /nologo /std:c++17 /EHsc /O2 /MT /W1 /MP /LD",
      "/DNDEBUG /DWIN32 /D_WINDOWS /D_CRT_SECURE_NO_WARNINGS /D_SILENCE_ALL_CXX17_DEPRECATION_WARNINGS",
      "/D__WINDOWS_ASIO__ /D__WINDOWS_WASAPI__ /D__WINDOWS_DS__",
      "/DNAPI_VERSION=8 /DNODE_GYP_MODULE_NAME=audify",
      `/I${q(join(SRC, "rtaudio"))} /I${q(join(SRC, "rtaudio", "include"))} /I${q(join(SRC, "audify"))}`,
      `/I${q(ADDON_API)} /I${q(join(NAPI, "include"))}`,
      // Doubled: a single trailing backslash would escape the closing quote.
      `/Fo${q(OBJ + "\\\\")} /Fe${q(join(OUT, "audify.node"))}`,
      ...sources.map(q),
      `/link /DLL /DELAYLOAD:node.exe ${q(join(OBJ, "node.lib"))} delayimp.lib`,
      "ole32.lib winmm.lib ksuser.lib mfplat.lib mfuuid.lib wmcodecdspuuid.lib dsound.lib user32.lib advapi32.lib || exit /b 1",
    ].join(" "),
  ].join("\r\n");
  const cmd = join(BUILD, "compile.cmd");
  writeFileSync(cmd, script + "\r\n");
  const run = spawnSync("cmd.exe", ["/d", "/c", cmd], { stdio: "inherit" });
  if (run.status !== 0) fail("compile failed");
  for (const f of ["audify.exp", "audify.lib"]) rmSync(join(OUT, f), { force: true });
}

/** Loads the result in this very Node: the cheapest proof it links and exports RtAudio. */
function smokeTest() {
  const native = createRequire(import.meta.url)(join(OUT, "audify.node"));
  if (typeof native.RtAudio !== "function") fail("built addon does not export RtAudio");
  console.log(`Built ${join(OUT, "audify.node")}`);
}

if (process.platform !== "win32") fail("Windows only — the patch is ASIO's; other platforms use stock audify");
copySources();
applyPatches();
compile();
smokeTest();
