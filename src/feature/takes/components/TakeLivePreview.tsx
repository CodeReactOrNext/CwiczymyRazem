import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { formatClock, useElapsedSeconds } from "../hooks/useTakeClock";
import { runningTakePicture } from "../services/takeController";
import { useTakeStore } from "../store/takeStore";
import { placeLivePreview } from "../utils/livePreviewPlace";
import type { Box, Size } from "../utils/takeFrame";
import { findTakeRegion } from "../utils/takeFrame";

/** The picture's widest and tallest on screen; a smaller one is tried before giving up. */
const SIZES = [
  { width: 288, height: 240 },
  { width: 200, height: 170 },
];
/** The row above the picture (32 + an 8 gap) and the padding around both. */
const PADDING = 10;
const CHROME_HEIGHT = 32 + 8 + PADDING * 2;
/** Narrow enough for a tall picture, wide enough for the clock and Stop. */
const MIN_WIDTH = 208;
/** The copy runs at about 30 fps: enough to see yourself in frame. */
const COPY_EVERY_MS = 33;

function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/** The picture's size on screen, kept to its shape inside one of SIZES. */
function fitPicture(picture: Size, limit: Size): Size {
  const scale = Math.min(limit.width / picture.width, limit.height / picture.height);
  return { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) };
}

/**
 * The running video take, small, in a corner: the player sees themselves in
 * frame without leaving the session. It stays off what the take films from
 * the window (the tab, the score) and off the session's bottom bar
 * (`data-take-avoid`); with no room anywhere it is not shown — the Rec key
 * still has the clock and the stop.
 */
export function TakeLivePreview({ onStop }: { onStop: () => void }) {
  const { t } = useTranslation("session");
  const showing = useTakeStore((state) => state.status === "recording" && state.activeMode === "video");
  const startedAt = useTakeStore((state) => state.startedAt);
  const activeCamera = useTakeStore((state) => state.activeCamera);
  const filmsTab = useTakeStore((state) => state.layout.show === "tab");
  const elapsed = useElapsedSeconds(showing ? startedAt : null);
  // The same canvas for the whole take; read again only when a take starts or ends.
  const picture = showing ? runningTakePicture() : null;
  const [spot, setSpot] = useState<{ box: Box; picture: Size } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Where it fits: checked again as the window changes and the session moves its parts.
  useEffect(() => {
    if (!picture) return undefined;
    const filmsWindow = !activeCamera || filmsTab;
    const place = () => {
      const avoid: Box[] = Array.from(document.querySelectorAll("[data-take-avoid]")).map(boxOf);
      if (filmsWindow) {
        for (const region of ["board", "score"] as const) {
          const element = findTakeRegion(region);
          if (element) avoid.push(boxOf(element));
        }
      }
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      for (const limit of SIZES) {
        const shown = fitPicture(picture, limit);
        const box = placeLivePreview(
          { width: Math.max(MIN_WIDTH, shown.width + PADDING * 2), height: shown.height + CHROME_HEIGHT },
          viewport,
          avoid,
        );
        if (box) {
          setSpot((last) =>
            last && last.box.x === box.x && last.box.y === box.y && last.picture.width === shown.width
              ? last
              : { box, picture: shown },
          );
          return;
        }
      }
      setSpot(null);
    };
    const first = window.setTimeout(place, 0);
    const id = window.setInterval(place, 1000);
    window.addEventListener("resize", place);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener("resize", place);
    };
  }, [picture, activeCamera, filmsTab]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!picture || !canvas || !ctx || !spot) return undefined;
    let frame = 0;
    let last = 0;
    const copy = (now: number) => {
      frame = requestAnimationFrame(copy);
      if (now - last < COPY_EVERY_MS) return;
      last = now;
      ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    };
    frame = requestAnimationFrame(copy);
    return () => cancelAnimationFrame(frame);
  }, [picture, spot]);

  if (!showing || !picture || !spot || typeof document === "undefined") return null;
  return createPortal(
    <div
      className='fixed z-[99999999] flex flex-col gap-2 rounded-xl bg-zinc-900'
      style={{ left: spot.box.x, top: spot.box.y, width: spot.box.width, padding: PADDING }}>
      <div className='flex h-8 items-center gap-2'>
        <span className='h-2 w-2 shrink-0 rounded-full bg-red-500' />
        <span className='text-xs font-semibold tabular-nums text-zinc-100'>
          {t("takes.rec")} {formatClock(elapsed)}
        </span>
        <span className='flex-1' />
        <button
          type='button'
          onClick={onStop}
          className={cn(
            PRESSABLE_KEY,
            "flex h-8 items-center gap-1.5 rounded-lg bg-red-950 px-3 text-xs text-red-400 transition-colors hover:bg-red-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400",
          )}>
          <Square className='h-3 w-3 fill-current' />
          {t("takes.stop_short")}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={spot.picture.width * 2}
        height={spot.picture.height * 2}
        style={{ width: spot.picture.width, height: spot.picture.height }}
        className='self-center rounded-md bg-zinc-950'
        aria-hidden
      />
    </div>,
    document.body,
  );
}
