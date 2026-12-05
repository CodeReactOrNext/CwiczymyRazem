import { selectUserAuth } from "feature/user/store/userSlice";
import { useMemo, useSyncExternalStore } from "react";
import { useAppSelector } from "store/hooks";

import { isLocalAudioAvailable } from "../services/localAudio";
import { isPlayableHere } from "../utils/jamPlayable";
import { useJamRoom } from "./useJamRoom";

const noopSubscribe = () => () => undefined;

/** The player's Jam Room tracks that can play on this device, newest first. */
export const usePlayableJamTracks = () => {
  const uid = useAppSelector(selectUserAuth);
  const { tracks } = useJamRoom(uid);
  const localAudio = useSyncExternalStore(noopSubscribe, isLocalAudioAvailable, () => false);
  return useMemo(() => tracks.filter((track) => isPlayableHere(track, localAudio)), [tracks, localAudio]);
};
