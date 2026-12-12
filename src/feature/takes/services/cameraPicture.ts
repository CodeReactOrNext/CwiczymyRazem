/**
 * The picture of a camera take, composed on a canvas for the encoder.
 *
 * Three sources, each late by its own amount, each held back to land with the
 * sound of the same moment:
 *   camera     — held for its measured delay's complement (cameraSync.ts);
 *   tablature  — cut out of the window capture, held like a tab-only take's;
 *   fretboard  — drawn from what the session showed (fretboardFeed.ts),
 *                read back as late as the page's sound reaches the mix.
 * The camera drives it: every camera frame composes one output frame.
 */
import type { CameraFramePlan, CameraFraming, TakeLayout } from "../utils/cameraLayout";
import { framedCrop, planCameraFrame } from "../utils/cameraLayout";
import type { NeckGeometry } from "../utils/drawFretboard";
import { drawMarks, drawNeck, neckGeometry } from "../utils/drawFretboard";
import type { NeckRange } from "../utils/fretboardMarks";
import type { Box, Size } from "../utils/takeFrame";
import { findTakeRegion, fitInside, sourceBox } from "../utils/takeFrame";
import { CAMERA_FPS, cameraModeOf, frameWallMs } from "./cameraStream";
import type { FrameRing } from "./frameRing";
import { createFrameRing, ringSlotsFor } from "./frameRing";
import { fretboardRange, fretboardSnapshotAt } from "./fretboardFeed";

const BACKGROUND = "#0f0f12";
/** A tab laid over the camera lets a little of the player show through it. */
const OVERLAID_TAB_ALPHA = 0.9;
export const DEFAULT_NECK_RANGE: NeckRange = { lo: 0, hi: 12 };

export interface CameraPictureOptions {
  camera: MediaStream;
  layout: TakeLayout;
  framing: CameraFraming;
  /** The session has a tablature to draw the neck or the board from. */
  hasTab: boolean;
  /** How long a camera frame waits before it goes in, ms. */
  cameraHoldMs: number;
  /** The window capture, when the tab goes in: its playing video and how long its frames wait. */
  page: { video: HTMLVideoElement; holdMs: number } | null;
  /** How far behind the session the fretboard is drawn, ms. */
  fretboardLagMs: number;
}

export interface CameraPicture {
  canvas: HTMLCanvasElement;
  fps: number;
  plan: CameraFramePlan;
  stop: () => void;
}

export interface NeckLayer {
  range: NeckRange;
  geo: NeckGeometry;
  canvas: HTMLCanvasElement;
}

/** The neck of a plan without notes, drawn once onto a picture of its own. */
export function buildNeckLayer(plan: CameraFramePlan, range: NeckRange): NeckLayer | null {
  const strip = plan.neck;
  if (!strip) return null;
  const geo = neckGeometry(strip, range);
  const canvas = document.createElement("canvas");
  canvas.width = strip.width;
  canvas.height = strip.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.translate(-strip.x, -strip.y);
  drawNeck(ctx, strip, geo, plan.overlay);
  return { range, geo, canvas };
}

