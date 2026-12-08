import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { cn } from "assets/lib/utils";
import { KostekSays } from "components/Mascot/Kostek";
import { usePlayAlongStore } from "feature/challenges/services/playAlong.service";
import type {
  ChallengePlayAlongRun,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import { findMatchingTrack, tabFingerprint } from "feature/challenges/utils/tabFingerprint";
import { SongThumb } from "feature/songs/components/SongRow/SongRow";
import { GP_EXTENSIONS } from "feature/songs/services/gp5Parser.service";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { useMediaQuery } from "hooks/useMediaQuery";
import { useTranslation } from "hooks/useTranslation";
import { Check, ExternalLink, FileCheck2, FileDown, TriangleAlert, Trophy } from "lucide-react";
import { useRouter } from "next/router";
import { type DragEvent, useRef, useState } from "react";

interface PlayAlongDialogProps {
  challengeId: string;
  song: ChallengeSong | null;
  /** The player's place on this song's play-along ranking, if they have one. */
  myRun: ChallengePlayAlongRun | null;
  myPlace: number | null;
  playerCount: number;
  onOpenRanking: () => void;
  onClose: () => void;
}

/** What Kostek, in his lawyer's wig, says about each verdict on the file. */
const KOSTEK_LINE = {
  idle: "play_along.kostek",
  match: "play_along.kostek_match",
  mismatch: "play_along.kostek_mismatch",
  unreadable: "play_along.kostek_unreadable",
} as const;

type Verdict = keyof typeof KOSTEK_LINE;

type FileCheck =
  | { status: "idle" }
  /** Keeps the last verdict, so Kostek doesn't start over while a file is read. */
  | { status: "checking"; name: string; lastVerdict: Verdict }
  | { status: "match"; name: string; file: File; trackIndex: number; fingerprint: string }
  | { status: "mismatch" }
  | { status: "unreadable" };

const ACCEPT = GP_EXTENSIONS.join(",");

const StepMark = ({ step, isDone, isCurrent }: { step: number; isDone: boolean; isCurrent: boolean }) => (
  <span
    className={cn(
      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors",
      isDone
        ? "bg-green-500 text-black"
        : isCurrent
          ? "bg-white text-zinc-950"
          : "bg-zinc-800 text-zinc-300",
    )}>
    {isDone ? <Check className='h-4 w-4' strokeWidth={3.5} /> : step}
  </span>
);

/**
 * The way into a play-along run: the exact Guitar Pro file from Ultimate
 * Guitar (riff.quest never hands it out itself), checked against the one the
 * admin linked, then the run over the YouTube backing. The white key is always
 * the next thing to do. Phones are left out — the video needs room next to the
 * tab.
 */
export const PlayAlongDialog = ({
  challengeId,
  song,
  myRun,
  myPlace,
  playerCount,
  onOpenRanking,
  onClose,
}: PlayAlongDialogProps) => {
  const { t } = useTranslation("challenges");
  const router = useRouter();
  const setFile = usePlayAlongStore((state) => state.setFile);
  const inputRef = useRef<HTMLInputElement>(null);
  const [check, setCheck] = useState<FileCheck>({ status: "idle" });
  const [hasOpenedTab, setHasOpenedTab] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastSongId, setLastSongId] = useState<string | null>(null);
  // Same line the session itself switches to its phone layout on.
  const isPhone = useMediaQuery("(max-width: 767px), (max-height: 500px)");

  // A different song starts from an empty drop zone — unless its file was
  // already picked this visit, so another run needs no second drop.
  if (song && song.songId !== lastSongId) {
    setLastSongId(song.songId);
    setHasOpenedTab(false);
    const kept = usePlayAlongStore.getState().file;
    setCheck(
      kept && kept.songId === song.songId && kept.challengeId === challengeId
        ? {
            status: "match",
            name: kept.file.name,
            file: kept.file,
            trackIndex: kept.trackIndex,
            fingerprint: kept.fingerprint,
          }
        : { status: "idle" },
    );
  }

  const playAlong = song?.playAlong;
  const verdict: Verdict = check.status === "checking" ? check.lastVerdict : check.status;
  const isMatch = check.status === "match";
  const isRejected = check.status === "mismatch" || check.status === "unreadable";
  const hasTab = hasOpenedTab || verdict !== "idle";

  const checkFile = async (file: File) => {
    if (!playAlong) return;
    setCheck({ status: "checking", name: file.name, lastVerdict: verdict });
    try {
      const parsed = await parseTabFile(file);
      const trackIndex = findMatchingTrack(parsed.tracks, playAlong.fingerprint, playAlong.trackIndex);
      if (trackIndex < 0) {
        setCheck({ status: "mismatch" });
        return;
      }
      setCheck({
        status: "match",
        name: file.name,
        file,
        trackIndex,
        fingerprint: tabFingerprint(parsed.tracks[trackIndex].measures),
      });
    } catch {
      setCheck({ status: "unreadable" });
    }
  };

  const pickFile = () => inputRef.current?.click();

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setIsDragging(true);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void checkFile(file);
  };

  const startRun = () => {
    if (!song || check.status !== "match") return;
    setFile({
      challengeId,
      songId: song.songId,
      file: check.file,
      trackIndex: check.trackIndex,
      fingerprint: check.fingerprint,
    });
    onClose();
    void router.push(`/practice/challenge/${song.songId}`);
  };

  return (
    <Dialog open={!!song && !!playAlong} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='flex flex-col gap-7 bg-zinc-950 sm:max-w-xl'>
        <DialogHeader className='flex-row items-center gap-4 space-y-0 pr-12 text-left'>
          <SongThumb coverUrl={song?.coverUrl} className='h-[72px] w-[72px] md:h-[72px] md:w-[72px]' />
          <div className='min-w-0 flex-1'>
            <p className='text-[13px] font-semibold text-zinc-400'>{t("play_along.title")}</p>
            <DialogTitle translate='no' className='mt-1 text-[22px] font-bold leading-tight text-white'>
              {song?.title}
            </DialogTitle>
            <p translate='no' className='mt-0.5 truncate text-sm font-medium text-zinc-400'>
              {song?.artist}
            </p>
          </div>
        </DialogHeader>

        {isPhone ? (
          <p className='rounded-lg bg-zinc-900/60 px-4 py-6 text-center text-sm font-medium text-zinc-400'>
            {t("play_along.needs_computer")}
          </p>
        ) : (
          <>
            {/* The gavel reaches past Kostek's own box, hence the wide gap. */}
            <KostekSays
              mood='lawyer'
              text={t(KOSTEK_LINE[verdict])}
              className='gap-8'
              kostekClassName='h-24'
              bubbleClassName='w-full max-w-none py-3.5 text-[15px] font-semibold leading-snug'
              bubbleSlotClassName='min-w-0 flex-1'
            />

            <ol className='space-y-6'>
              <li className='flex items-center gap-4'>
                <StepMark step={1} isDone={hasTab} isCurrent />
                <div className='min-w-0 flex-1'>
                  <p className='text-[15px] font-bold leading-snug text-white'>
                    {t("play_along.step_download")}
                  </p>
                  <p className='mt-0.5 truncate text-[13px] font-medium text-zinc-400'>
                    {t("play_along.step_download_hint", { track: playAlong?.trackName })}
                  </p>
                </div>
                <Button
                  asChild
                  variant={!hasTab || isRejected ? "default" : "ghost"}
                  className='shrink-0'>
                  <a
                    href={playAlong?.tabUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    onClick={() => setHasOpenedTab(true)}>
                    {t("play_along.open_ug")}
                    <ExternalLink />
                  </a>
                </Button>
              </li>

              <li className='flex items-start gap-4'>
                <StepMark step={2} isDone={isMatch} isCurrent={hasTab} />
                <div className='min-w-0 flex-1 space-y-3'>
                  <p className='text-[15px] font-bold leading-8 text-white'>{t("play_along.step_drop")}</p>
                  <div onDragOver={onDragOver} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}>
                    {isMatch ? (
                      <div
                        className={cn(
                          "flex h-16 items-center gap-3.5 rounded-lg pl-5 pr-4 transition-colors",
                          isDragging ? "bg-emerald-500/20" : "bg-emerald-500/10",
                        )}>
                        <FileCheck2 className='h-5 w-5 shrink-0 text-emerald-400' />
                        <span translate='no' className='min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100'>
                          {check.name}
                        </span>
                        <Button size='sm' variant='ghost' onClick={pickFile} className='shrink-0'>
                          {t("play_along.change")}
                        </Button>
                      </div>
                    ) : (
                      <button
                        type='button'
                        onClick={pickFile}
                        className={cn(
                          "flex h-20 w-full items-center gap-3.5 rounded-lg px-5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                          isRejected
                            ? "bg-amber-500/10 text-amber-300 hover:bg-amber-500/15"
                            : "bg-zinc-800/50 text-zinc-300 hover:bg-zinc-800",
                          isDragging && (isRejected ? "bg-amber-500/20" : "bg-zinc-700/60 text-white"),
                        )}>
                        {isRejected ? (
                          <TriangleAlert className='h-5 w-5 shrink-0' />
                        ) : (
                          <FileDown className='h-6 w-6 shrink-0' />
                        )}
                        {check.status === "checking" ? (
                          <span className='min-w-0 flex-1'>
                            <span translate='no' className='block truncate'>
                              {check.name}
                            </span>
                            <span className='mt-0.5 block text-[13px] font-medium text-zinc-400'>
                              {t("play_along.checking")}
                            </span>
                          </span>
                        ) : (
                          <span className='min-w-0 flex-1'>
                            {t(isRejected ? "play_along.drop_again" : "play_along.drop_here")}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            </ol>

            <input
              ref={inputRef}
              type='file'
              accept={ACCEPT}
              className='hidden'
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void checkFile(file);
              }}
            />
          </>
        )}

        <div className='flex items-center justify-between gap-4'>
          <Button size='lg' variant='ghost' onClick={onOpenRanking} className='px-4'>
            <Trophy />
            <span className='tabular-nums'>
              {myRun && myPlace
                ? t("play_along.your_place", {
                    place: myPlace,
                    count: playerCount,
                    accuracy: myRun.bestAccuracy.toFixed(1),
                  })
                : t("play_along.ranking")}
            </span>
          </Button>
          {!isPhone && (
            <Button size='lg' variant={isMatch ? "default" : "ghost"} disabled={!isMatch} onClick={startRun}>
              {t("play_along.start")}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
