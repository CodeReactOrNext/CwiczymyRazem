/**
 * The one take that can be running, and the only thing that starts or ends it.
 *
 * Kept outside React: a take belongs to the session on screen rather than to
 * whichever button happens to be mounted, and ending it has to work from an
 * unmount as well as from a click.
 */
import type { TakeFailure } from "../store/takeStore";
import { chosenCameraSync, useTakeStore } from "../store/takeStore";
import type { RunningTake } from "./audioTake";
import { startAudioTake } from "./audioTake";
import { cameraModeOf, openCamera, sameCameraMode } from "./cameraStream";
import type { VideoTakeCamera } from "./videoTake";
import { NoBoardError, startVideoTake } from "./videoTake";

let running: RunningTake | null = null;
/** A stop that arrived while the take was still starting: `true` keeps it, "discard" does not. */
let stopWhenStarted: boolean | "discard" = false;

export function isTakeRecordingAvailable(): boolean {
  return typeof window !== "undefined" && !!window.takes?.isAvailable;
}

/** Ends the running take and saves it — or throws it away. */
export async function stopTake(discard = false): Promise<void> {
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

/**
 * The chosen camera, opened, with the delay it was measured at — or null when
 * the take is filmed without one. Throws when its measurement is missing or
 * was taken in another mode (another resolution or frame rate is another delay).
 */
async function openChosenCamera(): Promise<VideoTakeCamera | null> {
  const store = useTakeStore.getState();
  if (store.mode !== "video" || !store.cameraId) return null;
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
  return { stream, delayMs: sync.delayMs, layout: store.layout };
}

/** Starts a take in the mode the player has chosen. Does nothing while one is running. */
export async function startTake(title: string): Promise<void> {
  const store = useTakeStore.getState();
  if (store.status !== "idle" || !isTakeRecordingAvailable()) return;
  const { mode, split, trimMs } = store;
  stopWhenStarted = false;
  store.setLive({
    status: "starting",
    activeMode: mode,
    activeCamera: mode === "video" && !!store.cameraId,
    failure: null,
    lastSaved: null,
    guitar: null,
  });

  try {
    const take =
      mode === "video"
        ? await startVideoTake({ title, split, guitarTrimMs: trimMs, camera: await openChosenCamera() })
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
      failure:
        error instanceof CameraTakeError ? error.failure : error instanceof NoBoardError ? "no_board" : "failed",
    });
  }
}
