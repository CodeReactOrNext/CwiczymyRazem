import { describe, expect, it } from "vitest";

import type { TakeLayout } from "./cameraLayout";
import { coverCrop, FRAME_PLACES, FRAME_SHAPES, FRAME_SHOWS, parseTakeLayout, planCameraFrame } from "./cameraLayout";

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
