import {
  SegmentedControl,
  type SegmentOption,
} from "components/SegmentedControl/SegmentedControl";
import {
  ChallengeTable,
  type ChallengeTableView,
} from "feature/challenges/components/ChallengeTable";
import { PlayAlongAdminControls } from "feature/challenges/components/PlayAlongAdminControls";
import { PlayAlongDialog } from "feature/challenges/components/PlayAlongDialog";
import { PlayAlongRankingDialog } from "feature/challenges/components/PlayAlongRankingDialog";
import { SongPreviewDialog } from "feature/challenges/components/SongPreviewDialog";
import { SubmitRecordingDialog } from "feature/challenges/components/SubmitRecordingDialog";
import {
  usePlayAlongRuns,
  usePlayAlongStore,
} from "feature/challenges/services/playAlong.service";
import type {
  Challenge,
  ChallengePlayAlongRun,
  ChallengeSong,
  ChallengeSubmission,
} from "feature/challenges/types/challenge.types";
import { isChallengeLive } from "feature/challenges/utils/challengeMonth";
import { getClearedSongIds } from "feature/challenges/utils/challengeProgress";
import {
  rankByPlayAlong,
  rankByRecordings,
} from "feature/challenges/utils/challengeStandings";
import { isPlayAlongReady, rankPlayAlongRuns } from "feature/challenges/utils/playAlong";
import { RecordingViewModal } from "feature/recordings/components/RecordingViewModal";
import { useTranslation } from "hooks/useTranslation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

interface ChallengeBoardProps {
  challenge: Challenge;
  submissions: ChallengeSubmission[];
  isLoadingSubmissions?: boolean;
  currentUserId: string | null;
  userName: string;
  /** The site's admin: syncs songs from the board and plays drafts on trial. */
  isAdmin?: boolean;
}

/** Why a run did not count — each has its own line; anything else reads as an error. */
const KNOWN_REJECTIONS = new Set([
  "playback",
  "fingerprint",
  "too_short",
  "accuracy",
  "tempo",
  "closed",
  "no_play_along",
  "trial",
]);

