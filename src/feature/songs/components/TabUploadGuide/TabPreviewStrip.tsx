import { cn } from "assets/lib/utils";
import { STRING_COLORS } from "feature/exercisePlan/components/CreatePlanDialog/steps/SelectExercisesStep/components/TablaturePreview";
import { motion, useReducedMotion } from "framer-motion";

/** A made-up A minor pentatonic phrase over four bars: [beat, string (1 = high e), fret]. */
const PHRASE = [
  [0, 6, 5], [1, 5, 7], [1.5, 4, 7], [2, 5, 5], [3, 4, 5], [3.5, 4, 7],
  [4, 3, 5], [5, 3, 7], [5.5, 4, 7], [6, 4, 5], [7, 5, 7],
  [8, 6, 5], [9, 5, 7], [9.5, 4, 7], [10, 5, 5], [11, 4, 5], [11.5, 4, 7],
  [12, 3, 7], [13, 2, 5], [14, 3, 5], [15, 4, 7],
] as const;

const BARS = 4;
const BEATS = BARS * 4;
/** Left edge of the drawing in %, so the first and last notes fit. */
const INSET = 3;
const at = (beat: number) => INSET + (beat / BEATS) * (100 - 2 * INSET);
const stringTop = (string: number) => 14 + (string - 1) * 12;

/** The recording's loudness: a hit on every note of the tab, quiet in between. */
const WAVE = Array.from({ length: 72 }, (_, index) => {
  const beat = (index / 72) * BEATS;
  let level = 0.14 + ((index * 37) % 9) / 60;
  for (const [noteBeat] of PHRASE) {
    const since = beat - noteBeat;
    if (since >= 0 && since < 0.9) level += 0.75 * Math.exp(-since / 0.25);
  }
  return Math.min(level, 1);
});

interface TabPreviewStripProps {
  /** What plays under the tab: the instruments inside the file, or the song's recording. */
  variant: "band" | "recording";
  /** Names of the instruments shown for `band`. */
  bandParts?: string[];
  /** Moves the playhead along the recording. */
  playing?: boolean;
  className?: string;
}

/**
 * A small picture of a tab, so the upload dialog shows what each kind of file
 * turns into instead of describing it: the tab over the band from its file, or
 * the same tab lined up with a recording, its notes on the recording's hits.
 */
export const TabPreviewStrip = ({ variant, bandParts = [], playing = false, className }: TabPreviewStripProps) => {
  const reduceMotion = useReducedMotion();

  return (
    // A tab board, dark in either theme, like the session's tablature.
    <div aria-hidden className={cn("force-dark relative h-32 overflow-hidden rounded-lg bg-zinc-950", className)}>
      {[1, 2, 3, 4, 5, 6].map((string) => (
        <span key={string} className='absolute inset-x-0 h-px bg-zinc-800' style={{ top: stringTop(string) }} />
      ))}
      {Array.from({ length: BARS + 1 }, (_, bar) => (
        <span key={bar} className='absolute bottom-12 top-2 w-px bg-zinc-700' style={{ left: `${at(bar * 4)}%` }} />
      ))}
      {PHRASE.map(([beat, string, fret]) => (
        <span
          key={`${beat}-${string}`}
          className='absolute min-w-[18px] -translate-x-1/2 -translate-y-1/2 rounded px-1 text-center text-[11px] font-bold leading-4 text-zinc-950'
          style={{ left: `${at(beat)}%`, top: stringTop(string), backgroundColor: STRING_COLORS[string - 1] }}>
          {fret}
        </span>
      ))}

      {variant === "recording" ? (
        <>
          <div className='absolute bottom-2 flex h-9 items-center gap-px' style={{ left: `${INSET}%`, right: `${INSET}%` }}>
            {WAVE.map((level, index) => (
              <span key={index} className='flex-1 rounded-full bg-zinc-600' style={{ height: `${level * 100}%` }} />
            ))}
          </div>
          {playing && !reduceMotion ? (
            <motion.span
              className='absolute inset-y-0 w-0.5 bg-red-500'
              initial={{ left: `${INSET}%` }}
              animate={{ left: [`${INSET}%`, `${100 - INSET}%`] }}
              transition={{ duration: 6, ease: "linear", repeat: Infinity }}
            />
          ) : (
            <span className='absolute inset-y-0 w-0.5 bg-red-500' style={{ left: "38%" }} />
          )}
        </>
      ) : (
        <div className='absolute bottom-2.5 left-3 flex flex-wrap gap-1.5'>
          {bandParts.map((part) => (
            <span key={part} className='rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300'>
              {part}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
