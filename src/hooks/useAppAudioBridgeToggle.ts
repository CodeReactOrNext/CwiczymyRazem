import { isExclusiveAsioWrapper } from "hooks/useNativeOutputDevice";
import { useCallback, useState } from "react";
import type { AppAudioMode, NativeAudioDevice } from "types/nativeAudio";
import { readAppAudioMode, setAppAudioMode } from "utils/audio/appAudioBridge";

/**
 * The player's switch for the app sound bridge (src/utils/audio/appAudioBridge.ts):
 * the metronome and backing tracks playing through the ASIO interface together
 * with the guitar. "auto" — the default — already means on for ASIO4ALL, so the
 * switch reads on there without the player ever touching it; turning it off
 * stores "off", turning it on anywhere stores "on".
 *
 * `available` only where it can work: a desktop build with the bridge, the ASIO
 * API, and an interface with outputs to play through.
 */
export function useAppAudioBridgeToggle(device: NativeAudioDevice | undefined, api: string | null) {
  const supported = typeof window !== "undefined" && !!window.nativeAudio?.setAppAudioMode;
  const available = supported && /asio/i.test(api ?? "") && (device?.outputChannels ?? 0) > 0;
  const exclusive = isExclusiveAsioWrapper(device?.name);
  const [mode, setMode] = useState<AppAudioMode>(() => (supported ? readAppAudioMode() : "off"));
  const on = mode === "on" || (mode === "auto" && exclusive);

  const setOn = useCallback(
    (next: boolean) => {
      const nextMode: AppAudioMode = next ? "on" : exclusive ? "off" : "auto";
      setMode(nextMode);
      void setAppAudioMode(nextMode);
    },
    [exclusive],
  );

  return { available, on, setOn };
}
