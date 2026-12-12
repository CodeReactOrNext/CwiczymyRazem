import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { Loader2, Move } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { NeckLayer } from "../services/cameraPicture";
import { buildNeckLayer, DEFAULT_NECK_RANGE, drawCameraCrop } from "../services/cameraPicture";
import type { CameraFramePlan, CameraFraming, TakeLayout } from "../utils/cameraLayout";
import { canDragFraming, dragFraming, framedCrop, MAX_CAMERA_ZOOM, planCameraFrame } from "../utils/cameraLayout";
import { drawMarks } from "../utils/drawFretboard";
import type { FretMark } from "../utils/fretboardMarks";
import type { Box, Size } from "../utils/takeFrame";

interface CameraFramePreviewProps {
  /** The camera, open; null while it is opening. */
  stream: MediaStream | null;
  failed: boolean;
  layout: TakeLayout;
  framing: CameraFraming;
  hasTab: boolean;
  onFramingChange: (framing: CameraFraming) => void;
}

/** The preview is drawn at half the video's size: as sharp as the window shows it, a quarter of the work. */
const SCALE = 0.5;
const BACKGROUND = "#0f0f12";
/** Before the camera says how big its picture is. */
const ASSUMED_SOURCE: Size = { width: 1920, height: 1080 };
/** A few notes on the neck, so the strip reads as the fretboard it will be. */
const SAMPLE_MARKS: FretMark[] = [
  { string: 4, fret: 7, state: "hit", phase: "past", alpha: 0.6 },
  { string: 3, fret: 5, state: "hit", phase: "now", alpha: 1 },
  { string: 2, fret: 5, state: "open", phase: "next", alpha: 1 },
];
/** Frets and strings of the tab sketch: a stand-in for the board cut from the window. */
const TAB_SKETCH: [number, string][] = [
  [6, "12"], [5, "10"], [4, "9"], [3, "10"], [2, "8"], [3, "10"], [4, "9"], [5, "10"],
];

