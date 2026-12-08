import { runTransaction } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JourneyStepProgress } from "../types/journey.types";
import { firebaseCompleteJourneyStepWithStars } from "./journey.service";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  doc: vi.fn(() => ({ __ref: "journeyProgress" })),
  documentId: vi.fn(),
  getDoc: vi.fn(),
  query: vi.fn(),
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
}));

vi.mock("utils/firebase/client/firebase.utils", () => ({ db: {} }));
vi.mock("utils/firebase/client/firestoreTracking", () => ({ trackedGetDocs: vi.fn() }));

const STEP_PATH = "moduleProgress.intervals.steps.step_1";

/** Runs the save against a player whose step holds `saved`, and returns the step it wrote. */
const saveExam = async (saved: JourneyStepProgress | undefined, stars: 1 | 2 | 3) => {
  const update = vi.fn();
  vi.mocked(runTransaction).mockImplementation(async (_db: any, callback: any) =>
    callback({
      get: async () => ({
        data: () => ({
          userId: "user1",
          moduleProgress: saved ? { intervals: { steps: { step_1: saved } } } : {},
          updatedAt: "2026-12-01T00:00:00.000Z",
        }),
      }),
      update,
    }),
  );

  await firebaseCompleteJourneyStepWithStars("user1", "intervals", "step_1", stars);

  expect(update).toHaveBeenCalledTimes(1);
  return update.mock.calls[0][1][STEP_PATH] as JourneyStepProgress;
};

describe("firebaseCompleteJourneyStepWithStars", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves the stars of a first pass", async () => {
    expect(await saveExam(undefined, 2)).toMatchObject({ completed: true, stars: 2 });
    expect(await saveExam({ completed: false, startedAt: "2026-12-01T00:00:00.000Z" }, 1)).toMatchObject({
      completed: true,
      stars: 1,
    });
  });

  it("keeps the best stars when a retake goes worse", async () => {
    expect(await saveExam({ completed: true, stars: 3 }, 2)).toMatchObject({ completed: true, stars: 3 });
    expect(await saveExam({ completed: true, stars: 2 }, 1)).toMatchObject({ completed: true, stars: 2 });
  });

  it("raises the stars when a retake goes better", async () => {
    expect(await saveExam({ completed: true, stars: 1 }, 3)).toMatchObject({ completed: true, stars: 3 });
  });

  it("adds stars to a step finished without any", async () => {
    expect(await saveExam({ completed: true }, 1)).toMatchObject({ completed: true, stars: 1 });
  });
});
