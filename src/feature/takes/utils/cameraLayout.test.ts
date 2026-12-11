import { describe, expect, it } from "vitest";

import { coverCrop, planCameraFrame, TAKE_LAYOUTS } from "./cameraLayout";

describe("planCameraFrame", () => {
  it("comes out at a standard size an H.264 encoder takes at 60 fps", () => {
    for (const layout of TAKE_LAYOUTS) {
      const plan = planCameraFrame(layout, true);
      expect([plan.width, plan.height]).toEqual(layout === "vertical" ? [1080, 1920] : [1920, 1080]);
    }
  });

  it("puts the neck under the camera, filling the picture between them", () => {
    const plan = planCameraFrame("below", true);
    expect(plan.neck).not.toBeNull();
    expect(plan.camera.y + plan.camera.height).toBe(plan.neck?.y);
    expect((plan.neck?.y ?? 0) + (plan.neck?.height ?? 0)).toBe(plan.height);
  });

  it("lays an overlaid neck inside the camera's picture", () => {
    const plan = planCameraFrame("over", true);
    expect(plan.overlay).toBe(true);
    expect(plan.camera).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    const neck = plan.neck!;
    expect(neck.x).toBeGreaterThan(0);
    expect(neck.y + neck.height).toBeLessThan(plan.height);
  });

  it("films the tab under the camera in the tab layout, with no neck", () => {
    const plan = planCameraFrame("tab", true);
    expect(plan.neck).toBeNull();
    expect(plan.board).toEqual({ x: 0, y: 720, width: 1920, height: 360 });
  });

  it("gives the camera the whole picture when there is no tab", () => {
    for (const layout of TAKE_LAYOUTS) {
      const plan = planCameraFrame(layout, false);
      expect(plan.camera).toEqual({ x: 0, y: 0, width: plan.width, height: plan.height });
      expect(plan.neck).toBeNull();
      expect(plan.board).toBeNull();
    }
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
