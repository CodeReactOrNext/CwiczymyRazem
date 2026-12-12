// Electron main process: thin shell around the existing Next.js app + native
// audio IPC. In dev it loads the local Next dev server; in production it loads
// the URL from ELECTRON_START_URL (your hosted deployment) or localhost.
const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  Menu,
  Tray,
  clipboard,
  nativeImage,
  powerSaveBlocker,
  powerMonitor,
  shell,
  dialog,
  Notification,
  net,
  protocol,
} = require("electron");
const path = require("path");
const audioBridge = require("./audioBridge");
const captureDsp = require("./captureDspHost");
const ampSim = require("./ampSim");
const audioEngine = require("./audioEngineHost");
const buildMenu = require("./menu");
const windowState = require("./windowState");
const { createZoom } = require("./zoom");
const toneStore = require("./toneStore");
const vstScanner = require("./vst/vstScanner");
const backingTrackStore = require("./backingTrackStore");
const gpFileStore = require("./gpFileStore");
const courseStore = require("./courseStore");
const tabFolderStore = require("./tabFolderStore");
const courseProtocol = require("./courseProtocol");
const { createTakeRecorder } = require("./takeRecorder");
const { requireMicrophoneAccess } = require("./macPermissions");
const desktopAuth = require("./desktopAuth");

// Course videos are streamed to the window over rq-media:// (courseProtocol.js).
// A scheme gets its privileges once, before the app is ready.
courseProtocol.registerScheme(protocol);

const isDev = !app.isPackaged;
const isMac = process.platform === "darwin";
const START_URL =
  process.env.ELECTRON_START_URL ||
  (isDev ? "http://localhost:3000" : "https://riff.quest");
const APP_ICON = path.join(
  __dirname,
  "..",
  "public",
  "favicon",
  "android-chrome-512x512.png",
);
const RELOAD_RETRY_MS = 2500; // auto-reconnect interval while offline / server starting

// The real-time ASIO/WASAPI callback runs in a dedicated audio process now
// (electron/audioEngineHost.js → audioProcess.js), so it no longer competes
// with this process's event loop at all. These switches still matter for the
// renderer side: Chromium throttles timers/backgrounding for windows that lose
// focus or are occluded, which starves note-detection/UI work (and, before the
// engine moved out, was one of the ways monitoring latency ballooned the moment
// the user alt-tabbed away). Must be set before the app is ready.
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("disable-background-timer-throttling");

// Frameless on Windows/Linux (renderer draws its own title bar + controls);
// on macOS keep the native traffic lights but hide the default title bar,
// so the renderer's title bar just leaves room for them on the left.
const platformWindowChrome = isMac
  ? { titleBarStyle: "hidden", trafficLightPosition: { x: 16, y: 12 } }
  : { frame: false };

app.setName("riff.quest");

let mainWindow = null;
let splashWindow = null;
let retryTimer = null;
let tray = null;
let zoom = null; // page zoom (electron/zoom.js) — created once userData is known
let offlineShown = false; // main window is currently showing electron/offline.html
let keepAwakeId = null; // powerSaveBlocker id while a practice session runs

// Route requested via CLI/jump list before the renderer was ready to receive it.
let pendingRoute = routeFromArgv(process.argv);

/** Extracts "/some/route" from a `--route=/some/route` argument (jump list). */
function routeFromArgv(argv) {
  for (const arg of argv) {
    if (typeof arg === "string" && arg.startsWith("--route=")) {
      const route = arg.slice("--route=".length);
      if (route.startsWith("/")) return route;
    }
  }
  return null;
}

// Quick actions shared by the tray (Windows/Linux) and dock (macOS) menus.
// Routes are pushed through the renderer's Next router (see app:navigate).
const QUICK_NAV = [
  { label: "Dashboard", route: "/dashboard" },
  { label: "My Exercises", route: "/my-exercises" },
  { label: "Practice Log", route: "/practice-log" },
];

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function navigateTo(route) {
  showMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("app:navigate", route);
  }
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 420,
    height: 320,
    frame: false,
    transparent: true, // frameless rounded card — corners drawn in CSS
    resizable: false,
    movable: true,
    show: false, // revealed on ready-to-show so the card never flashes unstyled
    backgroundColor: "#00000000",
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "splashPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splashWindow.loadFile(path.join(__dirname, "splash.html"));
  splashWindow.once("ready-to-show", () => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
  });
  splashWindow.on("closed", () => {
    splashWindow = null;
  });
}

function closeSplash() {
  const win = splashWindow;
  splashWindow = null;
  if (!win || win.isDestroyed()) return;
  // ~200ms opacity fade before closing, so the handoff to the main window
  // doesn't pop.
  let opacity = 1;
  const fade = setInterval(() => {
    opacity -= 0.08;
    if (win.isDestroyed()) {
      clearInterval(fade);
      return;
    }
    if (opacity <= 0) {
      clearInterval(fade);
      win.close();
      return;
    }
    win.setOpacity(opacity);
  }, 16);
}

