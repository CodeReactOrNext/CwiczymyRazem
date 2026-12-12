/**
 * The one take that can be running, and the only thing that starts or ends it.
 *
 * Kept outside React: a take belongs to the session on screen rather than to
 * whichever button happens to be mounted, and ending it has to work from an
 * unmount as well as from a click.
 */
import type { TakeFailure } from "../store/takeStore";
import { chosenCameraFraming, chosenCameraSync, filmsCamera, useTakeStore } from "../store/takeStore";
import type { RunningTake } from "./audioTake";
import { startAudioTake } from "./audioTake";
import { cameraModeOf, openCamera, sameCameraMode } from "./cameraStream";
import type { VideoTakeCamera } from "./videoTake";
import { NoBoardError, startVideoTake } from "./videoTake";

/** How long Start counts down before the take begins: time to get the guitar back in hand. */
export const TAKE_COUNTDOWN_MS = 3000;

let running: RunningTake | null = null;
/** A stop that arrived while the take was still starting: `true` keeps it, "discard" does not. */
let stopWhenStarted: boolean | "discard" = false;
/** Ends the countdown early; `false` calls the take off. */
let endCountdown: ((go: boolean) => void) | null = null;

/** The running video take's picture, as the encoder gets it; null for none or an audio take. */
export function runningTakePicture(): HTMLCanvasElement | null {
  return running?.picture ?? null;
}

export function isTakeRecordingAvailable(): boolean {
  return typeof window !== "undefined" && !!window.takes?.isAvailable;
}

/** Ends the running take and saves it — or throws it away. */
export async function stopTake(discard = false): Promise<void> {
  if (endCountdown) {
    endCountdown(false);
    return;
  }
  const take = running;
  if (!take) {
    if (useTakeStore.getState().status === "starting") stopWhenStarted = discard ? "discard" : true;
    return;
  }
  running = null;
  useTakeStore.getState().setLive({ status: "saving" });
  try {
    const saved = await take.stop(discard);
    useTakeStore.getState().setLive({
      status: "idle",
      activeMode: null,
      activeCamera: false,
      startedAt: null,
      lastSaved: saved,
      // Nothing came back from a take that was meant to be kept: nothing was recorded.
      failure: !saved && !discard ? "failed" : null,
    });
  } catch {
    useTakeStore
      .getState()
      .setLive({ status: "idle", activeMode: null, activeCamera: false, startedAt: null, failure: "failed" });
  }
}

/** Why a camera could not be opened for a take, in the menu's terms. */
class CameraTakeError extends Error {
  readonly failure: TakeFailure;
  constructor(failure: TakeFailure) {
    super(failure);
    this.name = "CameraTakeError";
    this.failure = failure;
  }
}

/** A take that could not start, in the menu's terms. */
function failureOf(error: unknown): TakeFailure {
  if (error instanceof CameraTakeError) return error.failure;
  return error instanceof NoBoardError ? "no_board" : "failed";
}

/**
 * The chosen camera, opened, with the delay it was measured at — or null when
 * the take is filmed without one. Throws when its measurement is missing or
 * was taken in another mode (another resolution or frame rate is another delay).
 */
async function openChosenCamera(): Promise<VideoTakeCamera | null> {
  const store = useTakeStore.getState();
  if (!filmsCamera(store) || !store.cameraId) return null;
  const sync = chosenCameraSync(store);
  if (!sync) throw new CameraTakeError("camera_unmeasured");
  let stream: MediaStream;
  try {
    stream = await openCamera(store.cameraId);
  } catch {
    throw new CameraTakeError("camera_failed");
  }
  if (!sameCameraMode(cameraModeOf(stream), sync)) {
    stream.getTracks().forEach((track) => track.stop());
    throw new CameraTakeError("camera_changed");
  }
  return { stream, delayMs: sync.delayMs, layout: store.layout, framing: chosenCameraFraming(store) };
}

/** Waits out the countdown; resolves false when it was called off. */
function countDown(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    let timer = 0;
    const finish = (go: boolean) => {
      window.clearTimeout(timer);
      endCountdown = null;
      resolve(go);
    };
    timer = window.setTimeout(() => finish(true), ms);
    endCountdown = finish;
  });
}

/**
 * Starts a take in the mode the player has chosen, after a countdown. Does
 * nothing while one is running. The camera opens while the countdown runs, so
 * the take begins when it ends rather than a camera's start-up later.
 */
export async function startTake(title: string, countdownMs = TAKE_COUNTDOWN_MS): Promise<void> {
  const store = useTakeStore.getState();
  if (store.status !== "idle" || !isTakeRecordingAvailable()) return;
  const { mode, split, trimMs } = store;
  stopWhenStarted = false;
  store.setLive({
    status: countdownMs > 0 ? "countdown" : "starting",
    countdownEndsAt: countdownMs > 0 ? Date.now() + countdownMs : null,
    activeMode: mode,
    activeCamera: filmsCamera(store),
    failure: null,
    lastSaved: null,
    guitar: null,
  });

  let cameraFailure: unknown = null;
  const cameraOpening = mode === "video" ? openChosenCamera() : Promise.resolve(null);
  // A camera that cannot be used calls the countdown off: there is nothing to wait for.
  cameraOpening.catch((error: unknown) => {
    cameraFailure = error;
    endCountdown?.(false);
  });

  const go = countdownMs > 0 ? await countDown(countdownMs) : true;
  if (!go) {
    void cameraOpening.then((camera) => camera?.stream.getTracks().forEach((track) => track.stop())).catch(() => {});
    useTakeStore.getState().setLive({
      status: "idle",
      activeMode: null,
      activeCamera: false,
      countdownEndsAt: null,
      failure: cameraFailure ? failureOf(cameraFailure) : null,
    });
    return;
  }
  useTakeStore.getState().setLive({ status: "starting", countdownEndsAt: null });

  try {
    const take =
      mode === "video"
        ? await startVideoTake({ title, split, guitarTrimMs: trimMs, camera: await cameraOpening })
        : await startAudioTake({ title, split, guitarTrimMs: trimMs });
    running = take;
    useTakeStore.getState().setLive({
      status: "recording",
      startedAt: Date.now(),
      guitar: !take.guitar ? "none" : take.guitar.wet ? "amp" : "direct",
    });
    if (stopWhenStarted) {
      const discard = stopWhenStarted === "discard";
      stopWhenStarted = false;
      await stopTake(discard);
    }
  } catch (error) {
    running = null;
    stopWhenStarted = false;
    useTakeStore.getState().setLive({
      status: "idle",
      activeMode: null,
      activeCamera: false,
      startedAt: null,
      failure: failureOf(error),
    });
  }
}

