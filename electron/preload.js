// Preload runs in an isolated context with Node access and bridges a minimal,
// safe API to the renderer (the existing Next.js app). The renderer detects
// `window.nativeAudio` to switch from the browser mic path to native capture.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("nativeAudio", {
  isAvailable: true,

  /** List input devices and the active audio API (ASIO / WASAPI / ...). */
  listDevices: () => ipcRenderer.invoke("native-audio:list-devices"),

  /** Open a low-latency input stream. opts: { deviceId, channel?, sampleRate?, frameSize?, dsp? }
   *  Resolves with the negotiated stream info (incl. measured latencyMs).
   *  dsp: { hash, gain, bass, strum } asks the shell to run the note detection
   *  itself (see onDsp); the info then says `dsp: true` if it does. */
  start: (opts) => ipcRenderer.invoke("native-audio:start", opts),

  /** Stop and close the active stream. */
  stop: () => ipcRenderer.invoke("native-audio:stop"),

  /** Current { isOpen, info } status. */
  getStatus: () => ipcRenderer.invoke("native-audio:status"),

  /** Subscribe to captured PCM blocks (FLOAT32 mono). Returns an unsubscribe fn.
   *  The callback receives a Uint8Array view of the raw buffer, and the main
   *  process's Date.now() at the moment it sent this block (for measuring the
   *  actual main→renderer hand-off delay — see native-audio:start in main.js). */
  onFrame: (cb) => {
    const listener = (_event, buf, sentAt) => cb(buf, sentAt);
    ipcRenderer.on("native-audio:frame", listener);
    return () => ipcRenderer.removeListener("native-audio:frame", listener);
  },

  /** Subscribe to the note detection the shell runs itself — asked for with
   *  start({ dsp }) and on when start() resolves with `dsp: true`. The callback
   *  gets one message per analysis window (readings, the window's samples) or
   *  { type: "lost" } when the shell's detectors stopped and the blocks come
   *  through onFrame again; and the main process's Date.now() when it was sent.
   *  Returns an unsubscribe fn. */
  onDsp: (cb) => {
    const listener = (_event, message, sentAt) => cb(message, sentAt);
    ipcRenderer.on("native-audio:dsp", listener);
    return () => ipcRenderer.removeListener("native-audio:dsp", listener);
  },

  /** Hands the detection back to the renderer: blocks come through onFrame again. */
  stopDsp: () => ipcRenderer.invoke("native-audio:stop-dsp"),

  /** Live settings of the shell's detection: { gain?, bass?, strum? }. */
  configureDsp: (patch) => ipcRenderer.invoke("native-audio:configure-dsp", patch),

  /** Fires when the shared stream is lost (device disconnected, driver reset from
   *  its own control panel, system resume) and again as the engine retries/recovers
   *  in the background. Payload: { status: "lost"|"retrying"|"recovered"|"failed",
   *  message?, attempt? }. Returns an unsubscribe fn. */
  onConnectionIssue: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on("native-audio:connection-issue", listener);
    return () => ipcRenderer.removeListener("native-audio:connection-issue", listener);
  },

  /** Fires when the native device list changes (hot-plug) so a picker can refresh
   *  itself instead of only updating on a manual click. Returns an unsubscribe fn. */
  onDevicesChanged: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("native-audio:devices-changed", listener);
    return () => ipcRenderer.removeListener("native-audio:devices-changed", listener);
  },

  /** App sound bridge: play the page's own sound (metronome, tabs, backing
   *  tracks) through the native ASIO stream instead of Windows — for drivers
   *  like ASIO4ALL that hold the outputs too. Takes effect while capture or the
   *  amp has the stream open. mode: "off" | "auto" (on for ASIO4ALL) | "on".
   *  Resolves with the status (see onAppAudioStatus). */
  setAppAudioMode: (mode) => ipcRenderer.invoke("app-audio:set-mode", String(mode)),
  getAppAudioStatus: () => ipcRenderer.invoke("app-audio:status"),
  /** { mode, active, latencyMs, deviceName?, sources } whenever the bridge
   *  starts or stops carrying the page's sound. Returns an unsubscribe fn. */
  onAppAudioStatus: (cb) => {
    const listener = (_event, status) => cb(status);
    ipcRenderer.on("app-audio:status", listener);
    return () => ipcRenderer.removeListener("app-audio:status", listener);
  },
});

