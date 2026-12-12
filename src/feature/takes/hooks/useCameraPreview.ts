import { useEffect, useState } from "react";

import { openCamera } from "../services/cameraStream";

interface CameraPreview {
  stream: MediaStream | null;
  failed: boolean;
}

interface Opened extends CameraPreview {
  cameraId: string;
}

/**
 * The chosen camera, open for as long as the Record window shows its picture.
 * Closed when it is hidden, when another camera is chosen, and before a take
 * or a measurement opens the camera for itself.
 */
export function useCameraPreview(cameraId: string | null, enabled: boolean): CameraPreview {
  const [opened, setOpened] = useState<Opened | null>(null);

  useEffect(() => {
    if (!enabled || !cameraId) return undefined;
    let cancelled = false;
    let stream: MediaStream | null = null;
    openCamera(cameraId)
      .then((next) => {
        if (cancelled) {
          next.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = next;
        setOpened({ cameraId, stream: next, failed: false });
      })
      .catch(() => {
        if (!cancelled) setOpened({ cameraId, stream: null, failed: true });
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraId, enabled]);

  // What was opened for another camera, or closed since, is not this preview.
  if (!enabled || !opened || opened.cameraId !== cameraId) return { stream: null, failed: false };
  return { stream: opened.stream?.active ? opened.stream : null, failed: opened.failed };
}
