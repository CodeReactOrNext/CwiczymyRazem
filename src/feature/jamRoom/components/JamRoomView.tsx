import { Button } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { EmptyState } from "components/EmptyState/EmptyState";
import { PAGE_CONTENT, PageShell } from "components/PageShell/PageShell";
import { PageTitle } from "components/PageTitle/PageTitle";
import { selectUserAuth } from "feature/user/store/userSlice";
import { CircleHelp, Plus } from "lucide-react";
import posthog from "posthog-js";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAppSelector } from "store/hooks";

import { useJamRoom } from "../hooks/useJamRoom";
import { useJamText } from "../hooks/useJamText";
import { MAX_JAM_TRACKS } from "../services/jamRoom.service";
import { isLocalAudioAvailable, saveLocalAudio } from "../services/localAudio";
import type { JamTrack } from "../types/jam.types";
import { isUnitComplete, nextStepId, stepAfter, unitOf, withStep } from "../utils/jamProgress";
import { JamGuideDialog } from "./JamGuideDialog";
import { JamPath } from "./JamPath";
import type { JamTrackSubmit } from "./JamTrackDialog";
import { JamTrackDialog } from "./JamTrackDialog";
import { JamTrackHeader } from "./JamTrackHeader";
import { JamTrackList } from "./JamTrackList";

const GUIDE_SEEN_KEY = "rq_jam_guide_seen";

const noopSubscribe = () => () => undefined;
const readGuideUnseen = () => {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) === null;
  } catch {
    return false;
  }
};

type TrackDialog = { mode: "add" } | { mode: "edit"; track: JamTrack } | null;

/**
 * The Jam Room: the player's backing tracks on the left, the selected one's
 * player and path on the right. A track plays right here, over its path, so
 * a step can be opened and ticked while it goes round — no practice session.
 */