// A MessagePort can't cross contextBridge, so the page hands each AudioContext's
// port over with window.postMessage({ type: "rq:app-audio-port" }, origin, [port])
// and it continues from here to the main process (and on to the audio process).
window.addEventListener("message", (e) => {
  // Only the page's own window (not an embedded frame) may hand over a port.
  // Not an origin check: a file:// page reports its message origin as "null".
  if (e.source !== window) return;
  if (!e.data || e.data.type !== "rq:app-audio-port" || !e.ports || e.ports.length !== 1) return;
  ipcRenderer.postMessage("app-audio:port", null, [e.ports[0]]);
});

// Amp simulator: real-time monitoring with a tube-style effect chain.
contextBridge.exposeInMainWorld("nativeAmp", {
  isAvailable: true,
  listDevices: () => ipcRenderer.invoke("amp:list-devices"),
  /** Start monitoring. opts: { deviceId?, channel?, sampleRate?, frameSize?, params? } */
  start: (opts) => ipcRenderer.invoke("amp:start", opts),
  /** Live-update tone params: { drive?, bass?, mid?, treble?, level?, cab?, gate?,
   *  delayEnabled?, delayMs?, delayFeedback?, delayMix?, irId? } (0..1 / bool,
   *  irId: string | null). */
  setParams: (params) => ipcRenderer.invoke("amp:set-params", params),
  stop: () => ipcRenderer.invoke("amp:stop"),
  getStatus: () => ipcRenderer.invoke("amp:status"),
  /** Live stream health counters (underruns, dropped blocks, DSP load) since the
   *  stream was (re)opened, or null when nothing is open. */
  getDiagnostics: () => ipcRenderer.invoke("amp:diagnostics"),
  /** Fires when the DSP chain (usually a NAM model) or a stall left the output
   *  queue far enough behind real time that the engine had to drop the backlog
   *  to recover — a real, audible click just happened, not a hypothetical one.
   *  Payload: { driftMs, namEnabled }. Returns an unsubscribe fn. */
  onOverload: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on("amp:overload", listener);
    return () => ipcRenderer.removeListener("amp:overload", listener);
  },
  /** Peak input/output level of the running amp stream, ~20 readings/s while
   *  monitoring is on. Payload: { inPeak, outPeak } as linear 0..1+ sample peaks
   *  (>= 1 means the converter clipped). Returns an unsubscribe fn. */
  onMeter: (cb) => {
    const listener = (_event, levels) => cb(levels);
    ipcRenderer.on("amp:meter", listener);
    return () => ipcRenderer.removeListener("amp:meter", listener);
  },
  /** Same connection-loss/recovery event as nativeAudio.onConnectionIssue above —
   *  the amp shares the one underlying stream, so it can be affected too. Returns
   *  an unsubscribe fn. */
  onConnectionIssue: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on("native-audio:connection-issue", listener);
    return () => ipcRenderer.removeListener("native-audio:connection-issue", listener);
  },
  /** Same hot-plug event as nativeAudio.onDevicesChanged above. Returns an
   *  unsubscribe fn. */
  onDevicesChanged: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("native-audio:devices-changed", listener);
    return () => ipcRenderer.removeListener("native-audio:devices-changed", listener);
  },
});

// Tone Studio: local preset + cabinet-IR CRUD (config, not the live audio stream —
// that stays on nativeAmp above).
contextBridge.exposeInMainWorld("toneStudio", {
  isAvailable: true,
  listPresets: () => ipcRenderer.invoke("tone:list-presets"),
  savePreset: (preset) => ipcRenderer.invoke("tone:save-preset", preset),
  deletePreset: (id) => ipcRenderer.invoke("tone:delete-preset", id),
  listIRs: () => ipcRenderer.invoke("tone:list-irs"),
  deleteIR: (id) => ipcRenderer.invoke("tone:delete-ir", id),
  /** Opens a native file picker for a .wav IR; resolves null if the user cancels. */
  importIR: () => ipcRenderer.invoke("tone:import-ir"),
  listNamModels: () => ipcRenderer.invoke("tone:list-nam-models"),
  deleteNamModel: (id) => ipcRenderer.invoke("tone:delete-nam-model", id),
  /** Opens a native file picker for a .nam model; resolves null if the user cancels. */
  importNamModel: () => ipcRenderer.invoke("tone:import-nam-model"),
});

