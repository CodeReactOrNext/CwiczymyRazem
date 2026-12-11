/**
 * The picture of a camera take: the player on camera, with the fretboard (or
 * the tablature) under or over them.
 *
 * Every layout comes out at a standard size — 1920×1080, or 1080×1920 for the
 * vertical one — so the file plays and uploads like any other video and stays
 * inside what an H.264 encoder takes at 60 fps. The camera fills its slot and
 * is cropped to it rather than letterboxed.
 */
import type { Box, Size } from "./takeFrame";

export type TakeLayout = "below" | "over" | "tab" | "vertical";

export const TAKE_LAYOUTS: readonly TakeLayout[] = ["below", "over", "tab", "vertical"];

export function isTakeLayout(value: unknown): value is TakeLayout {
  return typeof value === "string" && (TAKE_LAYOUTS as readonly string[]).includes(value);
}

export interface CameraFramePlan extends Size {
  /** Where the camera's picture goes. */
  camera: Box;
  /** The fretboard strip, or null when the layout has none. */
  neck: Box | null;
  /** The tablature cut out of the window ("tab" only). */
  board: Box | null;
  /** The neck sits over the picture on a see-through panel. */
  overlay: boolean;
}

const WIDE: Size = { width: 1920, height: 1080 };
const TALL: Size = { width: 1080, height: 1920 };
/** Space between the panel of an overlaid neck and the picture's edges. */
const OVERLAY_INSET = 48;
const OVERLAY_NECK_HEIGHT = 230;

/**
 * Lays a camera take's picture out, in pixels of the encoded video.
 *
 * @param hasTab  whether the session has a tablature — without one there is
 *                nothing to draw a neck or a board from, and the camera gets
 *                the whole picture.
 */
export function planCameraFrame(layout: TakeLayout, hasTab: boolean): CameraFramePlan {
  const size = layout === "vertical" ? TALL : WIDE;
  const whole: Box = { x: 0, y: 0, ...size };
  if (!hasTab) return { ...size, camera: whole, neck: null, board: null, overlay: false };

  switch (layout) {
    case "below":
      return {
        ...size,
        camera: { x: 0, y: 0, width: 1920, height: 810 },
        neck: { x: 0, y: 810, width: 1920, height: 270 },
        board: null,
        overlay: false,
      };
    case "over":
      return {
        ...size,
        camera: whole,
        neck: {
          x: OVERLAY_INSET,
          y: size.height - OVERLAY_INSET - OVERLAY_NECK_HEIGHT,
          width: size.width - OVERLAY_INSET * 2,
          height: OVERLAY_NECK_HEIGHT,
        },
        board: null,
        overlay: true,
      };
    case "tab":
      return {
        ...size,
        camera: { x: 0, y: 0, width: 1920, height: 720 },
        neck: null,
        board: { x: 0, y: 720, width: 1920, height: 360 },
        overlay: false,
      };
    default:
      // "vertical"
      return {
        ...size,
        camera: { x: 0, y: 0, width: 1080, height: 1560 },
        neck: { x: 0, y: 1560, width: 1080, height: 360 },
        board: null,
        overlay: false,
      };
  }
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
