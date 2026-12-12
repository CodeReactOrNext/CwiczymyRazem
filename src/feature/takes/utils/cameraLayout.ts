/**
 * The picture of a camera take: the player on camera, with the fretboard or
 * the tablature above, below or over them.
 *
 * A layout is three choices the player makes separately — what goes with the
 * camera, where it goes, and the picture's shape — rather than a fixed list,
 * so "the tab above me" is there without anyone having had to think of it.
 *
 * Every layout comes out at a standard size — 1920×1080, or 1080×1920 for the
 * tall one — so the file plays and uploads like any other video and stays
 * inside what an H.264 encoder takes at 60 fps. The camera fills its slot and
 * is cropped to it rather than letterboxed.
 */
import type { Box, Size } from "./takeFrame";

/** What goes in the picture with the camera. */
export type FrameShow = "neck" | "tab" | "none";
/** Where it goes: a strip above or below the camera, or a panel over its picture. */
export type FramePlace = "above" | "below" | "over";
/** Landscape, or portrait for Shorts and Reels. */
export type FrameShape = "wide" | "tall";

export interface TakeLayout {
  show: FrameShow;
  place: FramePlace;
  shape: FrameShape;
}

export const FRAME_SHOWS: readonly FrameShow[] = ["neck", "tab", "none"];
export const FRAME_PLACES: readonly FramePlace[] = ["above", "below", "over"];
export const FRAME_SHAPES: readonly FrameShape[] = ["wide", "tall"];

export const DEFAULT_TAKE_LAYOUT: TakeLayout = { show: "neck", place: "below", shape: "wide" };

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** A stored layout, or null when it is not one (an older or damaged value). */
export function parseTakeLayout(value: unknown): TakeLayout | null {
  if (!value || typeof value !== "object") return null;
  const { show, place, shape } = value as Record<string, unknown>;
  if (!oneOf(FRAME_SHOWS, show) || !oneOf(FRAME_PLACES, place) || !oneOf(FRAME_SHAPES, shape)) return null;
  return { show, place, shape };
}

export interface CameraFramePlan extends Size {
  /** Where the camera's picture goes. */
  camera: Box;
  /** The fretboard strip, or null when the layout has none. */
  neck: Box | null;
  /** The tablature cut out of the window, or null when the layout has none. */
  board: Box | null;
  /** The neck or the tab sits over the picture on a see-through panel. */
  overlay: boolean;
}

const SIZE: Record<FrameShape, Size> = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
};
/** Height of the strip beside the camera. The tab gets more: it is cut from a window, not drawn to fit. */
const STRIP: Record<FrameShape, Record<"neck" | "tab", number>> = {
  wide: { neck: 270, tab: 360 },
  tall: { neck: 360, tab: 420 },
};
/** Height of the panel laid over the picture — smaller, to keep the player in view. */
const PANEL: Record<FrameShape, Record<"neck" | "tab", number>> = {
  wide: { neck: 230, tab: 320 },
  tall: { neck: 300, tab: 360 },
};
/** Space between an overlaid panel and the picture's edges. */
const OVERLAY_INSET = 48;

/**
 * Lays a camera take's picture out, in pixels of the encoded video.
 *
 * @param hasTab  whether the session has a tablature — without one there is
 *                nothing to draw a neck or cut a tab from, and the camera gets
 *                the whole picture.
 */
export function planCameraFrame(layout: TakeLayout, hasTab: boolean): CameraFramePlan {
  const size = SIZE[layout.shape];
  const whole: Box = { x: 0, y: 0, ...size };
  if (!hasTab || layout.show === "none") return { ...size, camera: whole, neck: null, board: null, overlay: false };

  const show = layout.show;
  let camera: Box;
  let strip: Box;
  if (layout.place === "over") {
    const height = PANEL[layout.shape][show];
    camera = whole;
    strip = {
      x: OVERLAY_INSET,
      y: size.height - OVERLAY_INSET - height,
      width: size.width - OVERLAY_INSET * 2,
      height,
    };
  } else {
    const height = STRIP[layout.shape][show];
    const stripOnTop = layout.place === "above";
    camera = { x: 0, y: stripOnTop ? height : 0, width: size.width, height: size.height - height };
    strip = { x: 0, y: stripOnTop ? 0 : size.height - height, width: size.width, height };
  }
  return {
    ...size,
    camera,
    neck: show === "neck" ? strip : null,
    board: show === "tab" ? strip : null,
    overlay: layout.place === "over",
  };
}

