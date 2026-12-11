/**
 * The player's webcam, for camera takes and for measuring how late it runs.
 *
 * Asked for at 60 fps first, and at the best resolution that still allows it;
 * a camera that cannot do 60 gets what it can. The mode it ends up in matters:
 * a camera's delay depends on it, so a measurement is only good for the mode
 * it was taken in (see takeStore's cameraSync).
 */

export interface CameraInfo {
  deviceId: string;
  label: string;
}

export interface CameraMode {
  width: number;
  height: number;
  fps: number;
}

/** What a camera take is filmed at. */
export const CAMERA_FPS = 60;
/** Below this a camera asked for 60 is not doing 60, and is opened at whatever it can. */
const CAMERA_MIN_FPS = 50;

/** The cameras on this computer. Their names only show once a camera has been opened, so one is, briefly, if need be. */
export async function listCameras(): Promise<CameraInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const read = async () =>
    (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput");
  let devices = await read();
  if (devices.length > 0 && devices.some((device) => !device.label)) {
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((track) => track.stop());
      devices = await read();
    } catch {
      // No access: the cameras are still listed, under numbers.
    }
  }
  return devices.map((device, index) => ({
    deviceId: device.deviceId,
    label: device.label || `Camera ${index + 1}`,
  }));
}

function constraints(deviceId: string | null, strictFps: boolean): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: strictFps ? { ideal: CAMERA_FPS, min: CAMERA_MIN_FPS } : { ideal: CAMERA_FPS },
    },
  };
}

export async function openCamera(deviceId: string | null): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("No camera access here");
  try {
    return await navigator.mediaDevices.getUserMedia(constraints(deviceId, true));
  } catch (error) {
    // Only a camera that cannot do 60 is retried; one that is busy or missing fails as it is.
    if (!(error instanceof DOMException) || error.name !== "OverconstrainedError") throw error;
    return navigator.mediaDevices.getUserMedia(constraints(deviceId, false));
  }
}

export function cameraModeOf(stream: MediaStream): CameraMode {
  const settings = stream.getVideoTracks()[0]?.getSettings() ?? {};
  return {
    width: settings.width ?? 0,
    height: settings.height ?? 0,
    fps: Math.round(settings.frameRate ?? 0),
  };
}

export function sameCameraMode(a: CameraMode, b: CameraMode): boolean {
  return a.width === b.width && a.height === b.height && a.fps === b.fps;
}

/**
 * When a frame of a playing video arrived, on the wall clock (Date.now()),
 * from what requestVideoFrameCallback says of it. A camera's own capture time
 * when the browser has one, otherwise the moment the frame was handed over.
 * Measuring and recording both read frames through this, so whichever it is,
 * it is the same both times.
 */
export function frameWallMs(now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadata): number {
  const perfMs = metadata.captureTime ?? metadata.presentationTime ?? now;
  return Date.now() - (performance.now() - perfMs);
}
