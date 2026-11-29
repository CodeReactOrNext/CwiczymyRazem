import { useQuery } from "@tanstack/react-query";
import { isDesktopBackingAvailable } from "feature/backingTrack/services/backingTrackBridge";
import type { UserSongProgress } from "feature/songs/services/userSongProgress.service";
import { readTabsWithRecording } from "feature/tabSync/services/tabSyncStore";
import { useMemo, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * The tabs pinned to the user's songs that have a recording on this computer.
 * A recording belongs to the tab, so a song has a backing track when its
 * pinned tab does. `null` where recordings don't exist at all (the browser) —
 * the board then has nothing to say about backing tracks.
 */
export const useSongBackingTabs = (
  progressMap: Record<string, UserSongProgress>,
): Set<string> | null => {
  // Read after hydration so the server-rendered markup matches.
  const isAvailable = useSyncExternalStore(noopSubscribe, isDesktopBackingAvailable, () => false);
  const fileIds = useMemo(
    () =>
      Array.from(
        new Set(
          Object.values(progressMap)
            .map((progress) => progress.gpFileId)
            .filter((fileId): fileId is string => !!fileId),
        ),
      ).sort(),
    [progressMap],
  );
  const { data } = useQuery({
    queryKey: ["song-backing-tabs", fileIds.join("|")],
    queryFn: () => readTabsWithRecording(fileIds),
    enabled: isAvailable && fileIds.length > 0,
    staleTime: 0,
  });
  return useMemo(() => (isAvailable ? new Set(data ?? []) : null), [isAvailable, data]);
};