function setSplashStatus(text) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send("splash:status", text);
  }
}

function createWindow() {
  const savedState = windowState.loadState({ width: 1440, height: 900 });
  mainWindow = new BrowserWindow({
    width: savedState.width,
    height: savedState.height,
    x: savedState.x,
    y: savedState.y,
    minWidth: 900,
    minHeight: 600,
    show: false, // revealed on ready-to-show, once the splash hands off
    backgroundColor: "#09090b", // zinc-950 — matches the app background, no flash

    icon: APP_ICON,
    title: "riff.quest",
    ...platformWindowChrome,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload needs Node `require` for the bridge
      // Chromium's PDF viewer: a course lesson's sheet opens beside the video.
      plugins: true,
    },
  });

  windowState.trackWindow(mainWindow);
  mainWindow.webContents.setBackgroundThrottling(false);
  mainWindow.loadURL(START_URL);
  if (isDev) mainWindow.webContents.openDevTools({ mode: "detach" });

  mainWindow.webContents.on("did-finish-load", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const url = mainWindow.webContents.getURL();
    if (!url.startsWith("http")) return;
    // Chromium forgets zoom between launches — put the saved one back.
    if (zoom) zoom.apply();
    // The real app is up again — offline page (if any) has been replaced.
    offlineShown = false;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    // Deliver a route requested via jump list / CLI before the app was ready.
    if (pendingRoute) {
      mainWindow.webContents.send("app:navigate", pendingRoute);
      pendingRoute = null;
    }
  });

  // window.open / target=_blank → the OS browser, never a second Electron
  // window. Google sign-in included: Google blocks it inside Electron, so it
  // runs in the browser through auth:google-sign-in below.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      new URL(url);
    } catch {
      return { action: "deny" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  // No native context menu: forward right-click params to the renderer, which
  // draws its own design-matched menu (components/ElectronIntegrations) and
  // executes actions back through the edit:* IPC below.
  mainWindow.webContents.on("context-menu", (_event, params) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send("app:context-menu", {
      x: params.x,
      y: params.y,
      isEditable: params.isEditable,
      selectionText: params.selectionText || "",
      linkURL: params.linkURL || "",
      editFlags: {
        canCut: params.editFlags.canCut,
        canCopy: params.editFlags.canCopy,
        canPaste: params.editFlags.canPaste,
        canSelectAll: params.editFlags.canSelectAll,
      },
    });
  });

  // Ctrl+wheel steps through the same levels as the title bar, so its
  // percentage stays true.
  mainWindow.webContents.on("zoom-changed", (_event, direction) => {
    if (!zoom) return;
    if (direction === "in") zoom.zoomIn();
    else zoom.zoomOut();
  });

  mainWindow.once("ready-to-show", () => {
    if (savedState.isMaximized) mainWindow.maximize();
    mainWindow.show();
    closeSplash();
  });

  // Mirror maximize state to the renderer so its custom title bar can swap
  // the maximize/restore icon and stay in sync with OS-level snap/resize.
  mainWindow.on("maximize", () => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send("window:maximized-changed", true);
  });
  mainWindow.on("unmaximize", () => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send("window:maximized-changed", false);
  });

  // Server unreachable (offline, dev server still starting, deploy hiccup):
  // show the styled offline page and keep retrying in the background instead
  // of leaving the user on Electron's default "can't reach this page".
  mainWindow.webContents.on(
    "did-fail-load",
    (_event, errorCode, _errorDescription, _validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      if (errorCode === -3) return; // ERR_ABORTED — usually just a redirect/navigation
      if (!mainWindow || mainWindow.isDestroyed()) return;
      setSplashStatus("Can't connect to the app — retrying…");
      if (!offlineShown) {
        offlineShown = true;
        mainWindow.loadFile(path.join(__dirname, "offline.html"));
      }
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed())
          mainWindow.loadURL(START_URL);
      }, RELOAD_RETRY_MS);
    },
  );

  mainWindow.on("closed", () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    offlineShown = false;
    stopKeepAwake();
    // A take the window was recording keeps what it has (its sources are no
    // longer coming) rather than being lost with the window.
    if (takeRecorder && takeRecorder.isActive()) {
      finishTake({}).catch((err) => console.warn("[takes] could not save the take:", err && err.message));
    }
    captureDsp.stop();
    audioBridge.stop();
    ampSim.stop();
    mainWindow = null;
  });
}

// ── Native audio IPC ─────────────────────────────────────────────────────────
ipcMain.handle("native-audio:list-devices", () => audioBridge.listDevices());

