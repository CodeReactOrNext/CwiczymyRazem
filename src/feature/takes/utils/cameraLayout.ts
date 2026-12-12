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
