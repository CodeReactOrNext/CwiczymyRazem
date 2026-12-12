import { describe, expect, it } from "vitest";

import type { TakeLayout } from "./cameraLayout";
import {
  canDragFraming,
  cleanCameraFraming,
  coverCrop,
  DEFAULT_CAMERA_FRAMING,
  dragFraming,
  FRAME_PLACES,
  FRAME_SHAPES,
  FRAME_SHOWS,
  framedCrop,
  MAX_CAMERA_ZOOM,
  parseTakeLayout,
  planCameraFrame,
} from "./cameraLayout";

const ALL_LAYOUTS: TakeLayout[] = FRAME_SHOWS.flatMap((show) =>
  FRAME_PLACES.flatMap((place) => FRAME_SHAPES.map((shape) => ({ show, place, shape }))),
);

const bottom = (box: { y: number; height: number }) => box.y + box.height;

describe("planCameraFrame", () => {
  it("comes out at a standard size an H.264 encoder takes at 60 fps", () => {
    for (const layout of ALL_LAYOUTS) {
      const plan = planCameraFrame(layout, true);
      expect([plan.width, plan.height]).toEqual(layout.shape === "tall" ? [1080, 1920] : [1920, 1080]);
    }
  });

  it("puts the neck under the camera, filling the picture between them", () => {
    const plan = planCameraFrame({ show: "neck", place: "below", shape: "wide" }, true);
    const neck = plan.neck!;
    expect(plan.board).toBeNull();
    expect(plan.camera.y).toBe(0);
    expect(bottom(plan.camera)).toBe(neck.y);
    expect(bottom(neck)).toBe(plan.height);
  });

  it("puts the tab above the camera, filling the picture between them", () => {
    const plan = planCameraFrame({ show: "tab", place: "above", shape: "wide" }, true);
    const board = plan.board!;
    expect(plan.neck).toBeNull();
    expect(board.y).toBe(0);
    expect(bottom(board)).toBe(plan.camera.y);
    expect(bottom(plan.camera)).toBe(plan.height);
  });

  it("lays an overlaid strip inside the camera's whole picture", () => {
    for (const show of ["neck", "tab"] as const) {
      for (const shape of FRAME_SHAPES) {
        const plan = planCameraFrame({ show, place: "over", shape }, true);
        const strip = (show === "neck" ? plan.neck : plan.board)!;
        expect(plan.overlay).toBe(true);
        expect(plan.camera).toEqual({ x: 0, y: 0, width: plan.width, height: plan.height });
        expect(strip.x).toBeGreaterThan(0);
        expect(bottom(strip)).toBeLessThan(plan.height);
      }
    }
  });

  it("never overlaps the camera with a strip beside it", () => {
    for (const layout of ALL_LAYOUTS.filter((l) => l.place !== "over" && l.show !== "none")) {
      const plan = planCameraFrame(layout, true);
      const strip = (plan.neck ?? plan.board)!;
      const apart = bottom(strip) <= plan.camera.y || bottom(plan.camera) <= strip.y;
      expect(apart).toBe(true);
      expect(plan.camera.height + strip.height).toBe(plan.height);
    }
  });

  it("gives the camera the whole picture when there is no tab, or nothing is to go with it", () => {
    const layouts: [TakeLayout, boolean][] = [
      ...ALL_LAYOUTS.map((layout): [TakeLayout, boolean] => [layout, false]),
      ...ALL_LAYOUTS.filter((l) => l.show === "none").map((layout): [TakeLayout, boolean] => [layout, true]),
    ];
    for (const [layout, hasTab] of layouts) {
      const plan = planCameraFrame(layout, hasTab);
      expect(plan.camera).toEqual({ x: 0, y: 0, width: plan.width, height: plan.height });
      expect(plan.neck).toBeNull();
      expect(plan.board).toBeNull();
    }
  });
});

describe("parseTakeLayout", () => {
  it("keeps a whole layout", () => {
    expect(parseTakeLayout({ show: "tab", place: "above", shape: "tall" })).toEqual({
      show: "tab",
      place: "above",
      shape: "tall",
    });
  });

  it("refuses an older or damaged value", () => {
    expect(parseTakeLayout("below")).toBeNull();
    expect(parseTakeLayout({ show: "neck", place: "left", shape: "wide" })).toBeNull();
    expect(parseTakeLayout(null)).toBeNull();
  });
});

