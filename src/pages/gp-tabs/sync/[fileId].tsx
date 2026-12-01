// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import {
  getBackingTrackApi,
  isDesktopBackingAvailable,
} from "feature/backingTrack/services/backingTrackBridge";
import type {
  BackingTrackAssignment,
  BackingTrackMeta,
} from "feature/backingTrack/types/backingTrack.types";
import { PinToSongDialog } from "feature/tabSync/components/PinToSongDialog";
import { RecordingPicker } from "feature/tabSync/components/RecordingPicker";
import { SyncDoneDialog } from "feature/tabSync/components/SyncDoneDialog";
import {
  type TabSyncSummary,
  TabSyncTool,
} from "feature/tabSync/components/TabSyncTool";
import {
  analyzeRecording,
  type RecordingData,
} from "feature/tabSync/services/recordingAnalysis";
import {
  loadTabForSync,
  removeTabRecording,
  restoreTabRecording,
  saveTabSync,
  setTabRecording,
  type TabForSync,
} from "feature/tabSync/services/tabSyncStore";
import { initialGuess } from "feature/tabSync/utils/syncFit";
import {
  alignmentFromState,
  stateFromAlignment,
  type SyncState,
} from "feature/tabSync/utils/syncState";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import { ChevronLeft, Loader2 } from "lucide-react";
import Head from "next/head";
import { useRouter } from "next/router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { useAppSelector } from "store/hooks";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const noopSubscribe = () => () => {};
const SAVE_DELAY_MS = 500;

interface LoadedRecording {
  recording: RecordingData;
  name: string;
  /** Where the tool first put the tab — "Start over" returns here. */
  guess: SyncState;
}

const tabTitle = (name: string) => name.replace(/\.(gp\w*|rqpack)$/i, "");

/** Full-screen state outside the tool itself: loading, a message, an error. */
function Screen({
  children,
  onBack,
  backLabel,
}: {
  children: React.ReactNode;
  onBack: () => void;
  backLabel: string;
}) {
  const { isElectron } = useElectronWindowControls();
  return (
    <div
      className={cn(
        "force-dark fixed inset-0 z-[60] flex flex-col bg-zinc-950 text-zinc-100",
        isElectron && "pt-10",
      )}>
      <div className='px-5 py-4'>
        <Button variant='ghost' onClick={onBack}>
          <ChevronLeft />
          {backLabel}
        </Button>
      </div>
      <div className='m-auto flex w-[min(380px,90%)] flex-col items-center gap-3 pb-24 text-center'>
        {children}
      </div>
    </div>
  );
}

