import { useEffect, useState } from "react";
import type { AppAudioStatus } from "types/nativeAudio";

/**
 * Whether the desktop app is playing the page's sound through the ASIO
 * interface right now (src/utils/audio/appAudioBridge.ts), straight from the
 * shell — no import of the bridge itself, so components shared with the web
 * build stay as light as they were. Null in a browser and in older shells.
 */
export function useAppAudioBridgeStatus(): AppAudioStatus | null {
  const [status, setStatus] = useState<AppAudioStatus | null>(null);

  useEffect(() => {
    const native = typeof window === "undefined" ? undefined : window.nativeAudio;
    if (!native?.onAppAudioStatus) return undefined;
    let alive = true;
    void native.getAppAudioStatus?.().then(
      (s) => alive && setStatus(s),
      () => {},
    );
    const off = native.onAppAudioStatus(setStatus);
    return () => {
      alive = false;
      off();
    };
  }, []);

  return status;
}