export const ChallengeBoard = ({
  challenge,
  submissions,
  isLoadingSubmissions = false,
  currentUserId,
  userName,
  isAdmin = false,
}: ChallengeBoardProps) => {
  const { t } = useTranslation("challenges");
  // Play along comes first: it is what the board opens on.
  const [pickedView, setPickedView] = useState<ChallengeTableView>("play");
  const [submitSong, setSubmitSong] = useState<ChallengeSong | null>(null);
  const [watchedRecordingId, setWatchedRecordingId] = useState<string | null>(null);
  const [previewSong, setPreviewSong] = useState<ChallengeSong | null>(null);
  const [playAlongSong, setPlayAlongSong] = useState<ChallengeSong | null>(null);
  const [rankingSong, setRankingSong] = useState<ChallengeSong | null>(null);

  const isLive = isChallengeLive(challenge.id);
  // Drafts stay hidden from players; the admin plays them on trial.
  const canPlayAlong = (song: ChallengeSong) =>
    isLive && (isPlayAlongReady(song.playAlong) || (isAdmin && !!song.playAlong));
  // Archived boards keep their recordings, not a play-along ranking.
  const hasPlayAlong = isLive && challenge.songs.some((song) => isPlayAlongReady(song.playAlong));
  const { data: playAlongRuns, isLoading: isLoadingRuns } = usePlayAlongRuns(
    challenge.id,
    hasPlayAlong,
  );
  const runsBySong = useMemo(() => {
    const grouped = new Map<string, ChallengePlayAlongRun[]>();
    for (const run of playAlongRuns ?? []) {
      grouped.set(run.songId, [...(grouped.get(run.songId) ?? []), run]);
    }
    for (const [songId, runs] of grouped) grouped.set(songId, rankPlayAlongRuns(runs));
    return grouped;
  }, [playAlongRuns]);
  const playAlongSongRuns = playAlongSong ? (runsBySong.get(playAlongSong.songId) ?? []) : [];
  const myPlayAlongIndex = playAlongSongRuns.findIndex((run) => run.userId === currentUserId);

  // How the last run went, once the player is back on the board.
  const outcome = usePlayAlongStore((state) => state.outcome);
  const setOutcome = usePlayAlongStore((state) => state.setOutcome);
  useEffect(() => {
    if (!outcome) return;
    const song = challenge.songs.find((entry) => entry.songId === outcome.songId);
    if (outcome.kind === "saved") {
      toast.success(
        t(outcome.isNewBest ? "play_along.outcome.new_best" : "play_along.outcome.saved", {
          accuracy: outcome.accuracy.toFixed(1),
        }),
        song
          ? { action: { label: t("play_along.ranking"), onClick: () => setRankingSong(song) } }
          : undefined,
      );
    } else {
      const reason = KNOWN_REJECTIONS.has(outcome.reason) ? outcome.reason : "error";
      toast.warning(t(`play_along.outcome.${reason}`));
    }
    setOutcome(null);
  }, [outcome, setOutcome, challenge.songs, t]);

  const clearedSongIds = useMemo(
    () => getClearedSongIds(submissions, currentUserId),
    [submissions, currentUserId],
  );

  const songs = challenge.songs;
  const clearedCount = songs.filter((s) => clearedSongIds.has(s.songId)).length;

  const playAlongSongs = songs.filter(canPlayAlong);
  // A closed board, or one nobody has set up yet, only has its recordings.
  const view = playAlongSongs.length > 0 ? pickedView : "recordings";
  const viewOptions: SegmentOption<ChallengeTableView>[] = [
    { value: "play", label: t("play_along.button") },
    { value: "recordings", label: t("board.recordings") },
  ];
  const leaders = new Map(
    [...runsBySong].map(([songId, runs]) => [songId, runs[0].userId]),
  );

  return (
    <>
      {/* The month, its clock and what a recording pays live in the page
          banner — what's left here is who did what. */}
      <ChallengeTable
        view={view}
        viewSwitch={
          playAlongSongs.length > 0 ? (
            <SegmentedControl
              label={t("board.view_label")}
              options={viewOptions}
              selected={[view]}
              onSelect={setPickedView}
            />
          ) : undefined
        }
        songs={view === "play" ? playAlongSongs : songs}
        recordingStandings={rankByRecordings(submissions, songs)}
        playAlongStandings={rankByPlayAlong(playAlongRuns ?? [], playAlongSongs)}
        leaders={leaders}
        clearedSongIds={clearedSongIds}
        currentUserId={currentUserId}
        isLoading={view === "play" ? isLoadingRuns : isLoadingSubmissions}
        onOpenSong={setPreviewSong}
        onPlayAlong={setPlayAlongSong}
        onSubmit={setSubmitSong}
        onWatch={(submission) => setWatchedRecordingId(submission.recordingId)}
      />

      {/* The owner's Sync and Links, kept out of the table players see. */}
      {isAdmin && isLive && currentUserId && (
        <section className='mt-12 space-y-2'>
          <h2 className='mb-3 text-sm font-semibold text-zinc-400'>
            Play-along setup
          </h2>
          {songs.map((song) => (
            <div
              key={song.songId}
              className='flex items-center justify-between gap-3 rounded-lg bg-zinc-800/40 px-4 py-2'>
              <span
                translate='no'
                className='min-w-0 truncate text-sm font-semibold text-zinc-200'>
                {song.title}
              </span>
              <PlayAlongAdminControls
                challengeId={challenge.id}
                song={song}
                userId={currentUserId}
              />
            </div>
          ))}
        </section>
      )}

      <SubmitRecordingDialog
        challenge={challenge}
        song={submitSong}
        userId={currentUserId}
        userName={userName}
        isFinalSong={clearedCount === songs.length - 1}
        paysReward={isLive}
        onClose={() => setSubmitSong(null)}
      />

      <PlayAlongDialog
        challengeId={challenge.id}
        song={playAlongSong}
        myRun={myPlayAlongIndex >= 0 ? playAlongSongRuns[myPlayAlongIndex] : null}
        myPlace={myPlayAlongIndex >= 0 ? myPlayAlongIndex + 1 : null}
        playerCount={playAlongSongRuns.length}
        onOpenRanking={() => {
          setRankingSong(playAlongSong);
          setPlayAlongSong(null);
        }}
        onClose={() => setPlayAlongSong(null)}
      />

      <PlayAlongRankingDialog
        song={rankingSong}
        runs={rankingSong ? (runsBySong.get(rankingSong.songId) ?? []) : []}
        currentUserId={currentUserId}
        onClose={() => setRankingSong(null)}
      />

      <SongPreviewDialog
        song={previewSong}
        onClose={() => setPreviewSong(null)}
      />

      <RecordingViewModal
        isOpen={!!watchedRecordingId}
        onClose={() => setWatchedRecordingId(null)}
        recordingId={watchedRecordingId}
      />
    </>
  );
};
