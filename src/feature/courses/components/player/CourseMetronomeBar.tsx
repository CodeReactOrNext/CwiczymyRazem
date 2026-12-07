import { Button } from "assets/components/ui/button";
import { Slider } from "assets/components/ui/slider";
import { cn } from "assets/lib/utils";
import { useMetronomeBeat } from "feature/exercisePlan/components/Metronome/hooks/metronomeBeat";
import { useDeviceMetronome } from "feature/exercisePlan/components/Metronome/hooks/useDeviceMetronome";
import { useTranslation } from "hooks/useTranslation";
import { Minus, Pause, Play, Plus, X } from "lucide-react";
import { useRef, useState } from "react";

const ON_KEY = "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200";
const BEAT_CHOICES = [2, 3, 4, 5, 6, 7];
// Taps further apart than this start a new count.
const TAP_RESET_MS = 2000;
const TAPS_AVERAGED = 4;

interface CourseMetronomeBarProps {
  /** Takes the bar away; the click stops with it (the hook closes its audio on unmount). */
  onClose: () => void;
  /** The click started: whatever else is sounding may want to know. */
  onStart?: () => void;
}

/**
 * The lesson player's metronome: one quiet row under the video controls.
 * Tempo by −/+, by typing, by the slider or by tapping; beats per bar on one
 * key. The full metronome of the Free Timer was a whole panel of settings
 * under the video, which is more than playing along to a lesson needs.
 */
export const CourseMetronomeBar = ({ onClose, onStart }: CourseMetronomeBarProps) => {
  const { t } = useTranslation(["courses", "timer"]);
  const metronome = useDeviceMetronome({ initialBpm: 100 });
  const { bpm, minBpm, maxBpm, setBpm, isPlaying, accentPattern } = metronome;
  const currentBeat = useMetronomeBeat(metronome.beat);
  const [draft, setDraft] = useState<string | null>(null);
  const tapsRef = useRef<number[]>([]);

  const clamp = (value: number) => Math.min(maxBpm, Math.max(minBpm, Math.round(value)));

  const toggle = () => {
    if (isPlaying) {
      metronome.stopMetronome();
      return;
    }
    metronome.startMetronome({ skipCountIn: true });
    onStart?.();
  };

  const commitDraft = () => {
    const value = Number(draft);
    if (draft !== null && Number.isFinite(value) && value > 0) setBpm(clamp(value));
    setDraft(null);
  };

  const tap = () => {
    const now = performance.now();
    const taps = tapsRef.current;
    if (taps.length > 0 && now - taps[taps.length - 1] > TAP_RESET_MS) taps.length = 0;
    taps.push(now);
    if (taps.length > TAPS_AVERAGED + 1) taps.shift();
    if (taps.length < 2) return;
    const average = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    setBpm(clamp(60000 / average));
  };

  const beats = accentPattern.length;
  const cycleBeats = () => {
    const index = BEAT_CHOICES.indexOf(beats);
    metronome.setBeatsPerBar(BEAT_CHOICES[(index + 1) % BEAT_CHOICES.length] ?? 4);
  };

  return (
    <div
      role='group'
      aria-label={t("courses:player.metronome")}
      className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-zinc-900 px-3 py-2.5'>
      <Button
        variant='ghost'
        size='icon-sm'
        onClick={toggle}
        aria-pressed={isPlaying}
        aria-label={t(isPlaying ? "timer:metronome.stop" : "timer:metronome.start")}
        className={cn(isPlaying && ON_KEY)}>
        {isPlaying ? <Pause fill='currentColor' /> : <Play fill='currentColor' />}
      </Button>

      <div className='flex items-center gap-1'>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={() => setBpm(clamp(bpm - 1))}
          aria-label={t("courses:metronome.slower")}>
          <Minus />
        </Button>
        <label className='flex items-baseline gap-1 px-1'>
          <input
            translate='no'
            inputMode='numeric'
            aria-label={t("courses:metronome.tempo")}
            value={draft ?? String(bpm)}
            onFocus={(event) => {
              setDraft(String(bpm));
              event.currentTarget.select();
            }}
            onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 3))}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                setDraft(null);
                event.currentTarget.blur();
              }
            }}
            className='w-10 rounded bg-transparent text-right text-base font-semibold tabular-nums text-zinc-50 focus-visible:bg-zinc-800 focus-visible:outline-none'
          />
          <span className='text-[13px] text-zinc-400'>BPM</span>
        </label>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={() => setBpm(clamp(bpm + 1))}
          aria-label={t("courses:metronome.faster")}>
          <Plus />
        </Button>
      </div>

      <Slider
        aria-label={t("courses:metronome.tempo")}
        value={[bpm]}
        min={minBpm}
        max={maxBpm}
        step={1}
        onValueChange={([value]) => setBpm(value)}
        className='hidden w-36 sm:flex'
      />

      <Button variant='ghost' size='sm' onClick={tap}>
        {t("courses:metronome.tap")}
      </Button>

      <Button
        variant='ghost'
        size='sm'
        onClick={cycleBeats}
        aria-label={t("courses:metronome.beats_label", { count: beats })}
        className='gap-2'>
        <span aria-hidden='true' className='flex items-center gap-1'>
          {accentPattern.map((level, index) => (
            <span
              key={index}
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isPlaying && index === currentBeat
                  ? "bg-emerald-300"
                  : level === 2
                    ? "bg-zinc-300"
                    : level === 0
                      ? "bg-zinc-700"
                      : "bg-zinc-500",
              )}
            />
          ))}
        </span>
        <span className='tabular-nums'>{t("courses:metronome.beats", { count: beats })}</span>
      </Button>

      <Button
        variant='ghost'
        size='icon-sm'
        onClick={onClose}
        aria-label={t("courses:metronome.close")}
        className='ml-auto'>
        <X />
      </Button>
    </div>
  );
};