/** Frames in the capture message that last arrived from the audio process. */
let captureMessageFrames = 0;

function sendToWindow(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args);
}

ipcMain.handle("native-audio:start", async (_e, opts) => {
  // macOS gates this; on Windows/Linux it resolves immediately. Must come
  // before the stream is opened — an unauthorized stream on macOS opens
  // "successfully" and delivers silence (see macPermissions.js).
  await requireMicrophoneAccess(mainWindow);
  const { dsp, ...streamOpts } = opts || {};
  captureDsp.stop();
  const info = await audioBridge.start(streamOpts, (buf) => {
    captureMessageFrames = buf.length >> 2;
    // The detectors run here when the renderer asked for it and this shell
    // ships the ones it was built with (captureDspHost.js): the block stops in
    // this process and the renderer gets the readings instead.
    if (captureDsp.push(buf)) return;
    // Otherwise forward each captured block to the renderer, where
    // useNativeAudioAnalyzer.ts does the windowing + aubio DSP itself. Buffer
    // is structured-cloned into a Uint8Array on the
    // other side. sentAt lets the renderer measure how long that hand-off
    // (IPC delivery + however busy the renderer's own event loop is right now)
    // actually took — main and renderer share the same OS clock, so Date.now()
    // is directly comparable across the two processes with no skew to correct
    // for. Without this, note-matching's latency compensation only accounted
    // for hardware capture + the analysis window and silently under-counted
    // this hop, making detected notes read as later than the compensation
    // assumed — worse whenever the renderer is busy (3D note highway, React).
    sendToWindow("native-audio:frame", buf, Date.now());
  });
  if (!dsp || !info) return info;
  const engaged = await captureDsp.start({
    hash: dsp.hash,
    sampleRate: info.sampleRate,
    blockFrames: info.frameSize,
    settings: dsp,
    // sentAt, as for the blocks: the renderer measures the same hand-off from it.
    onMessage: (readings) => sendToWindow("native-audio:dsp", { ...readings, messageFrames: captureMessageFrames }, Date.now()),
    // The blocks go to the renderer again from here on; it is told to take over.
    onLost: () => sendToWindow("native-audio:dsp", { type: "lost" }, Date.now()),
  });
  return engaged ? { ...info, dsp: true } : info;
});

// The renderer takes the detection back (its readings never arrived): the
// blocks go to it again from the next one on.
ipcMain.handle("native-audio:stop-dsp", () => {
  captureDsp.stop();
  return true;
});

ipcMain.handle("native-audio:configure-dsp", (_e, patch) => {
  captureDsp.configure(patch);
  return true;
});

ipcMain.handle("native-audio:stop", async () => {
  captureDsp.stop();
  await audioBridge.stop();
  return true;
});
ipcMain.handle("native-audio:status", () => audioBridge.getStatus());

// ── App sound bridge (electron/appAudioMixer.js) ─────────────────────────────
// The page's sound played through the native ASIO stream, for drivers that hold
// the outputs too (ASIO4ALL). Each page AudioContext sends one MessagePort; it
// goes straight on to the audio process, so the PCM itself never passes here.
ipcMain.on("app-audio:port", (e) => {
  if (!mainWindow || e.sender !== mainWindow.webContents) return;
  const port = e.ports && e.ports[0];
  if (port) audioEngine.attachAppAudioPort(port);
});
ipcMain.handle("app-audio:set-mode", (_e, mode) => audioEngine.setAppAudioMode(mode));
ipcMain.handle("app-audio:status", () => audioEngine.getAppAudioStatus());
audioEngine.onAppAudio((status) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("app-audio:status", status);
});