/**
 * The part of a `source` picture that fills `slot` without bars: the largest
 * box of the slot's shape, centred. Empty when either has no size.
 */
export function coverCrop(source: Size, slot: Size): Box {
  if (source.width <= 0 || source.height <= 0 || slot.width <= 0 || slot.height <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const slotRatio = slot.width / slot.height;
  const sourceRatio = source.width / source.height;
  if (sourceRatio > slotRatio) {
    const width = source.height * slotRatio;
    return { x: (source.width - width) / 2, y: 0, width, height: source.height };
  }
  const height = source.width / slotRatio;
  return { x: 0, y: (source.height - height) / 2, width: source.width, height };
}

/**
 * How the player has set themselves in the camera's slot: how close, which
 * part of the picture, and whether it is flipped like a mirror.
 *
 * `x` and `y` say where the slot sits over the picture as it is shown — 0 is
 * its left (top) edge, 1 its right (bottom) one — so dragging the picture
 * moves it the same way whether or not it is mirrored.
 */
export interface CameraFraming {
  /** 1 fills the slot with as much of the picture as fits; more comes closer. */
  zoom: number;
  x: number;
  y: number;
  mirror: boolean;
}

export const MAX_CAMERA_ZOOM = 2.5;
export const DEFAULT_CAMERA_FRAMING: CameraFraming = { zoom: 1, x: 0.5, y: 0.5, mirror: false };

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
const finiteOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** A framing within its limits; anything missing or damaged falls back to the default. */
export function cleanCameraFraming(value: unknown): CameraFraming {
  if (!value || typeof value !== "object") return DEFAULT_CAMERA_FRAMING;
  const raw = value as Record<string, unknown>;
  return {
    zoom: clamp(finiteOr(raw.zoom, 1), 1, MAX_CAMERA_ZOOM),
    x: clamp(finiteOr(raw.x, 0.5), 0, 1),
    y: clamp(finiteOr(raw.y, 0.5), 0, 1),
    mirror: raw.mirror === true,
  };
}

/**
 * The part of a `source` picture that goes into `slot` under `framing`: the
 * cover crop, made smaller by the zoom and moved to where the player put it.
 * A mirrored picture is cut from the other side, and drawn flipped.
 */
export function framedCrop(source: Size, slot: Size, framing: CameraFraming): Box {
  const cover = coverCrop(source, slot);
  if (cover.width <= 0) return cover;
  const zoom = clamp(framing.zoom, 1, MAX_CAMERA_ZOOM);
  const width = cover.width / zoom;
  const height = cover.height / zoom;
  const x = clamp(framing.mirror ? 1 - framing.x : framing.x, 0, 1);
  return {
    x: (source.width - width) * x,
    y: (source.height - height) * clamp(framing.y, 0, 1),
    width,
    height,
  };
}

/**
 * The framing after the picture was dragged by `dx`, `dy` — in the slot's own
 * pixels, as the picture is shown. A side with nothing left to show stays put.
 */
export function dragFraming(framing: CameraFraming, source: Size, slot: Size, dx: number, dy: number): CameraFraming {
  const crop = framedCrop(source, slot, framing);
  if (crop.width <= 0) return framing;
  const scale = slot.width / crop.width;
  const spareX = source.width * scale - slot.width;
  const spareY = source.height * scale - slot.height;
  return {
    ...framing,
    x: spareX > 0.5 ? clamp(framing.x - dx / spareX, 0, 1) : framing.x,
    y: spareY > 0.5 ? clamp(framing.y - dy / spareY, 0, 1) : framing.y,
  };
}

/** Whether there is any of the picture left to drag into the slot. */
export function canDragFraming(framing: CameraFraming, source: Size, slot: Size): boolean {
  const crop = framedCrop(source, slot, framing);
  return crop.width > 0 && (crop.width < source.width - 0.5 || crop.height < source.height - 0.5);
}