export default function TabSyncPage() {
  const router = useRouter();
  const fileId =
    typeof router.query.fileId === "string" ? router.query.fileId : null;
  const userId = useAppSelector(selectUserAuth);
  const { t } = useTranslation("backing_track");
  const queryClient = useQueryClient();
  const desktop = useSyncExternalStore(
    noopSubscribe,
    isDesktopBackingAvailable,
    () => false,
  );

  const tabKey = ["tab-sync", userId, fileId];
  const tab = useQuery({
    queryKey: tabKey,
    queryFn: () => loadTabForSync(userId as string, fileId as string),
    enabled: desktop && !!userId && !!fileId,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const data = tab.data;
  const assignment = data?.assignment ?? null;
  const trackId = assignment?.stems?.[0]?.trackId ?? null;

  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<TabSyncSummary | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinTrack, setPinTrack] = useState(0);

  const setAssignment = useCallback(
    (next: BackingTrackAssignment | null) =>
      queryClient.setQueryData<TabForSync>(
        ["tab-sync", userId, fileId],
        (prev) => (prev ? { ...prev, assignment: next } : prev),
      ),
    [queryClient, userId, fileId],
  );

  // The recording, decoded and listened through once per pick. A recording
  // with no sync yet gets the tool's first guess saved straight away, so the
  // tab plays lined up even if the player only glances at it.
  const recording = useQuery({
    queryKey: ["tab-sync-recording", fileId, trackId],
    enabled: !!data && !!trackId,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    queryFn: async (): Promise<LoadedRecording> => {
      const api = getBackingTrackApi();
      const track = api ? await api.readTrack(trackId as string) : null;
      if (!track || !data) throw new Error("missing");
      const analysed = await analyzeRecording(new Uint8Array(track.data));
      const guess = initialGuess(data.timeline, analysed.onsets);
      const stored = data.assignment;
      if (stored && stored.offsetMs === 0 && !stored.tempoAnchors?.length) {
        const saved = await saveTabSync(
          data.key,
          alignmentFromState(guess, data.timeline),
        ).catch(() => null);
        if (saved) setAssignment(saved);
      }
      return { recording: analysed, name: track.name, guess };
    },
  });

  // ── Saving, settled ────────────────────────────────────────────────────────
  const pendingRef = useRef<SyncState | null>(null);
  const timerRef = useRef<number | null>(null);
  const flush = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    const state = pendingRef.current;
    pendingRef.current = null;
    if (!state || !data) return Promise.resolve();
    return saveTabSync(data.key, alignmentFromState(state, data.timeline))
      .then((saved) => saved && setAssignment(saved))
      .catch(() => toast.error(t("sync.save_failed")));
  }, [data, setAssignment, t]);
  const schedule = useCallback(
    (state: SyncState) => {
      pendingRef.current = state;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );
  useEffect(() => () => void flush(), [flush]);

  const leave = (to: string) => {
    void Promise.resolve(flush()).finally(() => router.push(to));
  };
  const back = () => leave("/shelf?tab=tabs");

  const pick = async (track: BackingTrackMeta) => {
    if (!data) return;
    setPicking(false);
    if (track.id === trackId) return;
    // A new recording starts unsynced: the analysis places the tab in it.
    const stored = await setTabRecording(data.key, track.id, {
      offsetMs: 0,
      sourceBpm: data.timeline.tempo,
      tempoAnchors: [],
    }).catch(() => null);
    if (stored) setAssignment(stored);
    else toast.error(t("sync.save_failed"));
  };

  const removeRecording = async () => {
    if (!data || !assignment) return;
    const previous = assignment;
    await removeTabRecording(data.key).catch(() => {});
    setAssignment(null);
    toast(t("sync.removed"), {
      action: {
        label: t("sync.undo"),
        onClick: () =>
          void restoreTabRecording(data.key, previous).then(
            (saved) => saved && setAssignment(saved),
          ),
      },
    });
  };

  const title = data ? tabTitle(data.file.name) : "";
  const head = (
    <Head>
      <title>{`${title || t("sync.title")} — ${t("sync.title")} | Riff Quest`}</title>
    </Head>
  );

  if (!desktop) {
    return (
      <Screen onBack={back} backLabel={t("sync.back")}>
        {head}
        <div className='font-display text-lg font-bold'>
          {t("sync.desktop_only_title")}
        </div>
        <p className='text-sm leading-relaxed text-zinc-400'>
          {t("sync.desktop_only_body")}
        </p>
      </Screen>
    );
  }

  if (tab.isError) {
    return (
      <Screen onBack={back} backLabel={t("sync.back")}>
        {head}
        <div className='font-display text-lg font-bold'>
          {t("sync.error_tab")}
        </div>
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen onBack={back} backLabel={t("sync.back")}>
        {head}
        <Loader2 className='h-6 w-6 animate-spin text-zinc-500' />
        <div className='text-sm text-zinc-400'>{t("sync.loading_tab")}</div>
      </Screen>
    );
  }

  if (!trackId || picking) {
    return (
      <>
        {head}
        <RecordingPicker
          tabName={title}
          currentTrackId={trackId}
          onPick={(track) => void pick(track)}
          onBack={picking ? () => setPicking(false) : back}
        />
      </>
    );
  }

  if (recording.isError) {
    return (
      <Screen onBack={back} backLabel={t("sync.back")}>
        {head}
        <div className='font-display text-lg font-bold'>
          {t("sync.error_recording")}
        </div>
        <Button
          variant='ghost'
          className='mt-2'
          onClick={() => setPicking(true)}>
          {t("sync.change_recording")}
        </Button>
      </Screen>
    );
  }

  if (!recording.data || !assignment) {
    return (
      <Screen onBack={back} backLabel={t("sync.back")}>
        {head}
        <div className='font-display text-lg font-bold'>
          {t("sync.analyzing")}
        </div>
        <div className='relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-800'>
          <div className='absolute inset-y-0 left-0 w-2/5 animate-pulse rounded-full bg-emerald-500' />
        </div>
        <div className='text-sm text-zinc-500'>{t("sync.analyzing_body")}</div>
      </Screen>
    );
  }

  const loaded = recording.data;
  return (
    <>
      {head}
      <TabSyncTool
        key={trackId}
        title={title}
        timeline={data.timeline}
        recording={loaded.recording}
        recordingName={loaded.name}
        initialState={stateFromAlignment(assignment, data.timeline.totalBeats)}
        guess={loaded.guess}
        onChange={schedule}
        onDone={(summary) => {
          void flush();
          setDone(summary);
        }}
        onBack={back}
        onChangeRecording={() => setPicking(true)}
        onRemoveRecording={() => void removeRecording()}
      />
      <SyncDoneDialog
        open={!!done}
        onOpenChange={(open) => !open && setDone(null)}
        good={done?.good ?? 0}
        total={done?.total ?? 0}
        onPractice={() =>
          leave(`/shelf?tab=tabs&practice=${encodeURIComponent(data.file.id)}`)
        }
        onPin={() => {
          setPinTrack(done?.trackIndex ?? 0);
          setDone(null);
          setPinOpen(true);
        }}
        onBack={back}
      />
      {userId && (
        <PinToSongDialog
          open={pinOpen}
          onOpenChange={setPinOpen}
          userId={userId}
          fileId={data.file.id}
          fileName={data.file.name}
          trackIndex={pinTrack}
          tabNames={data.tabNames}
        />
      )}
    </>
  );
}

TabSyncPage.getInitialProps = withAuthInitialProps();