// ── Custom title bar IPC (frameless window controls) ─────────────────────────
ipcMain.handle("window:minimize", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle("window:toggle-maximize", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.handle("window:close", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle("window:is-maximized", () =>
  mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMaximized() : false,
);

ipcMain.handle("window:zoom-in", () => (zoom ? zoom.zoomIn() : 1));
ipcMain.handle("window:zoom-out", () => (zoom ? zoom.zoomOut() : 1));
ipcMain.handle("window:zoom-reset", () => (zoom ? zoom.reset() : 1));
ipcMain.handle("window:get-zoom", () => (zoom ? zoom.get() : 1));

// ── Google sign-in in the system browser (electron/desktopAuth.js) ───────────
// Resolves { ok, token, isNewUser } | { ok: false, reason }; the renderer
// finishes with signInWithCustomToken.
ipcMain.handle("auth:google-sign-in", async () => {
  const outcome = await desktopAuth.signInWithGoogle({
    appUrl: START_URL,
    openExternal: (url) => shell.openExternal(url),
  });
  // The player is in the browser now; bring the app back once it is done.
  if (outcome.ok) showMainWindow();
  return outcome;
});

ipcMain.handle("auth:cancel-google-sign-in", () => desktopAuth.cancelSignIn());

// ── Desktop integration IPC (offline retry, keep-awake, taskbar progress) ────
ipcMain.handle("app:retry-connect", () => {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(START_URL);
});

function stopKeepAwake() {
  if (keepAwakeId !== null && powerSaveBlocker.isStarted(keepAwakeId)) {
    powerSaveBlocker.stop(keepAwakeId);
  }
  keepAwakeId = null;
}

// Practice session runs → keep the display awake (reading tabs while playing
// guitar means long stretches without any keyboard/mouse input).
ipcMain.handle("power:set-keep-awake", (_e, enabled) => {
  if (enabled) {
    if (keepAwakeId === null || !powerSaveBlocker.isStarted(keepAwakeId)) {
      keepAwakeId = powerSaveBlocker.start("prevent-display-sleep");
    }
  } else {
    stopKeepAwake();
  }
  return keepAwakeId !== null;
});

// Session progress mirrored onto the taskbar icon; null/invalid clears it.
ipcMain.handle("app:set-progress", (_e, value) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const fraction =
    typeof value === "number" && Number.isFinite(value) && value >= 0
      ? Math.min(value, 1)
      : -1;
  mainWindow.setProgressBar(fraction);
});

// ── Context menu edit IPC (renderer-drawn menu → native edit semantics) ──────
const EDIT_COMMANDS = new Set(["cut", "copy", "paste", "selectAll"]);

ipcMain.handle("edit:command", (_e, command) => {
  if (!EDIT_COMMANDS.has(command)) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents[command]();
});

ipcMain.handle("edit:copy-text", (_e, text) => {
  if (typeof text === "string" && text) clipboard.writeText(text);
});

// ── Amp simulator IPC (duplex monitoring with effect chain) ──────────────────
ipcMain.handle("amp:list-devices", () => audioBridge.listDevices());
// The amp sim captures the same guitar input, so it needs the same consent.
ipcMain.handle("amp:start", async (_e, opts) => {
  await requireMicrophoneAccess(mainWindow);
  return ampSim.start(opts || {});
});
ipcMain.handle("amp:set-params", (_e, params) =>
  ampSim.setParams(params || {}),
);
ipcMain.handle("amp:stop", async () => {
  await ampSim.stop();
  return true;
});
ipcMain.handle("amp:status", () => ampSim.getStatus());
// Live stream health (underruns, dropped blocks, DSP load) — see
// nativeAudioEngine.getDiagnostics. Lets the Tone Studio show real numbers
// next to the latency estimate, so a "it crackles at 128" report can come
// with counts instead of impressions.
ipcMain.handle("amp:diagnostics", () => ampSim.getDiagnostics());

// A heavy DSP chain (typically a NAM model too big for the current buffer
// size) or a stall can leave the output queue behind real time —
// nativeAudioEngine.js self-recovers by dropping the backlog, but that's a
// console.warn nobody but a dev sees. Forward it to the renderer so a real
// client gets an actual explanation instead of just an unexplained click and
// a moment of "why did that glitch".
audioEngine.onOverload((info) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("amp:overload", info);
  }
});

// Input/output peak levels while the amp runs (~20/s) — drives the level meter
// in the in-session amp popover. See nativeAudioEngine.js accumulateMeter.
audioEngine.onMeter((levels) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("amp:meter", levels);
  }
});

// Surfaces stream-loss/recovery (device disconnected, driver reset from its own
// control panel, hot-plug, the audio process dying) and device-list changes — see
// nativeAudioEngine.js's scheduleRecovery/health poll for why the renderer can't
// just infer this from a silently-stopped frame flow.
audioEngine.onConnectionIssue((info) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("native-audio:connection-issue", info);
  }
});
audioEngine.onDevicesChanged(() => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("native-audio:devices-changed");
  }
});

// A USB audio interface commonly comes back from system sleep in a state RtAudio
// doesn't notice on its own — force a clean reconnect rather than leaving a
// practice session silently dead until the user restarts it themselves.
powerMonitor.on("resume", () => {
  audioEngine.recoverAfterResume();
});

// ── Tone Studio IPC (local preset + cabinet-IR persistence) ──────────────────
ipcMain.handle("tone:list-presets", () => toneStore.listPresets());
ipcMain.handle("tone:save-preset", (_e, preset) => toneStore.savePreset(preset));
ipcMain.handle("tone:delete-preset", (_e, id) => toneStore.deletePreset(id));
ipcMain.handle("tone:list-irs", () => toneStore.listIRs());
ipcMain.handle("tone:delete-ir", (_e, id) => toneStore.deleteIR(id));
ipcMain.handle("tone:import-ir", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select IR file (WAV)",
    filters: [{ name: "WAV", extensions: ["wav"] }],
    properties: ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return toneStore.importIR(result.filePaths[0]);
});
ipcMain.handle("tone:list-nam-models", () => toneStore.listNamModels());
ipcMain.handle("tone:delete-nam-model", (_e, id) => toneStore.deleteNamModel(id));
ipcMain.handle("tone:import-nam-model", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select NAM model file (.nam)",
    filters: [{ name: "NAM", extensions: ["nam"] }],
    properties: ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return toneStore.importNamModel(result.filePaths[0]);
});

