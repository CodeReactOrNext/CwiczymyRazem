import { type RefObject, useEffect, useMemo, useRef } from "react";

import { createTempoRuler, type TempoPoint } from "../hooks/tempoBeatClock";
import { STAGE_GLASS_BOTTOM_PX } from "./stageModeStore";

function clock(beats: number, bpm: number) {
  const seconds = Math.floor((beats * 60) / bpm);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

interface StageProgressProps {
  beatRef: RefObject<number>;
  restingBeat: number;
  playing: boolean;
  tempoMap: TempoPoint[];
  totalBeats: number;
  bpm: number;
}

export function StageProgress({
  beatRef,
  restingBeat,
  playing,
  totalBeats,
  tempoMap,
  bpm,
}: StageProgressProps) {
  const ruler = useMemo(
    () => createTempoRuler(tempoMap, totalBeats),
    [tempoMap, totalBeats],
  );
  const elapsed = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!(totalBeats > 0 && bpm > 0)) return undefined;
    // Follow the same clock as the minimap without rendering the session on every beat.
    const update = () => {
      const beat = Math.min(
        totalBeats,
        Math.max(0, playing ? beatRef.current : restingBeat),
      );
      const warped = ruler.toWarped(beat);
      const time = clock(warped, bpm);
      if (elapsed.current && elapsed.current.textContent !== time)
        elapsed.current.textContent = time;
      if (fill.current)
        fill.current.style.transform =
          "scaleX(" + warped / ruler.totalWarped + ")";
    };
    update();
    if (!playing) return undefined;
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [beatRef, restingBeat, playing, totalBeats, bpm, ruler]);

  if (!(totalBeats > 0 && bpm > 0)) return null;
  return (
    <div
      className='pointer-events-none absolute inset-x-8 bottom-0 flex items-center justify-between text-xs font-medium tabular-nums text-zinc-400'
      style={{ height: STAGE_GLASS_BOTTOM_PX }}>
      <div className='absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-full bg-white/10'>
        <div
          ref={fill}
          className='h-full origin-left bg-zinc-300 motion-safe:transition-transform motion-safe:duration-fast motion-safe:ease-linear'
        />
      </div>
      <span ref={elapsed} />
      <span>{clock(ruler.totalWarped, bpm)}</span>
    </div>
  );
}