describe("coverCrop", () => {
  it("cuts the sides of a picture wider than the slot", () => {
    const crop = coverCrop({ width: 1920, height: 1080 }, { width: 1080, height: 1560 });
    expect(crop.height).toBe(1080);
    expect(crop.width).toBeCloseTo(1080 * (1080 / 1560));
    expect(crop.x).toBeCloseTo((1920 - crop.width) / 2);
  });

  it("cuts top and bottom of a picture taller than the slot", () => {
    const crop = coverCrop({ width: 1920, height: 1080 }, { width: 1920, height: 810 });
    expect(crop).toEqual({ x: 0, y: 135, width: 1920, height: 810 });
  });

  it("takes all of a picture the slot's shape", () => {
    expect(coverCrop({ width: 1280, height: 720 }, { width: 1920, height: 1080 })).toEqual({
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
    });
  });
});

describe("framedCrop", () => {
  const source = { width: 1920, height: 1080 };
  const slot = { width: 1920, height: 810 };

  it("is the cover crop when the player has not moved anything", () => {
    expect(framedCrop(source, slot, DEFAULT_CAMERA_FRAMING)).toEqual(coverCrop(source, slot));
  });

  it("comes closer with the zoom, keeping the slot's shape", () => {
    const crop = framedCrop(source, slot, { ...DEFAULT_CAMERA_FRAMING, zoom: 2 });
    expect(crop.width).toBe(960);
    expect(crop.height).toBe(405);
    expect(crop.x).toBe(480);
  });

  it("goes to the edge the player moved it to", () => {
    const crop = framedCrop(source, slot, { zoom: 2, x: 0, y: 1, mirror: false });
    expect(crop.x).toBe(0);
    expect(crop.y + crop.height).toBe(1080);
  });

  it("cuts a mirrored picture from the other side", () => {
    const crop = framedCrop(source, slot, { zoom: 2, x: 0, y: 0.5, mirror: true });
    expect(crop.x + crop.width).toBe(1920);
  });

  it("keeps a damaged zoom inside its limits", () => {
    const crop = framedCrop(source, slot, { zoom: 9, x: 0.5, y: 0.5, mirror: false });
    expect(crop.width).toBeCloseTo(1920 / MAX_CAMERA_ZOOM);
  });
});

describe("dragFraming", () => {
  const source = { width: 1920, height: 1080 };
  const slot = { width: 1920, height: 810 };

  it("moves the picture with the pointer", () => {
    const start = { zoom: 2, x: 0.5, y: 0.5, mirror: false };
    const moved = dragFraming(start, source, slot, 100, 0);
    // Dragged right: more of the left side comes in.
    expect(moved.x).toBeLessThan(0.5);
    expect(moved.y).toBe(0.5);
  });

  it("moves a mirrored picture the same way", () => {
    const moved = dragFraming({ zoom: 2, x: 0.5, y: 0.5, mirror: true }, source, slot, 100, 0);
    expect(moved.x).toBeLessThan(0.5);
  });

  it("leaves a side with nothing more to show where it is", () => {
    // Zoom 1 in a slot as wide as the picture: nothing to the left or right.
    const moved = dragFraming(DEFAULT_CAMERA_FRAMING, source, slot, 300, 50);
    expect(moved.x).toBe(0.5);
    expect(moved.y).toBeLessThan(0.5);
  });

  it("stops at the picture's edge", () => {
    const moved = dragFraming({ zoom: 2, x: 0.5, y: 0.5, mirror: false }, source, slot, 100000, -100000);
    expect(moved.x).toBe(0);
    expect(moved.y).toBe(1);
  });
});

describe("canDragFraming", () => {
  it("is false only when the whole picture is in the slot", () => {
    const source = { width: 1920, height: 1080 };
    expect(canDragFraming(DEFAULT_CAMERA_FRAMING, source, source)).toBe(false);
    expect(canDragFraming(DEFAULT_CAMERA_FRAMING, source, { width: 1920, height: 810 })).toBe(true);
    expect(canDragFraming({ ...DEFAULT_CAMERA_FRAMING, zoom: 1.5 }, source, source)).toBe(true);
  });
});

describe("cleanCameraFraming", () => {
  it("keeps a good framing and clamps the rest", () => {
    expect(cleanCameraFraming({ zoom: 1.6, x: 0.2, y: 0.9, mirror: true })).toEqual({
      zoom: 1.6,
      x: 0.2,
      y: 0.9,
      mirror: true,
    });
    expect(cleanCameraFraming({ zoom: 0.2, x: -3, y: 7, mirror: "yes" })).toEqual({
      zoom: 1,
      x: 0,
      y: 1,
      mirror: false,
    });
    expect(cleanCameraFraming(null)).toEqual(DEFAULT_CAMERA_FRAMING);
  });
});