// VST3 plugin rack for Tone Studio. Windows x64 and Apple Silicon Macs (see
// electron/vst/vstAddon.js); each plugin's own controls live in its native
// window, opened through here.
contextBridge.exposeInMainWorld("vstHost", {
  isAvailable:
    (process.platform === "win32" && process.arch === "x64") ||
    (process.platform === "darwin" && process.arch === "arm64"),

  // ── Library: what's installed ──
  /** { scannedAt, plugins: [{ id, name, vendor, subCategories, source, sourcePath? }],
   *  failed: [{ name, error }], sources: { folders, files } }. Never scans by itself. */
  listPlugins: () => ipcRenderer.invoke("vst:list-plugins"),
  /** Scan the standard VST3 folders + the player's own; retries earlier failures. */
  scan: () => ipcRenderer.invoke("vst:scan"),
  /** Native picker for one .vst3; resolves the new library, or null if cancelled. */
  addFile: () => ipcRenderer.invoke("vst:add-file"),
  /** Native folder picker; resolves the new library (+ foundInFolder), or null. */
  addFolder: () => ipcRenderer.invoke("vst:add-folder"),
  /** Forget a file/folder the player added (and the plugins it brought). */
  removeSource: (sourcePath) => ipcRenderer.invoke("vst:remove-source", sourcePath),

  // ── Rack: what the guitar plays through. Each call resolves the new rack. ──
  getRack: () => ipcRenderer.invoke("vst:rack-get"),
  addToRack: (pluginId, index) => ipcRenderer.invoke("vst:rack-add", pluginId, index),
  removeFromRack: (slotId) => ipcRenderer.invoke("vst:rack-remove", slotId),
  moveInRack: (slotId, toIndex) => ipcRenderer.invoke("vst:rack-move", slotId, toIndex),
  setBypass: (slotId, bypass) => ipcRenderer.invoke("vst:rack-bypass", slotId, bypass),
  /** Loads the plugin if needed and shows its window (brings it forward if open). */
  openEditor: (slotId) => ipcRenderer.invoke("vst:open-editor", slotId),
  closeEditor: (slotId) => ipcRenderer.invoke("vst:close-editor", slotId),

  /** Rack events: { type: "status", status } | { type: "warning"|"error",
   *  slotId, message } | { type: "engine-exit" }. Returns an unsubscribe fn. */
  onEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("vst:event", listener);
    return () => ipcRenderer.removeListener("vst:event", listener);
  },
  /** Scan progress: { done, total, current }. Returns an unsubscribe fn. */
  onScanProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("vst:scan-progress", listener);
    return () => ipcRenderer.removeListener("vst:scan-progress", listener);
  },
});

// Backing tracks: a local audio library plus the per-song sync settings that line
// a recording up with the Guitar Pro tab (see feature/backingTrack on the
// renderer side). YouTube backing tracks don't come through here — they work on
// the web build too, so their config lives in Firestore instead.
contextBridge.exposeInMainWorld("backingTracks", {
  isAvailable: true,

  listTracks: () => ipcRenderer.invoke("backing:list-tracks"),
  /** Opens a native audio-file picker (multi-select, for stems) and copies every
   *  pick into the app's data folder. Resolves one result per chosen file —
   *  { ok: true, track } or { ok: false, fileName, message } — so one bad file
   *  doesn't lose the rest. Empty array if the user cancels. */
  importTracks: () => ipcRenderer.invoke("backing:import-track"),
  deleteTrack: (id) => ipcRenderer.invoke("backing:delete-track", id),
  /** Imports files the user dropped, by path. Same result shape as the picker. */
  importPaths: (filePaths) => ipcRenderer.invoke("backing:import-paths", filePaths),
  /**
   * Real path of a dropped File.
   *
   * Electron removed the `path` property it used to graft onto File objects;
   * webUtils.getPathForFile is the supported replacement, and it only works from
   * a preload, which is why this crosses the bridge rather than the renderer
   * reading it directly.
   */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  /** Raw bytes of one track — the renderer wraps them in a Blob object URL,
   *  since a page served from https:// cannot load a file:// source. */
  readTrack: (id) => ipcRenderer.invoke("backing:read-track", id),

  /** Which track a song plays, and how it is aligned: { trackId, offsetMs,
   *  sourceBpm, volume, muted }. Null when the song has none. */
  getAssignment: (songId) => ipcRenderer.invoke("backing:get-assignment", songId),
  /** Merge-writes a partial assignment and resolves the stored (clamped) result. */
  saveAssignment: (songId, patch) => ipcRenderer.invoke("backing:save-assignment", songId, patch),
  clearAssignment: (songId) => ipcRenderer.invoke("backing:clear-assignment", songId),
});