export const JamRoomView = () => {
  const { t } = useJamText();
  const uid = useAppSelector(selectUserAuth);
  const { tracks, isLoading, newId, addTrack, editTrack, removeTrack, setStepDone } = useJamRoom(uid);
  const localAudio = useSyncExternalStore(noopSubscribe, isLocalAudioAvailable, () => false);
  const guideUnseen = useSyncExternalStore(noopSubscribe, readGuideUnseen, () => false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The bubble the player opened or closed on a track; untouched, it sits on the next step. */
  const [openChoice, setOpenChoice] = useState<{ trackId: string; stepId: number | null } | null>(null);
  const [celebrate, setCelebrate] = useState<{ trackId: string; unitId: string } | null>(null);
  const [dialog, setDialog] = useState<TrackDialog>(null);
  const [deleting, setDeleting] = useState<JamTrack | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(false);
  /** The track the generated band is playing; switching tracks stops it. */
  const [playingId, setPlayingId] = useState<string | null>(null);

  const track = tracks.find((candidate) => candidate.id === selectedId) ?? tracks[0] ?? null;
  const openStepId =
    track && openChoice?.trackId === track.id ? openChoice.stepId : track ? nextStepId(track.done) : null;
  const showGuide = guideOpen || (guideUnseen && !guideDismissed && !isLoading);

  const setGuide = (open: boolean) => {
    setGuideOpen(open);
    if (!open) {
      setGuideDismissed(true);
      try {
        localStorage.setItem(GUIDE_SEEN_KEY, "1");
      } catch {
        // Private mode: the guide may show again next time, nothing worse.
      }
    }
  };

  const tick = (stepId: number) => {
    if (!track) return;
    const done = withStep(track.done, stepId);
    const unit = unitOf(stepId);
    const completes = !!unit && isUnitComplete(unit, done) && !isUnitComplete(unit, track.done);
    setStepDone(track.id, stepId, true).catch(() => toast.error(t("toast.error")));
    setCelebrate(completes && unit ? { trackId: track.id, unitId: unit.id } : null);
    setOpenChoice({ trackId: track.id, stepId: completes ? null : stepAfter(stepId, done) });
    posthog.capture("jam_step_ticked", { step: stepId, unit_complete: completes });
  };

  const undo = (stepId: number) => {
    if (!track) return;
    setStepDone(track.id, stepId, false).catch(() => toast.error(t("toast.error")));
    setCelebrate(null);
    setOpenChoice({ trackId: track.id, stepId });
  };

  const submitTrack = async ({ input, file }: JamTrackSubmit) => {
    const editing = dialog?.mode === "edit" ? dialog.track : null;
    // New chords or tempo: the band starts over from Play, not mid-bar.
    if (editing) setPlayingId(null);
    const id = editing?.id ?? newId();
    // The file first: a track whose audio failed to save would only say "missing".
    if (file) await saveLocalAudio(id, file);
    if (editing) {
      await editTrack(id, input);
    } else {
      const added = await addTrack(input, id);
      if (!added) throw new Error("full");
      setSelectedId(added.id);
      toast.success(t("toast.added"));
      posthog.capture("jam_track_added", { source: input.source, style: input.style ?? null, bars: input.bars.length });
    }
    setDialog(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      if (playingId === deleting.id) setPlayingId(null);
      await removeTrack(deleting.id);
      if (selectedId === deleting.id) setSelectedId(null);
      toast(t("toast.removed"));
    } catch {
      toast.error(t("toast.error"));
    }
    setDeleting(null);
  };

  const setPlaying = (current: JamTrack, playing: boolean) => {
    if (playing) posthog.capture("jam_track_played", { source: current.source, style: current.style ?? null });
    setPlayingId(playing ? current.id : null);
  };

  return (
    <PageShell>
      <div className={cn(PAGE_CONTENT, "space-y-8 md:pt-10")}>
        <PageTitle
          title={t("page.title")}
          subtitle={t("page.subtitle")}
          actions={
            <>
              <Button variant='ghost' onClick={() => setGuide(true)}>
                <CircleHelp />
                <span>{t("page.how_it_works")}</span>
              </Button>
              {tracks.length > 0 && (
                <Button onClick={() => setDialog({ mode: "add" })} disabled={tracks.length >= MAX_JAM_TRACKS}>
                  <Plus />
                  <span>{t("page.add")}</span>
                </Button>
              )}
            </>
          }
        />

        {isLoading ? (
          <div className='grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]'>
            <Skeleton className='h-64 rounded-lg' />
            <Skeleton className='h-96 rounded-lg' />
          </div>
        ) : !track ? (
          <EmptyState
            title={t("list.empty_title")}
            description={t("list.empty_description")}
            mood='wave'
            action={
              <Button onClick={() => setDialog({ mode: "add" })}>
                <Plus />
                <span>{t("page.add")}</span>
              </Button>
            }
          />
        ) : (
          <div className='grid items-start gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]'>
            <aside className={cn("lg:sticky lg:top-6", tracks.length < 2 && "hidden lg:block")}>
              <JamTrackList
                tracks={tracks}
                selectedId={track.id}
                onSelect={(id) => {
                  if (id !== track.id) setPlayingId(null);
                  setSelectedId(id);
                  setCelebrate(null);
                }}
              />
            </aside>

            <div className='min-w-0 space-y-10'>
              <JamTrackHeader
                track={track}
                localAudio={localAudio}
                playing={playingId === track.id}
                onPlayingChange={(playing) => setPlaying(track, playing)}
                onEdit={() => setDialog({ mode: "edit", track })}
                onDelete={() => setDeleting(track)}
              />
              <JamPath
                done={track.done}
                openStepId={openStepId}
                celebrateUnitId={celebrate?.trackId === track.id ? celebrate.unitId : null}
                onStepClick={(stepId) => {
                  setCelebrate(null);
                  setOpenChoice({ trackId: track.id, stepId: openStepId === stepId ? null : stepId });
                }}
                onTick={tick}
                onUndo={undo}
                onKeepGoing={() => {
                  setCelebrate(null);
                  setOpenChoice({ trackId: track.id, stepId: nextStepId(track.done) });
                }}
              />
            </div>
          </div>
        )}
      </div>

      <JamTrackDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        track={dialog?.mode === "edit" ? dialog.track : null}
        localAudio={localAudio}
        onSubmit={submitTrack}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("track.delete")}
        description={deleting?.name}
        confirmLabel={t("track.delete")}
        cancelLabel={t("dialog.cancel")}
        onConfirm={confirmDelete}
        destructive
      />
      <JamGuideDialog open={showGuide} onOpenChange={setGuide} />
    </PageShell>
  );
};