// ── VST plugins IPC (library here, the rack in the engine) ────────────────────
// The library (what's installed) lives in the main process: scanning loads every
// plugin file, so it runs in throwaway processes (electron/vst/vstScanner.js).
// The rack (what the player plays through) lives in the audio engine process
// next to AmpChain (electron/vst/vstRack.js).
ipcMain.handle("vst:list-plugins", () => vstScanner.listPlugins());
ipcMain.handle("vst:scan", () => vstScanner.scan());
ipcMain.handle("vst:add-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Add a VST3 plugin",
    filters: [{ name: "VST3 plugin", extensions: ["vst3"] }],
    // A macOS .vst3 is a bundle folder, which the picker only lets you choose
    // as a folder (addFile rejects anything that isn't a .vst3).
    properties: process.platform === "darwin" ? ["openFile", "openDirectory"] : ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return vstScanner.addFile(result.filePaths[0]);
});
ipcMain.handle("vst:add-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Add a folder with VST3 plugins",
    properties: ["openDirectory"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return vstScanner.addFolder(result.filePaths[0]);
});
ipcMain.handle("vst:remove-source", (_e, sourcePath) => vstScanner.removeSource(String(sourcePath || "")));
ipcMain.handle("vst:rack-get", () => audioEngine.rackCall("rackGet"));
ipcMain.handle("vst:rack-add", (_e, pluginId, index) => audioEngine.rackCall("rackAdd", pluginId, index));
ipcMain.handle("vst:rack-remove", (_e, slotId) => audioEngine.rackCall("rackRemove", slotId));
ipcMain.handle("vst:rack-move", (_e, slotId, toIndex) => audioEngine.rackCall("rackMove", slotId, toIndex));
ipcMain.handle("vst:rack-bypass", (_e, slotId, bypass) => audioEngine.rackCall("rackSetBypass", slotId, bypass));
ipcMain.handle("vst:open-editor", (_e, slotId) => audioEngine.rackCall("rackOpenEditor", slotId));
ipcMain.handle("vst:close-editor", (_e, slotId) => audioEngine.rackCall("rackCloseEditor", slotId));

vstScanner.onProgress((progress) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("vst:scan-progress", progress);
  }
});
audioEngine.onVstEvent((event) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("vst:event", event);
  }
});

// ── Backing tracks IPC (local audio library + per-song sync settings) ────────
// Desktop-only on purpose: the audio files live on this machine. The renderer
// asks for raw bytes and wraps them in a Blob, because the window is served from
// a remote origin and cannot load a file:// URL.
ipcMain.handle("backing:list-tracks", () => backingTrackStore.listTracks());
ipcMain.handle("backing:import-track", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select backing track files",
    filters: [{ name: "Audio", extensions: backingTrackStore.SUPPORTED_EXTENSIONS }],
    // Stems of one song (backing, guitar, vocals) are picked together.
    properties: ["openFile", "multiSelections"],
  });
  if (result.canceled || result.filePaths.length === 0) return [];

  // One bad file among several must not lose the good ones, so failures are
  // reported per file rather than rejecting the whole import.
  return result.filePaths.map((filePath) => {
    try {
      return { ok: true, track: backingTrackStore.importTrack(filePath) };
    } catch (error) {
      return { ok: false, fileName: path.basename(filePath), message: error.message };
    }
  });
});
// Dropping files onto the alignment screen hands over paths rather than going
// through the picker, so the import itself is shared and only the source of the
// paths differs.
ipcMain.handle("backing:import-paths", (_e, filePaths) =>
  (Array.isArray(filePaths) ? filePaths : [])
    .filter((filePath) => typeof filePath === "string" && filePath.length > 0)
    .map((filePath) => {
      try {
        return { ok: true, track: backingTrackStore.importTrack(filePath) };
      } catch (error) {
        return { ok: false, fileName: path.basename(filePath), message: error.message };
      }
    }),
);
ipcMain.handle("backing:delete-track", (_e, id) => backingTrackStore.deleteTrack(id));
ipcMain.handle("backing:read-track", (_e, id) => backingTrackStore.readTrack(id));
ipcMain.handle("backing:get-assignment", (_e, songId) => backingTrackStore.getAssignment(songId));
ipcMain.handle("backing:save-assignment", (_e, songId, patch) =>
  backingTrackStore.saveAssignment(songId, patch),
);
ipcMain.handle("backing:clear-assignment", (_e, songId) => backingTrackStore.clearAssignment(songId));