// Takes: recordings of the player's own playing, saved as files in a folder on
// this computer (see electron/takeRecorder.js; feature/takes on the renderer
// side). The guitar is recorded by the shell straight from the audio engine;
// the window supplies what the page plays and, for a video, the picture.
contextBridge.exposeInMainWorld("takes", {
  isAvailable: true,

  /** Starts a take. opts: { mode: "audio" | "video", title?, split?, container? }.
   *  Resolves { mode, baseName, folder, guitar } — guitar is { sampleRate, wet,
   *  inputLatencyMs } or null while no audio stream is open. */
  start: (opts) => ipcRenderer.invoke("takes:start", opts),
  /** Audio take: the next piece of the page's own playback — interleaved stereo
   *  FLOAT32 as a Uint8Array. */
  pushBacking: (bytes) => ipcRenderer.send("takes:backing", bytes),
  /** Video take: the next piece of the encoded file, in order. */
  pushVideo: (bytes) => ipcRenderer.send("takes:video", bytes),
  /** Video take: the guitar, for the window to mix in. The callback gets
   *  interleaved stereo FLOAT32 as a Uint8Array, its sample rate, and the
   *  wall-clock moment (Date.now()) its last sample reached the engine — and,
   *  while the app sound bridge carries the page's sound, that sound for the
   *  same frames (same format), or undefined. Returns an unsubscribe fn. */
  onGuitar: (cb) => {
    const listener = (_event, pcm, sampleRate, endWallMs, app) => cb(pcm, sampleRate, endWallMs, app || undefined);
    ipcRenderer.on("takes:guitar", listener);
    return () => ipcRenderer.removeListener("takes:guitar", listener);
  },
  /** Ends the take. opts: { discard?, backingStartMs?, backingSampleRate?,
   *  guitarTrimMs? }. Resolves the saved take, or null when it was discarded or
   *  recorded nothing. */
  finish: (opts) => ipcRenderer.invoke("takes:finish", opts),

  /** [{ id, title, createdAt, kind, durationSec, files: [{ name, role, bytes }] }], newest first. */
  list: () => ipcRenderer.invoke("takes:list"),
  getFolder: () => ipcRenderer.invoke("takes:get-folder"),
  /** Native folder picker; resolves the new folder, or null if cancelled. */
  chooseFolder: () => ipcRenderer.invoke("takes:choose-folder"),
  /** Opens the takes folder in the file manager. */
  openFolder: () => ipcRenderer.invoke("takes:open-folder"),
  /** Shows one file in the file manager. */
  reveal: (fileName) => ipcRenderer.invoke("takes:reveal", fileName),
  /** Opens one file in the system's player. */
  open: (fileName) => ipcRenderer.invoke("takes:open", fileName),
  /** Moves a take's files to the recycle bin; resolves the new list. */
  remove: (takeId) => ipcRenderer.invoke("takes:delete", takeId),
});

// Guitar Pro library kept on this computer instead of Firebase Storage, so the
// web build's 1.5 MB / 50 file caps don't apply (see feature/songs/services/
// userGpFiles.service on the renderer side). Files saved here never sync.
contextBridge.exposeInMainWorld("gpLibrary", {
  isAvailable: true,

  listFiles: () => ipcRenderer.invoke("gp:list-files"),
  /** Stores bytes the renderer already holds; resolves the new file's metadata,
   *  rejects on a non-GP name or an implausibly large file. */
  saveFile: (name, data, folderId) => ipcRenderer.invoke("gp:save-file", name, data, folderId ?? null),
  /** { id, name, data } or null when the file is gone. */
  readFile: (id) => ipcRenderer.invoke("gp:read-file", id),
  moveFile: (id, folderId) => ipcRenderer.invoke("gp:move-file", id, folderId ?? null),
  deleteFile: (id) => ipcRenderer.invoke("gp:delete-file", id),
});

