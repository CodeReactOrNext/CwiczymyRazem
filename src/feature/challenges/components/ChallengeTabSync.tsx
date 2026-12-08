import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { errorMessage } from "feature/admin/hooks/useAdminChallenges";
import { isDesktopBackingAvailable } from "feature/backingTrack/services/backingTrackBridge";
import type { SyncSource } from "feature/challenges/components/ChallengeSyncAside";
import { ChallengeSyncAside } from "feature/challenges/components/ChallengeSyncAside";
import { ChallengeSyncDoneDialog } from "feature/challenges/components/ChallengeSyncDoneDialog";
import {
  usePlayAlongStore,
  useWritePlayAlongAsAdmin,
} from "feature/challenges/services/playAlong.service";
import {
  loadVideoFeatures,
  saveVideoFeatures,
} from "feature/challenges/services/videoFeatures.service";
import type {
  ChallengePlayAlong,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import type { VideoSync } from "feature/challenges/utils/challengeSyncDraft";
import {
  openVideoSync,
  readVideoShiftMs,
  saveVideoDraft,
  saveVideoShiftMs,
} from "feature/challenges/utils/challengeSyncDraft";
import {
  nudgePlayAlongStart,
  playAlongSyncFrom,
} from "feature/challenges/utils/playAlongSync";
import { findMatchingTrack } from "feature/challenges/utils/tabFingerprint";
import { fetchGpFileAsFile } from "feature/songs/services/userGpFiles.service";
import { RecordingPicker } from "feature/tabSync/components/RecordingPicker";
import {
  SyncAnalyzing,
  SyncLoadingTab,
  SyncScreen,
} from "feature/tabSync/components/SyncScreen";
import type { TabSyncSummary } from "feature/tabSync/components/TabSyncTool";
import { TabSyncTool } from "feature/tabSync/components/TabSyncTool";
import { useTabSync } from "feature/tabSync/hooks/useTabSync";
import {
  runWholeSongSync,
  silentRecording,
} from "feature/tabSync/services/recordingAnalysis";
import type { SyncVideo } from "feature/tabSync/services/syncPlayer";
import type { TabForSync } from "feature/tabSync/services/tabSyncStore";
import type {
  ListeningProblem,
  VideoFeatures,
} from "feature/tabSync/services/videoListening";
import {
  ListeningError,
  listenToVideo,
} from "feature/tabSync/services/videoListening";
import type { SyncState } from "feature/tabSync/utils/syncState";
import {
  alignmentFromState,
  stateFromAlignment,
  syncMap,
  tabTempoState,
} from "feature/tabSync/utils/syncState";
import { barAtBeat } from "feature/tabSync/utils/tabTimeline";
import { useTranslation } from "hooks/useTranslation";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

interface ChallengeTabSyncProps {
  userId: string;
  fileId: string;
  challengeId: string;
  song: ChallengeSong;
  playAlong: ChallengePlayAlong;
  onLeave: (to: string) => void;
}

const BACK_LABEL = "Challenges";

interface LoadedChallengeSyncProps extends ChallengeTabSyncProps {
  sync: ReturnType<typeof useTabSync>;
  data: TabForSync;
  /** The video's own waveform, once it was listened to, and where the tab lies in it. */
  heard: { features: VideoFeatures; guess: SyncState } | null;
  onHeard: (features: VideoFeatures) => void;
  onBack: () => void;
}

const LISTENING_PROBLEMS: Record<ListeningProblem, string> = {
  silent: "Heard nothing. Turn the Recording volume up and try again.",
  stopped: "The video stopped before its end. Try again.",
};

const LoadedChallengeSync = ({
  challengeId,
  song,
  playAlong,
  sync,
  data,
  heard,
  onHeard,
  onBack,
  onLeave,
}: LoadedChallengeSyncProps) => {
  const { timeline } = data;
  const { trackId, recording, assignment } = sync;
  const write = useWritePlayAlongAsAdmin(challengeId);

  const [video, setVideo] = useState<SyncVideo | null>(null);
  const [videoSec, setVideoSec] = useState(0);
  const [source, setSource] = useState<SyncSource>("recording");
  const [shiftMs, setShiftMs] = useState(() =>
    trackId ? readVideoShiftMs(playAlong.youtubeId, trackId) : 0,
  );
  const [videoSync, setVideoSync] = useState<VideoSync>(() =>
    openVideoSync(playAlong, timeline),
  );
  const [done, setDone] = useState<TabSyncSummary | null>(null);
  const [listenedSec, setListenedSec] = useState<number | null>(null);
  const listeningRef = useRef<AbortController | null>(null);
  useEffect(() => () => listeningRef.current?.abort(), []);

  const onVideo = useCallback((next: SyncVideo | null, durationSec: number) => {
    setVideo(next);
    if (next) setVideoSec(durationSec);
  }, []);

  const guess = useMemo(
    () => recording?.guess ?? heard?.guess ?? tabTempoState(timeline, 0),
    [recording, heard, timeline],
  );
  // With a waveform, a song nobody synced starts where the tab fits it best.
  const onVideoSync: VideoSync =
    videoSync.isFresh && heard ? { state: guess, placed: [] } : videoSync;
  const initialState =
    trackId && assignment
      ? stateFromAlignment(assignment, timeline.totalBeats)
      : onVideoSync.state;

  // Until the player says how long the video is, as long as the tab needs.
  const [fallbackSec] = useState(() =>
    Math.max(60, syncMap(initialState).secForBeat(timeline.totalBeats) + 20),
  );
  const lane = useMemo(
    () =>
      recording?.recording ??
      (heard
        ? { ...heard.features, buffer: null }
        : silentRecording(videoSec || fallbackSec)),
    [recording, heard, videoSec, fallbackSec],
  );

  const listen = async () => {
    if (!video || !videoSec) return;
    const listening = new AbortController();
    listeningRef.current = listening;
    setListenedSec(0);
    try {
      onHeard(
        await listenToVideo(video, videoSec, {
          signal: listening.signal,
          onProgress: (sec) => setListenedSec(Math.floor(sec)),
        }),
      );
      toast.success("Got the waveform");
    } catch (error) {
      if (!listening.signal.aborted)
        toast.error(
          error instanceof ListeningError
            ? LISTENING_PROBLEMS[error.problem]
            : "Couldn't listen to the video",
        );
    } finally {
      setListenedSec(null);
    }
  };

  const placedBar = videoSync.placed.length
    ? barAtBeat(timeline.bars, Math.max(...videoSync.placed)) + 1
    : 0;
  const linkedTrack = useMemo(
    () =>
      findMatchingTrack(
        data.parsed.tracks,
        playAlong.fingerprint,
        playAlong.trackIndex,
      ),
    [data.parsed.tracks, playAlong.fingerprint, playAlong.trackIndex],
  );

  const changeShift = (next: number) => {
    setShiftMs(next);
    if (trackId) saveVideoShiftMs(playAlong.youtubeId, trackId, next);
  };

  const save = async ({ publish }: { publish: boolean }) => {
    const stored = await sync.flush();
    const alignment = trackId
      ? stored
      : alignmentFromState(onVideoSync.state, timeline);
    if (!alignment || linkedTrack < 0) return;
    const onVideo = nudgePlayAlongStart(
      playAlongSyncFrom(alignment, timeline.totalBeats),
      trackId ? shiftMs : 0,
    );
    const { updatedAt: _updatedAt, draft: _draft, ...linked } = playAlong;
    try {
      await write.mutateAsync({
        songId: song.songId,
        change: {
          action: "save",
          playAlong: {
            ...linked,
            ...onVideo,
            trackIndex: linkedTrack,
            ...(publish ? {} : { draft: true }),
          },
        },
      });
      toast.success(publish ? "Saved for everyone" : "Saved as a draft");
      if (publish) {
        onLeave("/challenges");
        return;
      }
      // Straight into a trial run, with the file this tool already has open.
      usePlayAlongStore.getState().setFile({
        challengeId,
        songId: song.songId,
        file: await fetchGpFileAsFile(data.file.downloadUrl, data.file.name),
        trackIndex: linkedTrack,
        fingerprint: linked.fingerprint,
      });
      onLeave(`/practice/challenge/${song.songId}`);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't save the sync"));
    }
  };

  const pickRecording = isDesktopBackingAvailable()
    ? () => sync.setPicking(true)
    : undefined;

  return (
    <>
      <TabSyncTool
        title={sync.title}
        backLabel={BACK_LABEL}
        timeline={timeline}
        recording={lane}
        recordingName={recording?.name ?? "YouTube"}
        initialState={initialState}
        initialPlaced={trackId ? undefined : onVideoSync.placed}
        guess={guess}
        onChange={(state, placed) => {
          if (trackId) {
            sync.schedule(state);
            return;
          }
          setVideoSync({ state, placed });
          saveVideoDraft(playAlong, { state, placed });
        }}
        onDone={setDone}
        onBack={onBack}
        onChangeRecording={pickRecording}
        onRemoveRecording={
          trackId ? () => void sync.removeRecording() : undefined
        }
        video={
          !trackId || source === "youtube"
            ? { source: video, shiftSec: trackId ? shiftMs / 1000 : 0 }
            : null
        }
        onAutoSync={
          heard
            ? (placed) =>
                runWholeSongSync(
                  timeline,
                  heard.features.onsets,
                  heard.features.duration,
                  placed,
                )
            : undefined
        }
        locked={listenedSec !== null}
        aside={
          <ChallengeSyncAside
            youtubeId={playAlong.youtubeId}
            onVideo={onVideo}
            recording={
              trackId
                ? { source, onSource: setSource, shiftMs, onShift: changeShift }
                : null
            }
            listening={{
              sec: listenedSec,
              durationSec: videoSec,
              isDone: !!heard,
              onStart: () => void listen(),
              onCancel: () => listeningRef.current?.abort(),
            }}
            placedBar={placedBar}
            totalBars={timeline.bars.length}
            onAddRecording={pickRecording}
          />
        }
      />
      <ChallengeSyncDoneDialog
        open={!!done}
        onOpenChange={(open) => !open && setDone(null)}
        song={song}
        good={trackId || heard ? (done?.good ?? 0) : placedBar}
        total={timeline.bars.length}
        syncedTo={trackId ? "recording" : heard ? "video" : "ear"}
        isLinkedTab={linkedTrack >= 0}
        isSaving={write.isPending}
        onSave={(options) => void save(options)}
      />
    </>
  );
};

/**
 * Syncs a challenge song's tab to the YouTube video players will hear. The
 * tool plays the video; one listen gets its waveform and with it the automatic
 * sync (videoListening), before that the bars go in by ear. An audio file of
 * the same song can stand in for the waveform, and then the video only has to
 * be lined up with the file.
 */
export const ChallengeTabSync = (props: ChallengeTabSyncProps) => {
  const { userId, fileId, playAlong, onLeave } = props;
  const { youtubeId } = playAlong;
  const queryClient = useQueryClient();
  const featuresKey = ["challenge-video-features", youtubeId];
  const features = useQuery({
    queryKey: featuresKey,
    queryFn: () => loadVideoFeatures(youtubeId),
    staleTime: Infinity,
    gcTime: 0,
  });
  const { t } = useTranslation("backing_track");
  const sync = useTabSync(userId, fileId, true);
  const { data, trackId } = sync;
  const heard = trackId ? null : (features.data ?? null);
  const guess = useQuery({
    queryKey: [
      "challenge-video-guess",
      youtubeId,
      fileId,
      features.dataUpdatedAt,
    ],
    enabled: !!heard && !!data,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const { timeline } = data as TabForSync;
      const { onsets, duration } = heard as VideoFeatures;
      return runWholeSongSync(timeline, onsets, duration).catch(() =>
        tabTempoState(timeline, 0),
      );
    },
  });
  const back = () => void sync.flush().finally(() => onLeave("/challenges"));

  const screen = (children: ReactNode) => (
    <SyncScreen onBack={back} backLabel={BACK_LABEL}>
      {children}
    </SyncScreen>
  );
  if (sync.isTabError) {
    return screen(
      <div className='font-display text-lg font-bold'>
        {t("sync.error_tab")}
      </div>,
    );
  }
  if (!data || features.isLoading) return screen(<SyncLoadingTab />);
  if (sync.picking) {
    return (
      <RecordingPicker
        tabName={sync.title}
        currentTrackId={trackId}
        onPick={(track) => void sync.pick(track)}
        onBack={() => sync.setPicking(false)}
        backLabel='Sync'
      />
    );
  }
  if (trackId && sync.isRecordingError) {
    return screen(
      <>
        <div className='font-display text-lg font-bold'>
          {t("sync.error_recording")}
        </div>
        <div className='mt-2 flex gap-2'>
          <Button variant='ghost' onClick={() => sync.setPicking(true)}>
            {t("sync.change_recording")}
          </Button>
          <Button onClick={() => void sync.removeRecording()}>
            Use the video only
          </Button>
        </div>
      </>,
    );
  }
  if (trackId ? !sync.recording : heard && !guess.data)
    return screen(<SyncAnalyzing />);

  return (
    <LoadedChallengeSync
      // Another recording, or none, is another tool: its own time, its own pins.
      key={trackId ?? "video"}
      {...props}
      sync={sync}
      data={data}
      heard={
        heard && guess.data ? { features: heard, guess: guess.data } : null
      }
      onHeard={(next) => {
        queryClient.setQueryData(featuresKey, next);
        // Not kept, it only means listening again next time.
        void saveVideoFeatures(youtubeId, next).catch(() => undefined);
      }}
      onBack={back}
    />
  );
};
