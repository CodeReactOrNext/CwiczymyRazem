import { cn } from "assets/lib/utils";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { useState } from "react";

/** How much of the row the video takes, in percent. */
export const DEFAULT_SPLIT = 62;
const MIN_SPLIT = 30;
const MAX_SPLIT = 80;
const KEY_STEP = 2;
const STORAGE_KEY = "rq_course_player_split";

const clampSplit = (percent: number) => Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, percent));

/** The split the player last left, or the default. */
export const readStoredSplit = (): number => {
  if (typeof window === "undefined") return DEFAULT_SPLIT;
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    return stored >= MIN_SPLIT && stored <= MAX_SPLIT ? stored : DEFAULT_SPLIT;
  } catch {
    return DEFAULT_SPLIT;
  }
};

const storeSplit = (percent: number) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Math.round(percent)));
  } catch {
    // Storage blocked: the split just won't be remembered.
  }
};

interface SplitHandleProps {
  value: number;
  onChange: (percent: number) => void;
  /** The row being divided; the handle measures its drag against it. */
  containerRef: RefObject<HTMLElement | null>;
  label: string;
  /** Tells the row a drag is on, so the video and a PDF don't swallow the pointer. */
  onDraggingChange: (isDragging: boolean) => void;
}

/**
 * The bar between the video and the panel beside it. Drag it, or use the
 * arrow keys, to give the video or an open sheet more room; a double click
 * puts it back. The choice is remembered on this device.
 */
export const SplitHandle = ({ value, onChange, containerRef, label, onDraggingChange }: SplitHandleProps) => {
  const [isDragging, setIsDragging] = useState(false);

  const setDragging = (dragging: boolean) => {
    setIsDragging(dragging);
    onDraggingChange(dragging);
  };

  const commit = (percent: number) => {
    const next = clampSplit(percent);
    onChange(next);
    storeSplit(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const row = containerRef.current;
    if (!isDragging || !row) return;
    const rect = row.getBoundingClientRect();
    if (rect.width > 0) onChange(clampSplit(((event.clientX - rect.left) / rect.width) * 100));
  };

  const onPointerUp = () => {
    if (!isDragging) return;
    setDragging(false);
    storeSplit(value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") commit(value - KEY_STEP);
    else if (event.key === "ArrowRight") commit(value + KEY_STEP);
    else if (event.key === "Home") commit(MIN_SPLIT);
    else if (event.key === "End") commit(MAX_SPLIT);
    else return;
    event.preventDefault();
  };

  return (
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={label}
      aria-valuemin={MIN_SPLIT}
      aria-valuemax={MAX_SPLIT}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => commit(DEFAULT_SPLIT)}
      onKeyDown={onKeyDown}
      className='group hidden w-5 shrink-0 cursor-col-resize touch-none items-center justify-center self-stretch rounded focus-visible:outline-none lg:flex'>
      <span
        className={cn(
          "h-14 w-1 rounded-full transition-colors group-hover:bg-zinc-400 group-focus-visible:bg-zinc-300",
          isDragging ? "bg-zinc-300" : "bg-zinc-700",
        )}
      />
    </div>
  );
};
