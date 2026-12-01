import { cn } from "assets/lib/utils";
import {
  type CoverStepState,
  drawRoadmapCover,
} from "feature/aiCoach/utils/roadmapCover";
import { useEffect, useRef } from "react";

interface RoadmapCoverProps {
  /** The roadmap's id: the same roadmap always gets the same cover. */
  seed: string;
  road: CoverStepState[][];
  level?: string;
  className?: string;
}

const STATE_BY_LETTER: Record<string, CoverStepState> = {
  d: "done",
  c: "current",
  t: "todo",
};

/**
 * The cover of a roadmap that has no picture: a contour map or ridges drawn
 * from its phases and steps, with the progress on it. Fills its positioned
 * parent and redraws when the box or the progress changes.
 */
export const RoadmapCover = ({
  seed,
  road,
  level,
  className,
}: RoadmapCoverProps) => {
  const ref = useRef<HTMLCanvasElement>(null);
  // The road as a string, so the effect reruns on progress, not on every render.
  const roadKey = road
    .map((phase) => phase.map((st) => st[0]).join(""))
    .join("|");

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const steps = roadKey
      .split("|")
      .map((phase) => phase.split("").map((letter) => STATE_BY_LETTER[letter]));
    let frame = 0;

    const paint = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width < 1 || height < 1) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRoadmapCover(ctx, width, height, { seed, road: steps, level });
    };

    paint();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(paint);
          });
    observer?.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [seed, roadKey, level]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("absolute inset-0 block h-full w-full", className)}
    />
  );
};