/** The tablature's slot, sketched: the real one is cut from the window while recording. */
function drawTabSketch(ctx: CanvasRenderingContext2D, box: Box, overlay: boolean) {
  ctx.fillStyle = overlay ? "rgba(15, 15, 18, 0.85)" : BACKGROUND;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, overlay ? 18 : 0);
  ctx.fill();
  const padX = box.width * 0.05;
  const top = box.y + box.height * 0.2;
  const gap = (box.height * 0.6) / 5;
  ctx.fillStyle = "#3f3f46";
  for (let line = 0; line < 6; line++) ctx.fillRect(box.x + padX, Math.round(top + gap * line), box.width - padX * 2, 2);
  ctx.font = `600 ${Math.round(gap * 0.8)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const step = (box.width - padX * 2) / (TAB_SKETCH.length + 1);
  TAB_SKETCH.forEach(([string, fret], index) => {
    const x = box.x + padX + step * (index + 1);
    const y = top + gap * (string - 1);
    ctx.fillStyle = overlay ? "rgb(15, 15, 18)" : BACKGROUND;
    ctx.fillRect(x - gap * 0.6, y - gap * 0.45, gap * 1.2, gap * 0.9);
    ctx.fillStyle = "#e4e4e7";
    ctx.fillText(fret, x, y);
  });
}

function drawThirds(ctx: CanvasRenderingContext2D, slot: Box) {
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  for (const part of [1 / 3, 2 / 3]) {
    ctx.fillRect(Math.round(slot.x + slot.width * part) - 1, slot.y, 2, slot.height);
    ctx.fillRect(slot.x, Math.round(slot.y + slot.height * part) - 1, slot.width, 2);
  }
}

/**
 * The take's picture before it is recorded: the camera in its slot, framed as
 * the player sets it, with the neck or the tab where the layout puts them.
 * Drawn with the recorder's own crop and neck, so what is seen is what is
 * filmed. The picture is dragged to move it and scrolled to zoom.
 */
export function CameraFramePreview({ stream, failed, layout, framing, hasTab, onFramingChange }: CameraFramePreviewProps) {
  const { t } = useTranslation("session");
  const plan = useMemo(() => planCameraFrame(layout, hasTab), [layout, hasTab]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [source, setSource] = useState<Size>(ASSUMED_SOURCE);
  const [dragging, setDragging] = useState(false);

  // The frame loop reads these: it must not restart on every move of the picture.
  const framingRef = useRef(framing);
  const draggingRef = useRef(false);
  const planRef = useRef<CameraFramePlan>(plan);
  useEffect(() => {
    if (!draggingRef.current) framingRef.current = framing;
  }, [framing]);
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);

  useEffect(() => {
    if (!stream) return undefined;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    const sized = () => {
      if (video.videoWidth > 0) setSource({ width: video.videoWidth, height: video.videoHeight });
    };
    video.addEventListener("loadedmetadata", sized);
    void video.play().catch(() => {});
    videoRef.current = video;
    return () => {
      video.removeEventListener("loadedmetadata", sized);
      video.srcObject = null;
      videoRef.current = null;
    };
  }, [stream]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return undefined;
    let neck: { plan: CameraFramePlan; layer: NeckLayer | null } | null = null;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const current = planRef.current;
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, current.width, current.height);

      const video = videoRef.current;
      const slot = current.camera;
      if (video && video.videoWidth > 0) {
        const fit = framingRef.current;
        const crop = framedCrop({ width: video.videoWidth, height: video.videoHeight }, slot, fit);
        if (crop.width > 0) {
          ctx.save();
          ctx.translate(slot.x, slot.y);
          drawCameraCrop(ctx, video, crop, slot, fit.mirror);
          ctx.restore();
        }
      }
      if (draggingRef.current) drawThirds(ctx, slot);

      if (current.neck) {
        if (!neck || neck.plan !== current) neck = { plan: current, layer: buildNeckLayer(current, DEFAULT_NECK_RANGE) };
        if (neck.layer) {
          ctx.drawImage(neck.layer.canvas, current.neck.x, current.neck.y);
          drawMarks(ctx, neck.layer.geo, SAMPLE_MARKS);
        }
      }
      if (current.board) drawTabSketch(ctx, current.board, current.overlay);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  /** Plan pixels per pixel on screen, and where the plan starts on screen (the canvas is letterboxed). */
  const screenToPlan = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const current = planRef.current;
    const fit = Math.min(rect.width / current.width, rect.height / current.height);
    if (fit <= 0) return null;
    return {
      perPx: 1 / fit,
      left: rect.left + (rect.width - current.width * fit) / 2,
      top: rect.top + (rect.height - current.height * fit) / 2,
    };
  };

  const dragFrom = useRef<{ x: number; y: number; framing: CameraFraming; perPx: number } | null>(null);
  const movable = canDragFraming(framing, source, plan.camera);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!movable || e.button !== 0) return;
    const map = screenToPlan();
    if (!map) return;
    const x = (e.clientX - map.left) * map.perPx;
    const y = (e.clientY - map.top) * map.perPx;
    const slot = plan.camera;
    if (x < slot.x || x > slot.x + slot.width || y < slot.y || y > slot.y + slot.height) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = { x: e.clientX, y: e.clientY, framing: framingRef.current, perPx: map.perPx };
    draggingRef.current = true;
    setDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const from = dragFrom.current;
    if (!from) return;
    framingRef.current = dragFraming(
      from.framing,
      source,
      plan.camera,
      (e.clientX - from.x) * from.perPx,
      (e.clientY - from.y) * from.perPx,
    );
  };

  const handlePointerUp = () => {
    if (!dragFrom.current) return;
    dragFrom.current = null;
    draggingRef.current = false;
    setDragging(false);
    // Saved once, when the picture is let go: not on every pixel of the way.
    onFramingChange(framingRef.current);
  };

  // Scrolling zooms. A native listener: React's wheel handlers cannot stop the page scrolling.
  const zoomRef = useRef({ framing, onFramingChange });
  useEffect(() => {
    zoomRef.current = { framing, onFramingChange };
  }, [framing, onFramingChange]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { framing: current, onFramingChange: change } = zoomRef.current;
      const zoom = Math.max(1, Math.min(MAX_CAMERA_ZOOM, current.zoom + (e.deltaY < 0 ? 0.1 : -0.1)));
      if (zoom !== current.zoom) change({ ...current, zoom: Math.round(zoom * 10) / 10 });
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  return (
    <div className='relative h-full w-full'>
      <canvas
        ref={canvasRef}
        width={Math.round(plan.width * SCALE)}
        height={Math.round(plan.height * SCALE)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={t("takes.frame.preview")}
        className={cn(
          "h-full w-full touch-none object-contain",
          movable ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default",
        )}
      />
      {!stream && (
        <div className='absolute inset-0 flex items-center justify-center gap-2 text-sm text-zinc-400'>
          {failed ? (
            <span className='rounded-lg bg-amber-500/10 px-4 py-3 text-amber-400'>{t("takes.failure.camera_failed")}</span>
          ) : (
            <>
              <Loader2 className='h-4 w-4 animate-spin' />
              {t("takes.sync.starting")}
            </>
          )}
        </div>
      )}
      {stream && !dragging && (
        <span className='pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-zinc-950/75 px-3 py-1.5 text-xs font-semibold text-zinc-100'>
          <Move className='h-3.5 w-3.5' />
          {t(movable ? "takes.frame.drag" : "takes.frame.zoom_to_move")}
        </span>
      )}
    </div>
  );
}
