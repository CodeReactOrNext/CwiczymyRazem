import { describe, expect, it } from "vitest";

import { EXAM_BACKING_LEAD_SEC, examBackingStart } from "./useExamBackingAudio";

describe("examBackingStart", () => {
  it("starts the recording on the tab's first beat when that is still ahead", () => {
    expect(examBackingStart(10, 12, 77.8)).toEqual({ when: 12, offset: 0 });
  });

  it("joins a running tab at the place the tab has reached", () => {
    const start = examBackingStart(40, 10, 77.8);
    expect(start?.when).toBeCloseTo(40 + EXAM_BACKING_LEAD_SEC);
    // Second 0 of the file stays on the anchor, however late the start.
    expect(start!.when - start!.offset).toBeCloseTo(10);
  });

  it("stays silent once the recording is over — it plays once, never loops", () => {
    expect(examBackingStart(10 + 77.8, 10, 77.8)).toBeNull();
    expect(examBackingStart(500, 10, 77.8)).toBeNull();
  });

  it("has nothing to play without a length", () => {
    expect(examBackingStart(0, 0, 0)).toBeNull();
  });
});