// ── Takes: recording the player's own playing (takeRecorder.js) ─────────────
// The guitar comes from the audio engine, the backing and the video from the
// window. An audio take's sources are written down here and put together when
// it ends; a video take's guitar is passed on to the window, which mixes it
// into the file its encoder writes.
let takeRecorder = null;
function takes() {
  if (!takeRecorder) {
    takeRecorder = createTakeRecorder({
      settingsPath: path.join(app.getPath("userData"), "takes.json"),
      tempDir: path.join(app.getPath("userData"), "takes-tmp"),
      defaultFolder: path.join(app.getPath("music"), "riff.quest"),
    });
  }
  return takeRecorder;
}

/** Ends whatever take is running and keeps what it recorded. */
async function finishTake(opts) {
  await audioEngine.takeStop();
  return takes().finish(opts);
}

ipcMain.handle("takes:start", async (_e, opts) => {
  const recorder = takes();
  if (recorder.isActive()) await finishTake({ discard: true });
  const started = recorder.begin(opts);
  let guitar = null;
  try {
    guitar = await audioEngine.takeStart((chunk) => {
      // chunk.app: the page's own sound while the app sound bridge carries it.
      if (started.mode === "video") sendToWindow("takes:guitar", chunk.pcm, chunk.sampleRate, chunk.endWallMs, chunk.app);
      else recorder.pushGuitar(chunk);
    });
  } catch (err) {
    // No engine, no guitar — the take still records what the page plays.
    console.warn("[takes] guitar is not being recorded:", err && err.message);
  }
  recorder.setGuitarSource(guitar);
  return { ...started, guitar };
});
ipcMain.on("takes:backing", (_e, bytes) => {
  if (takeRecorder) takeRecorder.pushBacking(bytes);
});
ipcMain.on("takes:video", (_e, bytes) => {
  if (takeRecorder) takeRecorder.pushVideo(bytes);
});
ipcMain.handle("takes:finish", (_e, opts) => finishTake(opts || {}));
ipcMain.handle("takes:list", () => takes().list());
ipcMain.handle("takes:get-folder", () => takes().getFolder());
ipcMain.handle("takes:choose-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose where recordings are saved",
    defaultPath: takes().ensureFolder(),
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return takes().setFolder(result.filePaths[0]);
});
ipcMain.handle("takes:open-folder", async () => {
  await shell.openPath(takes().ensureFolder());
  return true;
});
ipcMain.handle("takes:reveal", (_e, fileName) => {
  const filePath = takes().resolveFile(fileName);
  if (filePath) shell.showItemInFolder(filePath);
  return !!filePath;
});
ipcMain.handle("takes:open", async (_e, fileName) => {
  const filePath = takes().resolveFile(fileName);
  if (filePath) await shell.openPath(filePath);
  return !!filePath;
});
// To the recycle bin rather than gone: a take cannot be played again.
ipcMain.handle("takes:delete", async (_e, takeId) => {
  for (const filePath of takes().filesOf(takeId)) {
    try { await shell.trashItem(filePath); } catch { /* in use or already gone */ }
  }
  return takes().list();
});

// ── Guitar Pro library (local, no size/count cap — see gpFileStore.js) ───────
ipcMain.handle("gp:list-files", () => gpFileStore.listFiles());
ipcMain.handle("gp:save-file", (_e, name, data, folderId) => gpFileStore.saveFile(name, data, folderId));
ipcMain.handle("gp:read-file", (_e, id) => gpFileStore.readFile(id));
ipcMain.handle("gp:move-file", (_e, id, folderId) => gpFileStore.moveFile(id, folderId));
ipcMain.handle("gp:delete-file", (_e, id) => gpFileStore.deleteFile(id));