// Tab folders: a folder of Guitar Pro files on this computer, linked to My Shelf
// and read in place (see electron/tabFolderStore.js). The page never gets a
// path: it names tabs by id.
contextBridge.exposeInMainWorld("tabFolders", {
  isAvailable: true,

  /** Native folder picker + a preview of the tabs inside. Null if the player
   *  cancels. Nothing is linked yet. */
  pickFolder: () => ipcRenderer.invoke("tab-folders:pick-folder"),
  /** Links the previewed folder; resolves it as list() shows folders. */
  addScanned: (scanId) => ipcRenderer.invoke("tab-folders:add-scanned", scanId),
  /** Every linked folder, read again, and the tabs in it: { folders, files }. */
  list: () => ipcRenderer.invoke("tab-folders:list"),
  remove: (id) => ipcRenderer.invoke("tab-folders:remove", id),
  /** { id, name } of a linked tab that is there now, or null. */
  findFile: (fileId) => ipcRenderer.invoke("tab-folders:find-file", fileId),
  /** { id, name, data } or null when the tab is gone. */
  readFile: (fileId) => ipcRenderer.invoke("tab-folders:read-file", fileId),
  openFile: (fileId) => ipcRenderer.invoke("tab-folders:open-file", fileId),
  showFile: (fileId) => ipcRenderer.invoke("tab-folders:show-file", fileId),
  showFolder: (id) => ipcRenderer.invoke("tab-folders:show-folder", id),
});

// Courses: folders of lesson videos on this computer (see electron/courseStore.js;
// feature/courses on the renderer side). The page never gets a path: it names
// lessons by id and plays them from rq-media://course/<courseId>/<fileId>.
contextBridge.exposeInMainWorld("courses", {
  isAvailable: true,

  /** Opens a native folder picker and maps what is inside. Resolves the scan
   *  preview, or null if the player cancels. Nothing is saved yet. */
  pickFolder: () => ipcRenderer.invoke("courses:pick-folder"),
  /** Same, for a folder that was dropped onto the window. */
  scanPath: (folderPath) => ipcRenderer.invoke("courses:scan-path", folderPath),
  /** Real path of a dropped folder (see backingTracks.pathForFile). */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  /** Saves the confirmed courses of a scan: [{ index, title, category, categories }]. */
  addScanned: (scanId, choices) => ipcRenderer.invoke("courses:add-scanned", scanId, choices),

  list: () => ipcRenderer.invoke("courses:list"),
  get: (id) => ipcRenderer.invoke("courses:get", id),
  /** Re-reads the folder; lessons that are new come back in `newLessonIds`. */
  rescan: (id) => ipcRenderer.invoke("courses:rescan", id),
  /** { pos, done, addMs, touch }: where the lesson stopped, and practice time since the last save. touch: false leaves "Resume" alone. */
  saveProgress: (id, lessonId, patch) => ipcRenderer.invoke("courses:save-progress", id, lessonId, patch),
  setDuration: (id, lessonId, seconds) => ipcRenderer.invoke("courses:set-duration", id, lessonId, seconds),
  /** { title, categories }: the first category is the main one. */
  update: (id, patch) => ipcRenderer.invoke("courses:update", id, patch),
  /** Forgets the course; its folder is left alone. */
  remove: (id) => ipcRenderer.invoke("courses:remove", id),
  /** { name, data } of a tab or a PDF, or null. Videos are streamed instead. */
  readFile: (id, fileId) => ipcRenderer.invoke("courses:read-file", id, fileId),
  showFolder: (id) => ipcRenderer.invoke("courses:show-folder", id),
  /** Opens a file in the system's default app. */
  openFile: (id, fileId) => ipcRenderer.invoke("courses:open-file", id, fileId),
});

