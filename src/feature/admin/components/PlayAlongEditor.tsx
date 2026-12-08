import { Button } from "assets/components/ui/button";
import { Input } from "assets/components/ui/input";
import { Label } from "assets/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "assets/components/ui/select";
import { cn } from "assets/lib/utils";
import type { PlayAlongDraft } from "feature/admin/hooks/useAdminChallenges";
import type { TempoAnchor } from "feature/backingTrack/utils/tempoMap";
import { createRecordingTempoMap } from "feature/backingTrack/utils/tempoMap";
import type { YouTubeBackingPlayer } from "feature/challenges/hooks/useYouTubeBacking";
import {
  isYouTubePlayerAlive,
  readFromYouTube,
  sendToYouTube,
} from "feature/challenges/hooks/useYouTubeBacking";
import type { ChallengeSong } from "feature/challenges/types/challenge.types";
import {
  isUltimateGuitarTabUrl,
  offsetFromTaps,
  rescaleDuration,
  validatePlayAlong,
  youtubeIdFromLink,
} from "feature/challenges/utils/playAlong";
import {
  EARLIEST_START_MS,
  shiftTempoAnchors,
  startShiftFromTaps,
} from "feature/challenges/utils/playAlongSync";
import {
  findMatchingTrack,
  shortFingerprint,
  tabDurationSec,
  tabFingerprint,
} from "feature/challenges/utils/tabFingerprint";
import { createTempoRulerFromMeasures } from "feature/exercisePlan/views/PracticeSession/hooks/tempoBeatClock";
import type { ParsedGp } from "feature/songs/services/gp5Parser.service";
import { GP_EXTENSIONS } from "feature/songs/services/gp5Parser.service";
import { parseTabFile } from "feature/songs/services/tabFile.service";
import { ExternalLink, FileMusic, Hand, Play, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import YouTube from "react-youtube";

interface PlayAlongEditorProps {
  challengeId: string;
  song: ChallengeSong;
  isSaving: boolean;
  onSave: (playAlong: PlayAlongDraft | null) => Promise<boolean>;
  /** Inside a dialog the panel's own card goes. */
  className?: string;
}

const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** How many beats the preview clicks over the video, from beat 0. */
const PREVIEW_BEATS = 16;

/**
 * Links one board song for play-alongs: its YouTube video, the Ultimate
 * Guitar page players download the file from, and that file itself — read
 * here only to fingerprint the track and measure it; it is never uploaded.
 * Then where the tab's first beat sits in the video, tapped by ear. A band
 * that drifts is synced bar by bar in the tab sync tool instead (Sync on the
 * board), which saves straight to the song; here that sync can only be moved
 * as a whole.
 */
export const PlayAlongEditor = ({
  challengeId,
  song,
  isSaving,
  onSave,
  className,
}: PlayAlongEditorProps) => {
  const saved = song.playAlong;
  const [youtubeLink, setYoutubeLink] = useState(
    saved ? `https://youtu.be/${saved.youtubeId}` : "",
  );
  const [tabUrl, setTabUrl] = useState(saved?.tabUrl ?? "");
  const [parsed, setParsed] = useState<{ name: string; gp: ParsedGp } | null>(
    null,
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const [trackIndex, setTrackIndex] = useState(saved?.trackIndex ?? 0);
  const [bpmText, setBpmText] = useState(saved ? String(saved.bpm) : "");
  const [offsetMs, setOffsetMs] = useState(saved?.offsetMs ?? 0);
  /** What is being typed into the start field — "-" is no number yet. */
  const [offsetText, setOffsetText] = useState<string | null>(null);
  const [taps, setTaps] = useState<number[]>([]);
  const [anchors, setAnchors] = useState<TempoAnchor[]>(
    saved?.tempoAnchors ?? [],
  );
  const [syncDurationSec, setSyncDurationSec] = useState<number | null>(
    saved?.tempoAnchors?.length ? saved.durationSec : null,
  );
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const isSynced = anchors.length > 0;
  const fileRef = useRef<HTMLInputElement>(null);
  const playerRef = useRef<YouTubeBackingPlayer | null>(null);
  const audioRef = useRef<AudioContext | null>(null);

  const youtubeId = youtubeIdFromLink(youtubeLink);
  const bpm = Number(bpmText.replace(",", "."));

  // What the file says, or — without a new file — what was saved before.
  const track = parsed?.gp.tracks[trackIndex];
  const fromFile = useMemo(() => {
    if (!track) return null;
    return {
      trackName: track.name,
      fingerprint: tabFingerprint(track.measures),
      barCount: track.measures.length,
      durationSec: bpm > 0 ? tabDurationSec(track.measures, bpm) : 0,
    };
  }, [track, bpm]);
  const baseFacts =
    fromFile ??
    (saved
      ? {
          trackName: saved.trackName,
          fingerprint: saved.fingerprint,
          barCount: saved.barCount,
          durationSec: rescaleDuration(saved.durationSec, saved.bpm, bpm),
        }
      : null);
  // Synced, the pass lasts as long as the band takes, not the tab's tempo.
  const tabFacts =
    baseFacts && isSynced && syncDurationSec
      ? { ...baseFacts, durationSec: syncDurationSec }
      : baseFacts;

  const draft: Partial<PlayAlongDraft> = {
    youtubeId: youtubeId ?? undefined,
    tabUrl: tabUrl.trim(),
    trackIndex,
    offsetMs,
    bpm: Math.round(bpm * 100) / 100,
    ...(tabFacts ?? {}),
    durationSec: tabFacts
      ? Math.round(tabFacts.durationSec * 10) / 10
      : undefined,
    tempoAnchors: isSynced ? anchors : undefined,
  };
  const problem = validatePlayAlong(draft);

  const removeSync = () => {
    setAnchors([]);
    setSyncDurationSec(null);
    setSyncNote(null);
  };

  const onFile = async (file: File) => {
    setFileError(null);
    try {
      const gp = await parseTabFile(file);
      setParsed({ name: file.name, gp });
      // Another tab has other bars: pins made on the old one mean nothing in it.
      if (
        saved &&
        isSynced &&
        findMatchingTrack(gp.tracks, saved.fingerprint, saved.trackIndex) < 0
      ) {
        removeSync();
        setSyncNote("That's a different tab, so its bars need syncing again.");
      }
      // The admin's own pick wins when the file has that track; otherwise the first guitar.
      const keep = saved && gp.tracks[saved.trackIndex] ? saved.trackIndex : 0;
      setTrackIndex(keep);
      if (!bpmText) setBpmText(String(gp.tempo));
    } catch {
      setParsed(null);
      setFileError("Couldn't read that file");
    }
  };

  // The start moves the whole sync with it, so a nudge never bends the curve.
  const moveStart = (nextMs: number) => {
    const next = Math.max(EARLIEST_START_MS, nextMs);
    if (isSynced)
      setAnchors((current) => shiftTempoAnchors(current, next - offsetMs));
    setOffsetMs(next);
  };

  // ── Sync: tap along with the tab's first beats ─────────────────────────────
  const tap = async () => {
    const time = await readFromYouTube(playerRef.current, (alive) =>
      alive.getCurrentTime(),
    );
    if (time === null) return;
    const next = [...taps, time];
    setTaps(next);
    if (isSynced) {
      // Measured against where the sync is now, so every tap refines the last.
      const map = createRecordingTempoMap({
        anchors,
        offsetMs,
        sourceBpm: bpm,
      });
      const shift = startShiftFromTaps(next, map.secForBeat);
      if (shift !== null) moveStart(offsetMs + shift);
      return;
    }
    const offset = offsetFromTaps(next, bpm);
    if (offset !== null) setOffsetMs(offset);
  };

  const startTapping = async () => {
    const player = playerRef.current;
    if (!isYouTubePlayerAlive(player)) return;
    setTaps([]);
    // A little before the saved spot, so the first beats can be met.
    sendToYouTube(player, (alive) =>
      alive.seekTo(Math.max(0, offsetMs / 1000 - 3), true),
    );
    sendToYouTube(player, (alive) => alive.playVideo());
  };

  // Clicks the tab's beats over the video from just before beat 0 — heard
  // together, they show whether the offset sits on the beat. With the file
  // loaded they follow its tempo changes, as the run will.
  const preview = async () => {
    const player = playerRef.current;
    if (!isYouTubePlayerAlive(player) || !(bpm > 0)) return;
    const beatSec = 60 / bpm;
    const ruler = track ? createTempoRulerFromMeasures(track.measures) : null;
    const syncedMap = isSynced
      ? createRecordingTempoMap({ anchors, offsetMs, sourceBpm: bpm })
      : null;
    const beatAt = (beat: number) =>
      syncedMap
        ? syncedMap.secForBeat(beat)
        : offsetMs / 1000 + (ruler ? ruler.toWarped(beat) : beat) * beatSec;
    const startSec = Math.max(0, offsetMs / 1000 - 2 * beatSec);
    sendToYouTube(player, (alive) => alive.seekTo(startSec, true));
    sendToYouTube(player, (alive) => alive.playVideo());
    const ctx = audioRef.current ?? new AudioContext();
    audioRef.current = ctx;
    await ctx.resume();
    // Wait for the video to run before reading its clock.
    for (let tries = 0; tries < 40; tries += 1) {
      if (
        (await readFromYouTube(player, (alive) => alive.getPlayerState())) === 1
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const videoNow = await readFromYouTube(player, (alive) =>
      alive.getCurrentTime(),
    );
    if (videoNow === null) return;
    const audioNow = ctx.currentTime;
    for (let beat = 0; beat < PREVIEW_BEATS; beat += 1) {
      const at = beatAt(beat) - videoNow;
      if (at < 0) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = beat % 4 === 0 ? 1500 : 1000;
      gain.gain.setValueAtTime(0.4, audioNow + at);
      gain.gain.exponentialRampToValueAtTime(0.001, audioNow + at + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(audioNow + at);
      osc.stop(audioNow + at + 0.06);
    }
  };

  useEffect(() => () => void audioRef.current?.close(), []);

  const save = (asDraft: boolean) => {
    if (problem) return;
    void onSave({
      ...(draft as PlayAlongDraft),
      ...(asDraft ? { draft: true } : {}),
    }).then((ok) => ok && setTaps([]));
  };

  return (
    <div className={cn("space-y-6 rounded-lg bg-zinc-900/40 p-6", className)}>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <div className='min-w-0'>
          <p className='truncate text-base font-bold text-white'>
            {song.title}
          </p>
          <p className='truncate text-sm text-zinc-500'>{song.artist}</p>
        </div>
        <span
          className={cn(
            "rounded-md px-2 py-1 text-xs font-bold",
            saved?.draft
              ? "bg-amber-500/15 text-amber-300"
              : saved
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-zinc-800 text-zinc-400",
          )}>
          {saved?.draft
            ? "Draft — hidden from players"
            : saved
              ? "Play along on"
              : "No play along"}
        </span>
      </header>

      <div className='grid gap-4 sm:grid-cols-2'>
        <div className='space-y-2'>
          <Label htmlFor={`yt-${song.songId}`}>YouTube video</Label>
          <Input
            id={`yt-${song.songId}`}
            value={youtubeLink}
            onChange={(event) => setYoutubeLink(event.target.value)}
            placeholder='https://youtu.be/…'
          />
          {youtubeLink && !youtubeId && (
            <p className='text-xs text-amber-300'>Not a YouTube link</p>
          )}
        </div>
        <div className='space-y-2'>
          <Label htmlFor={`ug-${song.songId}`}>Ultimate Guitar tab page</Label>
          <div className='flex gap-2'>
            <Input
              id={`ug-${song.songId}`}
              value={tabUrl}
              onChange={(event) => setTabUrl(event.target.value)}
              placeholder='https://www.ultimate-guitar.com/tab/…'
            />
            {isUltimateGuitarTabUrl(tabUrl) && (
              <Button asChild size='icon' variant='ghost' className='shrink-0'>
                <a
                  href={tabUrl.trim()}
                  target='_blank'
                  rel='noopener noreferrer'
                  aria-label='Open the tab page'>
                  <ExternalLink />
                </a>
              </Button>
            )}
          </div>
          {tabUrl && !isUltimateGuitarTabUrl(tabUrl) && (
            <p className='text-xs text-amber-300'>
              Needs an ultimate-guitar.com/tab/… link
            </p>
          )}
        </div>
      </div>

      {/* The file from that page — the same one every player will download. */}
      <div className='space-y-3'>
        <Label>Guitar Pro file from that page</Label>
        <div className='flex flex-wrap items-center gap-3'>
          <Button variant='ghost' onClick={() => fileRef.current?.click()}>
            <FileMusic />
            {parsed
              ? parsed.name
              : saved
                ? "Replace the file"
                : "Pick the file"}
          </Button>
          {parsed && parsed.gp.tracks.length > 1 && (
            <Select
              value={String(trackIndex)}
              onValueChange={(value) => setTrackIndex(Number(value))}>
              <SelectTrigger className='w-64'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {parsed.gp.tracks.map((entry, index) => (
                  <SelectItem key={index} value={String(index)}>
                    {index + 1}. {entry.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {fileError && <p className='text-xs text-amber-300'>{fileError}</p>}
        {tabFacts && (
          <p className='text-xs text-zinc-500'>
            {tabFacts.trackName} · {tabFacts.barCount} bars · fingerprint{" "}
            <span className='font-mono text-zinc-300'>
              {shortFingerprint(tabFacts.fingerprint)}
            </span>
            {tabFacts.durationSec > 0 && (
              <>
                {" "}
                · {formatDuration(tabFacts.durationSec)} at {bpm} BPM
              </>
            )}
          </p>
        )}
        <input
          ref={fileRef}
          type='file'
          accept={GP_EXTENSIONS.join(",")}
          className='hidden'
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void onFile(file);
          }}
        />
      </div>

      {/* Tempo and where the tab starts in the video. */}
      <div className='grid gap-6 lg:grid-cols-[auto_1fr]'>
        <div className='overflow-hidden rounded-lg bg-black'>
          {youtubeId ? (
            <YouTube
              videoId={youtubeId}
              opts={{
                width: "400",
                height: "225",
                playerVars: { rel: 0, modestbranding: 1 },
              }}
              onReady={(event) => {
                const player = event.target as YouTubeBackingPlayer;
                if (isYouTubePlayerAlive(player)) playerRef.current = player;
              }}
            />
          ) : (
            <div className='flex h-[225px] w-[400px] max-w-full items-center justify-center text-sm text-zinc-600'>
              Paste the YouTube link first
            </div>
          )}
        </div>

        <div className='space-y-5'>
          <div className='grid grid-cols-2 gap-4'>
            <div className='space-y-2'>
              <Label htmlFor={`bpm-${song.songId}`}>Video tempo (BPM)</Label>
              <Input
                id={`bpm-${song.songId}`}
                inputMode='decimal'
                value={bpmText}
                onChange={(event) => setBpmText(event.target.value)}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor={`offset-${song.songId}`}>
                Tab starts at (ms)
              </Label>
              <div className='flex gap-1'>
                <Button
                  size='icon'
                  variant='ghost'
                  onClick={() => moveStart(offsetMs - 10)}>
                  −
                </Button>
                <Input
                  id={`offset-${song.songId}`}
                  value={offsetText ?? offsetMs}
                  onChange={(event) => {
                    const text = event.target.value;
                    setOffsetText(text);
                    if (text.trim() && Number.isFinite(Number(text)))
                      moveStart(Number(text));
                  }}
                  onBlur={() => setOffsetText(null)}
                />
                <Button
                  size='icon'
                  variant='ghost'
                  onClick={() => moveStart(offsetMs + 10)}>
                  +
                </Button>
              </div>
            </div>
          </div>

          {isSynced ? (
            <div className='flex items-center justify-between gap-3 rounded-lg bg-emerald-500/10 px-4 py-3'>
              <p className='text-xs font-semibold text-emerald-300'>
                Synced bar by bar · {anchors.length}{" "}
                {anchors.length === 1 ? "pin" : "pins"}. If the video starts at
                another moment than your recording, tap bar 1 and the whole sync
                moves.
              </p>
              <Button
                size='sm'
                variant='ghost'
                className='shrink-0'
                onClick={removeSync}>
                Remove sync
              </Button>
            </div>
          ) : (
            <p className='text-xs text-zinc-500'>
              A band that keeps one tempo: start the video and tap along with
              the first beats of bar 1. A band that drifts: save a draft, then
              press Sync on the board. Preview clicks the tab&apos;s beats over
              the video.
            </p>
          )}
          {syncNote && <p className='text-xs text-amber-300'>{syncNote}</p>}

          <div className='flex flex-wrap gap-2'>
            <Button
              variant='ghost'
              disabled={!youtubeId}
              onClick={() => void startTapping()}>
              <Play />
              Play from a bit before
            </Button>
            <Button
              variant='ghost'
              disabled={!youtubeId || !(bpm > 0)}
              onClick={() => void tap()}>
              <Hand />
              Tap the beat{taps.length > 0 ? ` (${taps.length})` : ""}
            </Button>
            <Button
              variant='ghost'
              disabled={!youtubeId || !(bpm > 0)}
              onClick={() => void preview()}>
              Preview with clicks
            </Button>
          </div>
        </div>
      </div>

      <footer className='flex flex-wrap items-center justify-between gap-3'>
        <p
          className={cn(
            "text-xs",
            problem ? "text-amber-300" : "text-zinc-500",
          )}>
          {problem ??
            (saved && !saved.draft
              ? `Live on ${challengeId}`
              : "Players see it once you publish")}
        </p>
        <div className='flex gap-2'>
          {saved && (
            <Button
              variant='ghost'
              disabled={isSaving}
              onClick={() => void onSave(null)}>
              <Trash2 />
              Remove
            </Button>
          )}
          {(!saved || saved.draft) && (
            <Button
              variant='ghost'
              disabled={!!problem || isSaving}
              onClick={() => save(true)}>
              Save draft
            </Button>
          )}
          <Button
            disabled={!!problem}
            loading={isSaving}
            onClick={() => save(false)}>
            {saved && !saved.draft ? "Save" : "Publish"}
          </Button>
        </div>
      </footer>
    </div>
  );
};