// ── Courses (folders of lessons on this computer — see courseStore.js) ───────
// Nothing here copies or uploads a file: a course is its folder plus an index.
ipcMain.handle("courses:pick-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select a course folder",
    properties: ["openDirectory"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return courseStore.scanFolder(result.filePaths[0]);
});
ipcMain.handle("courses:scan-path", (_e, folderPath) => courseStore.scanFolder(folderPath));
ipcMain.handle("courses:add-scanned", (_e, scanId, choices) => courseStore.addScanned(scanId, choices));
ipcMain.handle("courses:list", () => courseStore.listCourses());
ipcMain.handle("courses:get", (_e, id) => courseStore.getCourse(id));
ipcMain.handle("courses:rescan", (_e, id) => courseStore.rescanCourse(id));
ipcMain.handle("courses:save-progress", (_e, id, lessonId, patch) =>
  courseStore.saveProgress(id, lessonId, patch),
);
ipcMain.handle("courses:set-duration", (_e, id, lessonId, seconds) =>
  courseStore.setDuration(id, lessonId, seconds),
);
ipcMain.handle("courses:update", (_e, id, patch) => courseStore.updateCourse(id, patch));
ipcMain.handle("courses:remove", (_e, id) => courseStore.removeCourse(id));
ipcMain.handle("courses:read-file", (_e, id, fileId) => courseStore.readFile(id, fileId));
ipcMain.handle("courses:show-folder", async (_e, id) => {
  const rootPath = courseStore.rootPathOf(id);
  if (!rootPath) return false;
  await shell.openPath(rootPath);
  return true;
});
// A lesson Chromium can't decode (.avi, .wmv) plays in the system's own player.
ipcMain.handle("courses:open-file", async (_e, id, fileId) => {
  const filePath = courseStore.resolveFile(id, fileId);
  if (!filePath) return false;
  await shell.openPath(filePath);
  return true;
});

// ── Tab folders (Guitar Pro folders on this computer — see tabFolderStore.js) ─
// Read in place: linking a folder copies nothing, and the page names tabs by id.
ipcMain.handle("tab-folders:pick-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select a folder of tabs",
    properties: ["openDirectory"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return tabFolderStore.scanFolder(result.filePaths[0]);
});
ipcMain.handle("tab-folders:add-scanned", (_e, scanId) => tabFolderStore.addScanned(scanId));
ipcMain.handle("tab-folders:list", () => tabFolderStore.listAll());
ipcMain.handle("tab-folders:remove", (_e, id) => tabFolderStore.removeFolder(id));
ipcMain.handle("tab-folders:find-file", (_e, fileId) => tabFolderStore.findFile(fileId));
ipcMain.handle("tab-folders:read-file", (_e, fileId) => tabFolderStore.readFile(fileId));
// "Open in Guitar Pro": the system's own app for the file, to edit it there.
ipcMain.handle("tab-folders:open-file", async (_e, fileId) => {
  const filePath = tabFolderStore.resolveFile(fileId);
  if (!filePath) return false;
  return (await shell.openPath(filePath)) === "";
});
ipcMain.handle("tab-folders:show-file", (_e, fileId) => {
  const filePath = tabFolderStore.resolveFile(fileId);
  if (!filePath) return false;
  shell.showItemInFolder(filePath);
  return true;
});
ipcMain.handle("tab-folders:show-folder", async (_e, id) => {
  const rootPath = tabFolderStore.rootPathOf(id);
  if (!rootPath) return false;
  return (await shell.openPath(rootPath)) === "";
});

// ── Tray / dock integration ──────────────────────────────────────────────────
function createTray() {
  const faviconDir = path.join(__dirname, "..", "public", "favicon");
  // Windows tray wants an .ico; elsewhere a small PNG scales cleanly.
  const trayIcon =
    process.platform === "win32"
      ? path.join(faviconDir, "favicon.ico")
      : nativeImage
          .createFromPath(path.join(faviconDir, "favicon-32x32.png"))
          .resize({ width: 16, height: 16 });

  tray = new Tray(trayIcon);
  tray.setToolTip("riff.quest");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open riff.quest", click: () => showMainWindow() },
      { type: "separator" },
      ...QUICK_NAV.map(({ label, route }) => ({
        label,
        click: () => navigateTo(route),
      })),
      { type: "separator" },
      // The only menu Windows/Linux users can see — the window is frameless.
      {
        label: "Check for Updates…",
        click: () => {
          if (updater) updater.checkInteractive();
        },
        enabled: !isDev,
      },
      { label: "Quit", click: () => app.quit() },
    ]),
  );
  tray.on("click", showMainWindow);
  tray.on("double-click", showMainWindow);
}

// ── Auto-update (GitHub Releases, see electron/updater.js) ──────────────────
// Downloads in the background and prompts (OS notification + in-app toast)
// instead of waiting for a real quit: the tray keeps this app alive for weeks,
// and the renderer (loaded fresh from the instantly-redeployed web bundle)
// would drift far ahead of this shell's preload.js. PracticeSession also
// hard-blocks starting a *new* session once an update has sat unapplied too
// long (useUpdateRequiredGate). Every failure ends in a "Download" prompt
// rather than a silent console.error.
let updater = null;

