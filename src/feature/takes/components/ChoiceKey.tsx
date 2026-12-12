import { cn } from "assets/lib/utils";
import type { ReactNode } from "react";

import type { FramePlace, FrameShape, FrameShow } from "../utils/cameraLayout";

const choiceBase =
  "relative flex min-w-0 items-center rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400";
const choiceTone = (selected: boolean) =>
  selected ? "bg-emerald-500/15 text-emerald-200" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700";

/** A choice in a short list — a camera, mirror on or off: picked is green with a dot. */
export function ChoiceKey({
  selected,
  onClick,
  children,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-pressed={selected}
      className={cn(choiceBase, "h-9 gap-2 px-3 text-left text-xs", choiceTone(selected), className)}>
      {selected && <span className='h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400' />}
      <span className='flex min-w-0 items-center gap-[inherit] truncate'>{children}</span>
    </button>
  );
}

/** A choice drawn above its name — what to record, where the neck goes: the picture says it before the word. */
export function PictureChoice({
  selected,
  onClick,
  picture,
  label,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  picture: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-pressed={selected}
      className={cn(choiceBase, "flex-col justify-center gap-1.5 px-2", choiceTone(selected), className)}>
      {selected && <span className='absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400' />}
      {picture}
      <span className='max-w-full truncate'>{label}</span>
    </button>
  );
}

type Glyph = FrameShow | FramePlace | FrameShape;

/** A small drawing of one layout choice. */
export function LayoutGlyph({ of }: { of: Glyph }) {
  const frame = <rect x='1' y='1' width='30' height='20' rx='3' fill='none' stroke='currentColor' strokeWidth='1.5' />;
  return (
    <svg viewBox='0 0 32 22' className='h-5 w-8 shrink-0' aria-hidden>
      {of === "neck" && (
        <>
          <rect x='2' y='7' width='28' height='9' rx='1.5' fill='currentColor' opacity='0.35' />
          <path d='M8 7v9M14 7v9M20 7v9M26 7v9' stroke='currentColor' strokeWidth='1.5' />
          <circle cx='17' cy='11.5' r='2.2' fill='currentColor' />
        </>
      )}
      {of === "tab" && (
        <>
          <path d='M2 6h28M2 11h28M2 16h28' stroke='currentColor' strokeWidth='1.5' opacity='0.6' />
          <rect x='8' y='8.5' width='5' height='5' rx='1' fill='currentColor' />
          <rect x='19' y='3.5' width='5' height='5' rx='1' fill='currentColor' />
        </>
      )}
      {of === "none" && (
        <>
          {frame}
          <circle cx='16' cy='8' r='3.2' fill='currentColor' />
          <path d='M9.5 19.5c0-3.6 2.9-5.6 6.5-5.6s6.5 2 6.5 5.6' fill='currentColor' />
        </>
      )}
      {of === "above" && (
        <>
          {frame}
          <rect x='1' y='1' width='30' height='7' rx='2' fill='currentColor' />
        </>
      )}
      {of === "below" && (
        <>
          {frame}
          <rect x='1' y='14' width='30' height='7' rx='2' fill='currentColor' />
        </>
      )}
      {of === "over" && (
        <>
          {frame}
          <rect x='5' y='13' width='22' height='5' rx='1.5' fill='currentColor' />
        </>
      )}
      {of === "wide" && <rect x='2' y='3.5' width='28' height='15' rx='2.5' fill='none' stroke='currentColor' strokeWidth='1.8' />}
      {of === "tall" && <rect x='10.5' y='1' width='11' height='20' rx='2.5' fill='none' stroke='currentColor' strokeWidth='1.8' />}
    </svg>
  );
}