/** The camera's crop into a slot drawn at the context's origin, flipped when mirrored. */
export function drawCameraCrop(
  ctx: CanvasRenderingContext2D,
  cam: HTMLVideoElement,
  crop: Box,
  slot: Size,
  mirror: boolean,
): void {
  if (!mirror) {
    ctx.drawImage(cam, crop.x, crop.y, crop.width, crop.height, 0, 0, slot.width, slot.height);
    return;
  }
  ctx.save();
  ctx.translate(slot.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(cam, crop.x, crop.y, crop.width, crop.height, 0, 0, slot.width, slot.height);
  ctx.restore();
}

export async function startCameraPicture(opts: CameraPictureOptions): Promise<CameraPicture> {
  const plan = planCameraFrame(opts.layout, opts.hasTab);
  const fps = cameraModeOf(opts.camera).fps || CAMERA_FPS;

  const cam = document.createElement("video");
  cam.muted = true;
  cam.playsInline = true;
  cam.srcObject = opts.camera;
  await cam.play();

  const canvas = document.createElement("canvas");
  canvas.width = plan.width;
  canvas.height = plan.height;
  const output = canvas.getContext("2d", { alpha: false });
  if (!output) throw new Error("Could not create the recording canvas");
  output.fillStyle = BACKGROUND;
  output.fillRect(0, 0, plan.width, plan.height);

  const cameraRing = createFrameRing(
    plan.camera.width,
    plan.camera.height,
    ringSlotsFor(opts.cameraHoldMs, Math.max(fps, 30)),
  );

  // ── The tablature from the window ──────────────────────────────────────────
  const page = plan.board ? opts.page : null;
  let boardRing: FrameRing | null = null;
  let boardEl = page ? findTakeRegion("board") : null;
  let pageCallback = 0;
  if (page && plan.board) {
    const slot = { x: 0, y: 0, width: plan.board.width, height: plan.board.height };
    const ring = createFrameRing(slot.width, slot.height, ringSlotsFor(page.holdMs, CAMERA_FPS));
    boardRing = ring;
    const onPage = () => {
      pageCallback = page.video.requestVideoFrameCallback(onPage);
      // The session remounts the board when the exercise changes.
      if (!boardEl?.isConnected) boardEl = findTakeRegion("board");
      if (!boardEl || page.video.videoWidth === 0) return;
      const scale = page.video.videoWidth / window.innerWidth;
      const source = sourceBox(boardEl.getBoundingClientRect(), scale, {
        width: page.video.videoWidth,
        height: page.video.videoHeight,
      });
      if (!source) return;
      const dest = fitInside(source, slot);
      // Stamped on arrival, as a tab-only take counts its frames.
      ring.push((ctx) => {
        ctx.fillStyle = BACKGROUND;
        ctx.fillRect(0, 0, slot.width, slot.height);
        ctx.drawImage(page.video, source.x, source.y, source.width, source.height, dest.x, dest.y, dest.width, dest.height);
      }, Date.now());
    };
    pageCallback = page.video.requestVideoFrameCallback(onPage);
  }

  // ── The fretboard ──────────────────────────────────────────────────────────
  let neck: NeckLayer | null = null;
  const currentNeck = () => {
    const range = fretboardRange() ?? DEFAULT_NECK_RANGE;
    if (!neck || neck.range.lo !== range.lo || neck.range.hi !== range.hi) neck = buildNeckLayer(plan, range);
    return neck;
  };

  const compose = (wallMs: number) => {
    output.fillStyle = BACKGROUND;
    output.fillRect(0, 0, plan.width, plan.height);
    const frame = cameraRing.dueAt(wallMs - opts.cameraHoldMs);
    if (frame) output.drawImage(frame, plan.camera.x, plan.camera.y);
    if (plan.board && boardRing && page) {
      const board = boardRing.dueAt(wallMs - page.holdMs);
      if (board) {
        output.globalAlpha = plan.overlay ? OVERLAID_TAB_ALPHA : 1;
        output.drawImage(board, plan.board.x, plan.board.y);
        output.globalAlpha = 1;
      }
    }
    if (plan.neck) {
      const layer = currentNeck();
      if (layer) {
        output.drawImage(layer.canvas, plan.neck.x, plan.neck.y);
        const snapshot = fretboardSnapshotAt(wallMs - opts.fretboardLagMs);
        if (snapshot) drawMarks(output, layer.geo, snapshot.marks);
      }
    }
  };

  let cameraCallback = 0;
  const onCamera = (now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadata) => {
    cameraCallback = cam.requestVideoFrameCallback(onCamera);
    const stampMs = frameWallMs(now, metadata);
    const crop = framedCrop({ width: cam.videoWidth, height: cam.videoHeight }, plan.camera, opts.framing);
    if (crop.width > 0) {
      cameraRing.push((ctx) => drawCameraCrop(ctx, cam, crop, plan.camera, opts.framing.mirror), stampMs);
    }
    compose(Date.now());
  };
  cameraCallback = cam.requestVideoFrameCallback(onCamera);

  return {
    canvas,
    fps,
    plan,
    stop() {
      if (cameraCallback) cam.cancelVideoFrameCallback(cameraCallback);
      if (pageCallback && page) page.video.cancelVideoFrameCallback(pageCallback);
      cam.srcObject = null;
      opts.camera.getTracks().forEach((track) => track.stop());
    },
  };
}