function setupAutoUpdater() {
  // The renderer always asks; in dev (or if the module is missing) it just
  // gets "no update" instead of an unhandled-invoke error.
  ipcMain.handle("app:get-update-status", () => (updater ? updater.getPending() : null));
  ipcMain.handle("app:get-updater-state", () => (updater ? updater.getState() : null));
  ipcMain.handle("app:install-update", () => (updater ? updater.install() : { ok: false, reason: "unavailable" }));
  ipcMain.handle("app:check-for-updates", () => (updater ? updater.check().then(() => updater.getState()) : null));
  ipcMain.handle("app:open-update-download", () => (updater ? updater.openManualDownload() : undefined));

  if (isDev) return; // dev runs from source — nothing to update
  try {
    const { autoUpdater } = require("electron-updater");
    const { createUpdater } = require("./updater");
    updater = createUpdater({
      electron: { app, net, shell, dialog, Notification },
      autoUpdater,
      getMainWindow: () => mainWindow,
    });
  } catch (err) {
    console.error("auto-update unavailable:", err);
    return;
  }
  updater.start();
}

// ── Windows jump list (taskbar right-click → quick actions) ──────────────────
function setupUserTasks() {
  if (process.platform !== "win32") return;
  app.setUserTasks(
    QUICK_NAV.map(({ label, route }) => ({
      program: process.execPath,
      arguments: `--route=${route}`,
      iconPath: process.execPath,
      iconIndex: 0,
      title: label,
      description: label,
    })),
  );
}

// ── App lifecycle ────────────────────────────────────────────────────────────
// Single instance: launching the app again just focuses the existing window.
const isPrimaryInstance = app.requestSingleInstanceLock();

if (!isPrimaryInstance) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    showMainWindow();
    // Jump-list entries launch a second instance with --route=… — turn that
    // into an in-app navigation of the existing window instead.
    const route = routeFromArgv(argv);
    if (route) navigateTo(route);
  });

  app.whenReady().then(() => {
    protocol.handle(courseProtocol.SCHEME, courseProtocol.createHandler(courseStore.resolveFile));
    // Windows: ties notifications/taskbar grouping to the installed shortcut.
    if (process.platform === "win32") app.setAppUserModelId("quest.riff.desktop");
    // Auto-grant mic permission so the web fallback path also works if ever used.
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) =>
      cb(true),
    );

    // Backing-track waveform learning (feature/backingTrack): a YouTube video's
    // audio lives in a cross-origin iframe and cannot be read from the page, so
    // the app listens to what is already playing instead. Answering the request
    // here means the desktop build never shows a share picker, and never has to
    // ask at all — which is what lets listening run with the practice session
    // rather than behind a button. The web build still has to ask, since only
    // the browser can grant this.
    //
    // The frame is both the video and the audio source: capturing our own frame
    // takes the whole page's output, the embedded player included. enableLocalEcho
    // keeps it audible, so listening doesn't silence the thing being listened to.
    //
    // Two things downstream depend on `audio: request.frame` specifically, so
    // narrowing it would break them quietly rather than loudly. The obvious one
    // is the video. The other is tabAudioCapture's latency calibration, which
    // finds its own 15 kHz burst coming back around to work out how far behind
    // the capture runs — that burst is this page's WebAudio output, so it is
    // only in the stream while the frame's own audio is.
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      if (!request.frame) {
        callback({});
        return;
      }
      callback({ video: request.frame, audio: request.frame, enableLocalEcho: true });
    });
    zoom = createZoom({
      getWindow: () => mainWindow,
      filePath: path.join(app.getPath("userData"), "zoom.json"),
    });
    Menu.setApplicationMenu(
      buildMenu({
        isDev,
        shell,
        dialog,
        getMainWindow: () => mainWindow,
        getUpdater: () => updater,
        zoom,
      }),
    );
    // Spawn the audio process now so the first "turn on" only pays the ASIO
    // open, not process start + audify/NAM WASM load on top of it.
    audioEngine.warmUp().catch((err) => {
      console.error("[audio] engine warm-up failed (the next attach retries):", err && err.message);
    });
    createSplashWindow();
    createWindow();
    createTray();
    setupUserTasks();
    setupAutoUpdater();

    // macOS: mirror the quick actions in the dock icon's right-click menu.
    if (isMac && app.dock) {
      app.dock.setMenu(
        Menu.buildFromTemplate(
          QUICK_NAV.map(({ label, route }) => ({
            label,
            click: () => navigateTo(route),
          })),
        ),
      );
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

// The stream lives in a separate process now, so "stop" is a message, not a
// synchronous close — give the audio process a moment to release the ASIO
// driver cleanly (a driver left open by a killed process is the classic cause
// of "device busy" on the next launch) before the app actually exits.
let shuttingDown = false;
app.on("before-quit", (event) => {
  if (shuttingDown) return;
  shuttingDown = true;
  event.preventDefault();
  audioEngine.shutdown().finally(() => app.quit());
});

app.on("window-all-closed", () => {
  audioBridge.stop();
  ampSim.stop();
  if (process.platform !== "darwin") app.quit();
});