// App-shell integration: design-matched context menu + tray/dock quick actions
// (see components/ElectronIntegrations on the renderer side).
contextBridge.exposeInMainWorld("electronApp", {
  isAvailable: true,

  /** Installed desktop app version (root package.json — same version electron-builder
   *  packages), shown in the sidebar so a stale build is obvious at a glance. */
  appVersion: require("../package.json").version,

  /** Right-click params forwarded from the main process (webContents "context-menu"). */
  onContextMenu: (cb) => {
    const listener = (_event, params) => cb(params);
    ipcRenderer.on("app:context-menu", listener);
    return () => ipcRenderer.removeListener("app:context-menu", listener);
  },

  /** Navigation requests from the tray / dock menu, e.g. "/dashboard". */
  onNavigate: (cb) => {
    const listener = (_event, route) => cb(route);
    ipcRenderer.on("app:navigate", listener);
    return () => ipcRenderer.removeListener("app:navigate", listener);
  },

  /** Run a clipboard/edit command ("cut" | "copy" | "paste" | "selectAll")
   *  on the focused element via webContents — keeps native paste semantics. */
  editCommand: (command) => ipcRenderer.invoke("edit:command", command),

  /** Write arbitrary text (e.g. a right-clicked link URL) to the OS clipboard. */
  copyText: (text) => ipcRenderer.invoke("edit:copy-text", text),

  /** Keep the display awake while a practice session runs (powerSaveBlocker). */
  setKeepAwake: (enabled) => ipcRenderer.invoke("power:set-keep-awake", enabled),

  /** Mirror session progress (0..1) on the taskbar icon; null clears it. */
  setProgress: (value) => ipcRenderer.invoke("app:set-progress", value),

  /** Offline page's "try now" button — reload the app URL immediately. */
  retryConnect: () => ipcRenderer.invoke("app:retry-connect"),

  /** Fires once a downloaded update is ready — install requires a restart.
   *  Returns an unsubscribe fn. */
  onUpdateReady: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on("app:update-ready", listener);
    return () => ipcRenderer.removeListener("app:update-ready", listener);
  },

  /** Quits and installs the already-downloaded update. */
  installUpdate: () => ipcRenderer.invoke("app:install-update"),

  /** Current pending-update snapshot, or null if none is downloaded yet.
   *  Unlike onUpdateReady this can be polled any time (e.g. right before
   *  starting a new practice session) — it doesn't rely on having been
   *  mounted when the update-downloaded event originally fired. */
  getUpdateStatus: () => ipcRenderer.invoke("app:get-update-status"),

  /** Full updater state: { status, currentVersion, version, percent, error,
   *  canAutoInstall, manualDownloadUrl }. Shells before 0.2.0 don't have it —
   *  the renderer treats its absence as "this updater may be broken". */
  getUpdaterState: () => ipcRenderer.invoke("app:get-updater-state"),

  /** Fires on every updater state change. Returns an unsubscribe fn. */
  onUpdaterState: (cb) => {
    const listener = (_event, state) => cb(state);
    ipcRenderer.on("app:updater-state", listener);
    return () => ipcRenderer.removeListener("app:updater-state", listener);
  },

  /** Runs an update check now; resolves the resulting updater state. */
  checkForUpdates: () => ipcRenderer.invoke("app:check-for-updates"),

  /** Opens this platform's installer download for the latest version in the browser. */
  openUpdateDownload: () => ipcRenderer.invoke("app:open-update-download"),

  /** Google sign-in in the system browser — Google refuses it inside Electron.
   *  Resolves { ok: true, token, isNewUser } (a Firebase custom token) or
   *  { ok: false, reason: "cancelled" | "superseded" | "timeout" | "server-error" }. */
  signInWithGoogle: () => ipcRenderer.invoke("auth:google-sign-in"),

  /** Stops waiting for the browser sign-in started above. */
  cancelGoogleSignIn: () => ipcRenderer.invoke("auth:cancel-google-sign-in"),
});

// Frameless window controls: the renderer draws its own title bar (see
// components/ElectronTitleBar) and drives minimize/maximize/close through
// this bridge instead of relying on the (hidden) OS chrome.
contextBridge.exposeInMainWorld("electronWindow", {
  isAvailable: true,
  platform: process.platform,
  minimize: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  isMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  /** Page zoom — each resolves to the new factor (1 = 100%). */
  zoomIn: () => ipcRenderer.invoke("window:zoom-in"),
  zoomOut: () => ipcRenderer.invoke("window:zoom-out"),
  resetZoom: () => ipcRenderer.invoke("window:zoom-reset"),
  getZoom: () => ipcRenderer.invoke("window:get-zoom"),
  /** Fires on every zoom change — title bar, menu shortcut or Ctrl+wheel. */
  onZoomChange: (cb) => {
    const listener = (_event, factor) => cb(factor);
    ipcRenderer.on("window:zoom-changed", listener);
    return () => ipcRenderer.removeListener("window:zoom-changed", listener);
  },
  /** Fires whenever the OS-level maximize state changes (button, snap, double-click, drag). */
  onMaximizedChange: (cb) => {
    const listener = (_event, isMaximized) => cb(isMaximized);
    ipcRenderer.on("window:maximized-changed", listener);
    return () =>
      ipcRenderer.removeListener("window:maximized-changed", listener);
  },
});
