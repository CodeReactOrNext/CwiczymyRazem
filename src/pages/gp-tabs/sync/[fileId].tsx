// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { Button } from "assets/components/ui/button";
import { isDesktopBackingAvailable } from "feature/backingTrack/services/backingTrackBridge";
import { PinToSongDialog } from "feature/tabSync/components/PinToSongDialog";
import { RecordingPicker } from "feature/tabSync/components/RecordingPicker";
import { SyncDoneDialog } from "feature/tabSync/components/SyncDoneDialog";
import {
  SyncAnalyzing,
  SyncLoadingTab,
  SyncScreen,
} from "feature/tabSync/components/SyncScreen";
import {
  type TabSyncSummary,
  TabSyncTool,
} from "feature/tabSync/components/TabSyncTool";
import { useTabSync } from "feature/tabSync/hooks/useTabSync";
import { stateFromAlignment } from "feature/tabSync/utils/syncState";
import { selectUserAuth } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import Head from "next/head";
import { useRouter } from "next/router";
import { useState, useSyncExternalStore } from "react";
import { useAppSelector } from "store/hooks";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const noopSubscribe = () => () => {};

export default function TabSyncPage() {
  const router = useRouter();
  const fileId =
    typeof router.query.fileId === "string" ? router.query.fileId : null;
  const userId = useAppSelector(selectUserAuth);
  const { t } = useTranslation("backing_track");
  const desktop = useSyncExternalStore(
    noopSubscribe,
    isDesktopBackingAvailable,
    () => false,
  );
  const sync = useTabSync(userId, fileId, desktop);
  const { data, title, assignment, trackId } = sync;

  const [done, setDone] = useState<TabSyncSummary | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinTrack, setPinTrack] = useState(0);

  const leave = (to: string) => {
    void sync.flush().finally(() => router.push(to));
  };
  const back = () => leave("/shelf?tab=tabs");

  const head = (
    <Head>
      <title>{`${title || t("sync.title")} — ${t("sync.title")} | Riff Quest`}</title>
    </Head>
  );
  const screen = (children: React.ReactNode) => (
    <SyncScreen onBack={back} backLabel={t("sync.back")}>
      {head}
      {children}
    </SyncScreen>
  );

  if (!desktop) {
    return screen(
      <>
        <div className='font-display text-lg font-bold'>
          {t("sync.desktop_only_title")}
        </div>
        <p className='text-sm leading-relaxed text-zinc-400'>
          {t("sync.desktop_only_body")}
        </p>
      </>,
    );
  }
  if (sync.isTabError) {
    return screen(
      <div className='font-display text-lg font-bold'>
        {t("sync.error_tab")}
      </div>,
    );
  }
  if (!data) return screen(<SyncLoadingTab />);

  if (!trackId || sync.picking) {
    return (
      <>
        {head}
        <RecordingPicker
          tabName={title}
          currentTrackId={trackId}
          onPick={(track) => void sync.pick(track)}
          onBack={sync.picking ? () => sync.setPicking(false) : back}
        />
      </>
    );
  }
  if (sync.isRecordingError) {
    return screen(
      <>
        <div className='font-display text-lg font-bold'>
          {t("sync.error_recording")}
        </div>
        <Button
          variant='ghost'
          className='mt-2'
          onClick={() => sync.setPicking(true)}>
          {t("sync.change_recording")}
        </Button>
      </>,
    );
  }
  if (!sync.recording || !assignment) return screen(<SyncAnalyzing />);

  return (
    <>
      {head}
      <TabSyncTool
        key={trackId}
        title={title}
        timeline={data.timeline}
        recording={sync.recording.recording}
        recordingName={sync.recording.name}
        initialState={stateFromAlignment(assignment, data.timeline.totalBeats)}
        guess={sync.recording.guess}
        onChange={sync.schedule}
        onDone={(summary) => {
          void sync.flush();
          setDone(summary);
        }}
        onBack={back}
        onChangeRecording={() => sync.setPicking(true)}
        onRemoveRecording={() => void sync.removeRecording()}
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
