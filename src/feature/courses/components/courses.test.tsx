// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Course } from "../types/course.types";
import { CoursePlayer } from "./CoursePlayer";
import { CoursesView } from "./CoursesView";
import { CourseView } from "./CourseView";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/router", () => ({
  useRouter: () => ({ push, replace, query: {} }),
}));

// The session clock reads what the Free Timer left behind; five minutes here
// puts a session past the one-minute floor without waiting.
const timerState = { technique: 0, theory: 0, hearing: 0, creativity: 0 };
const dispatch = vi.fn();
vi.mock("store/hooks", () => ({
  useAppSelector: () => timerState,
  useAppDispatch: () => dispatch,
}));

// Filing a report is the app's own machinery; here it only has to be asked for.
vi.mock("feature/user/store/userSlice.asyncThunk", () => ({
  updateUserStats: ({ inputData }: { inputData: unknown }) => ({ type: "report", inputData }),
}));
vi.mock("components/ActivityLog/hooks/useActivityLog", () => ({ useActivityLog: () => ({ reportList: [] }) }));
vi.mock("utils/gameLogic", () => ({ getClientReportContext: () => ({}), hasRestDays: () => false, getStreakRules: () => ({ restDays: false, holidays: [] }) }));

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

// The real one draws Kostek, who watches the viewport with an observer jsdom doesn't have.
vi.mock("components/EmptyState/EmptyState", () => ({
  EmptyState: ({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) => (
    <div>
      <p>{title}</p>
      <p>{description}</p>
      {action}
    </div>
  ),
}));

const repository = vi.hoisted(() => ({
  listCourses: vi.fn(),
  getCourse: vi.fn(),
  refreshCourse: vi.fn(),
  saveLessonProgress: vi.fn(),
  saveLessonDuration: vi.fn(),
  updateCourse: vi.fn(),
  removeCourse: vi.fn(),
}));
vi.mock("../services/courseRepository", () => repository);

const lesson = (id: string, title: string, external = false) => ({
  id,
  title,
  external,
  durationSec: 600,
  attachments: [],
});

const course = (patch: Partial<Course> = {}): Course => ({
  id: "cf_1",
  title: "Blues Fundamentals",
  source: "folder",
  category: "technique",
  cover: null,
  addedAt: 1,
  modules: [
    { id: "m1", title: "Getting started", lessons: [lesson("a", "Welcome"), lesson("b", "Tuning")], materials: [] },
    { id: "m2", title: "Lead basics", lessons: [lesson("c", "Old jam", true)], materials: [] },
  ],
  materials: [],
  progress: { a: { pos: 0, done: true, at: 1 }, b: { pos: 120, done: false, at: 2 } },
  newLessonIds: [],
  lastLessonId: "b",
  lastPlayedAt: 2,
  practicedMs: 0,
  available: true,
  ...patch,
});

const renderWithQuery = (ui: ReactNode) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
};

// jsdom has no layout, so it leaves scrollIntoView out.
Element.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  Object.assign(timerState, { technique: 0, theory: 0, hearing: 0, creativity: 0 });
  repository.saveLessonProgress.mockResolvedValue(null);
  dispatch.mockImplementation(() => ({ unwrap: async () => ({}) }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CoursesView", () => {
  it("lists courses with their progress and the lesson to resume", async () => {
    repository.listCourses.mockResolvedValue([
      course(),
      course({ id: "cy_PL1", title: "Beginner playlist", source: "youtube", lastLessonId: null, progress: {} }),
    ]);
    renderWithQuery(<CoursesView onAddCourse={vi.fn()} />);

    expect(await screen.findByText("Beginner playlist")).toBeTruthy();
    expect(screen.getByText("1 / 3 lessons")).toBeTruthy();
    expect(screen.getByText("0 / 3 lessons")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Resume/ }).getAttribute("href")).toBe("/shelf/watch/cf_1?lesson=b");
  });

  it("says a folder course's drive is not connected instead of its progress", async () => {
    repository.listCourses.mockResolvedValue([course({ available: false })]);
    renderWithQuery(<CoursesView onAddCourse={vi.fn()} />);

    expect(await screen.findByText("Drive not connected")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Resume/ })).toBeNull();
  });

  it("offers to add the first course when the shelf is empty", async () => {
    repository.listCourses.mockResolvedValue([]);
    const onAddCourse = vi.fn();
    renderWithQuery(<CoursesView onAddCourse={onAddCourse} />);

    fireEvent.click(await screen.findByRole("button", { name: "Add a course" }));
    expect(onAddCourse).toHaveBeenCalled();
  });
});

describe("CourseView", () => {
  it("shows progress, the way back in, and the lessons of the current module", async () => {
    repository.refreshCourse.mockResolvedValue(course());
    renderWithQuery(<CourseView courseId='cf_1' />);

    expect(await screen.findByRole("heading", { name: "Blues Fundamentals" })).toBeTruthy();
    // Every lesson's length is known: 8 min left of lesson 2, all 10 of lesson 3.
    expect(screen.getByText("1 of 3 lessons · ~18 min left")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Resume lesson 2/ }).getAttribute("href")).toBe(
      "/shelf/watch/cf_1?lesson=b",
    );
    expect(screen.getByText("Tuning")).toBeTruthy();
    // The other module is folded until asked for.
    expect(screen.queryByText("Old jam")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Lead basics/ }));
    expect(screen.getByText("Old jam")).toBeTruthy();
  });

  it("keeps the lessons but no way in when the drive is away", async () => {
    repository.refreshCourse.mockResolvedValue(course({ available: false }));
    renderWithQuery(<CourseView courseId='cf_1' />);

    expect(await screen.findByText("Drive not connected")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Resume/ })).toBeNull();
    expect(screen.getByText("Tuning")).toBeTruthy();
  });

  it("ticks off a lesson watched elsewhere without moving Resume, and offers the ones before it", async () => {
    const fresh = course({ progress: {}, lastLessonId: null });
    repository.refreshCourse.mockResolvedValue(fresh);
    repository.saveLessonProgress.mockResolvedValue(fresh);
    renderWithQuery(<CourseView courseId='cf_1' />);

    fireEvent.click(await screen.findByRole("button", { name: "Mark lesson 2 as done" }));
    await waitFor(() =>
      expect(repository.saveLessonProgress).toHaveBeenCalledWith("cf_1", "b", { done: true, touch: false }),
    );
    const [, options] = toast.success.mock.calls[0];
    expect(options.action.label).toBe("Mark the one before too");
    await options.action.onClick();
    expect(repository.saveLessonProgress).toHaveBeenCalledWith("cf_1", "a", { done: true, touch: false });
  });

  it("changes what a course covers from its menu", async () => {
    repository.refreshCourse.mockResolvedValue(course());
    repository.updateCourse.mockResolvedValue(course({ categories: ["technique", "theory"] }));
    renderWithQuery(<CourseView courseId='cf_1' />);

    fireEvent.pointerDown(await screen.findByRole("button", { name: "More" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit course" }));
    fireEvent.click(await screen.findByRole("button", { name: "Theory" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(repository.updateCourse).toHaveBeenCalledWith("cf_1", {
        title: "Blues Fundamentals",
        categories: ["technique", "theory"],
      }),
    );
  });

  it("explains a course that is not on this device", async () => {
    repository.refreshCourse.mockResolvedValue(null);
    renderWithQuery(<CourseView courseId='cf_gone' />);

    expect(await screen.findByText("This course isn't on this device")).toBeTruthy();
  });
});

describe("CoursePlayer", () => {
  const endSession = async () => {
    expect(await screen.findByText("This video can't play here")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
  };
  const loggedReport = () =>
    dispatch.mock.calls.map(([action]) => action).find((action) => action?.type === "report")?.inputData;

  it("logs the session from the course, the course itself kept private", async () => {
    timerState.technique = 5 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    // Asked right here how to file the time; nobody is sent to the report form.
    expect(await screen.findByText("5 min of practice")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Log it" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/shelf/course/cf_1"));
    expect(loggedReport()).toMatchObject({
      techniqueHours: "0",
      techniqueMinutes: "5",
      theoryMinutes: "0",
      hearingMinutes: "0",
      creativityMinutes: "0",
      // The session carries the course's own name.
      reportTitle: "Blues Fundamentals",
      course: {
        title: "Blues Fundamentals",
        source: "folder",
        lessons: [{ number: 3, title: "Old jam", done: false }],
      },
    });
  });

  it("puts all the time on the one kind picked", async () => {
    timerState.technique = 12 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    fireEvent.click(await screen.findByRole("button", { name: "Theory" }));
    fireEvent.click(screen.getByRole("button", { name: "Log it" }));

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(loggedReport()).toMatchObject({ techniqueMinutes: "0", theoryMinutes: "12" });
  });

  it("splits by taking minutes out of the picked kind", async () => {
    timerState.technique = 12 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    fireEvent.click(await screen.findByRole("button", { name: "Split the time" }));
    const moreHearing = screen.getByRole("button", { name: "More Hearing" });
    fireEvent.click(moreHearing);
    fireEvent.click(moreHearing);
    fireEvent.click(moreHearing);
    fireEvent.click(screen.getByRole("button", { name: "Less Hearing" }));
    fireEvent.click(screen.getByRole("button", { name: "Log it" }));

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(loggedReport()).toMatchObject({
      techniqueMinutes: "10",
      hearingMinutes: "2",
      theoryMinutes: "0",
      creativityMinutes: "0",
    });
  });

  it("opens already split for a course about several kinds", async () => {
    timerState.technique = 9 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course({ categories: ["technique", "theory"] }));
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    fireEvent.click(await screen.findByRole("button", { name: "Log it" }));

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(loggedReport()).toMatchObject({ techniqueMinutes: "5", theoryMinutes: "4", hearingMinutes: "0" });
  });

  it("stops the session clock for a break, and starts it again", async () => {
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    // The clock is the break key.
    const clock = await screen.findByRole("button", { name: "Take a break" });
    fireEvent.click(clock);
    const onBreak = screen.getByRole("button", { name: "Back to it" });
    expect(onBreak.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(onBreak);
    expect(screen.getByRole("button", { name: "Take a break" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("says what comes next when the lesson's video ends, in place of the controls", async () => {
    repository.getCourse.mockResolvedValue(course());
    const { container } = renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='a' />);

    await screen.findByRole("heading", { name: "Welcome" });
    fireEvent.ended(container.querySelector("video")!);
    expect(await screen.findByText("Lesson 1 done")).toBeTruthy();
    expect(screen.getByText("Next: 2. Tuning · 10:00")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();

    // The bar's key is the last of the two "Next lesson" keys; the header's is the first.
    const [, barNext] = screen.getAllByRole("button", { name: "Next lesson" });
    fireEvent.click(barNext);
    expect(await screen.findByRole("heading", { name: "Tuning" })).toBeTruthy();
  });

  it("asks how to log the time when the player leaves by the back arrow", async () => {
    timerState.technique = 5 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    fireEvent.click(await screen.findByRole("button", { name: "Back to course" }));
    expect(await screen.findByText("5 min of practice")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("steps to the next and previous lesson from the header", async () => {
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='a' />);

    expect((await screen.findByRole("button", { name: "Previous lesson" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next lesson" }));
    expect(await screen.findByRole("heading", { name: "Tuning" })).toBeTruthy();
    expect(replace).toHaveBeenCalledWith("/shelf/watch/cf_1?lesson=b", undefined, { shallow: true });
  });

  it("never hands out more than the session lasted", async () => {
    timerState.technique = 2 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    fireEvent.click(await screen.findByRole("button", { name: "Split the time" }));
    fireEvent.click(screen.getByRole("button", { name: "More Theory" }));
    fireEvent.click(screen.getByRole("button", { name: "More Theory" }));
    expect((screen.getByRole("button", { name: "More Theory" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("goes back to the lesson when the player keeps practicing", async () => {
    timerState.technique = 5 * 60 * 1000;
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    fireEvent.click(await screen.findByRole("button", { name: "Keep practicing" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Log it" })).toBeNull());
    expect(loggedReport()).toBeUndefined();
    expect(push).not.toHaveBeenCalled();
  });

  it("logs nothing for a session under a minute", async () => {
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='c' />);

    await endSession();
    expect(loggedReport()).toBeUndefined();
    expect(push).toHaveBeenCalledWith("/shelf/course/cf_1");
    expect(toast).toHaveBeenCalled();
  });

  it("switches between a lesson's own video and its slow take", async () => {
    const withTake = course();
    withTake.modules[0].lessons[0] = {
      ...lesson("l_main", "Lick 01"),
      variants: [{ id: "l_slow", title: "Slow", external: false }],
    };
    repository.getCourse.mockResolvedValue(withTake);
    const { container } = renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='l_main' />);

    const openMenu = async () =>
      fireEvent.pointerDown(await screen.findByRole("button", { name: "More" }), { button: 0, ctrlKey: false });

    await openMenu();
    expect(container.querySelector("video")?.getAttribute("src")).toBe("rq-media://course/cf_1/l_main");
    expect(
      (await screen.findByRole("menuitemcheckbox", { name: "Video: Main" })).getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Video: Slow" }));
    expect(container.querySelector("video")?.getAttribute("src")).toBe("rq-media://course/cf_1/l_slow");
    await openMenu();
    expect(
      (await screen.findByRole("menuitemcheckbox", { name: "Video: Slow" })).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("offers no take switch for a lesson with a single video", async () => {
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='a' />);

    fireEvent.pointerDown(await screen.findByRole("button", { name: "More" }), { button: 0, ctrlKey: false });
    await screen.findByRole("menuitem", { name: "Metronome" });
    expect(screen.queryByRole("menuitemcheckbox", { name: "Video: Main" })).toBeNull();
  });

  it("falls back to the lesson to resume when the address names none", async () => {
    repository.getCourse.mockResolvedValue(course());
    renderWithQuery(<CoursePlayer courseId='cf_1' lessonId={null} />);

    expect(await screen.findByRole("heading", { name: "Tuning" })).toBeTruthy();
    expect(screen.getByText("Blues Fundamentals · Lesson 2 of 3")).toBeTruthy();
  });

  it("opens the lesson picked from the list, on screen and in the address", async () => {
    repository.getCourse.mockResolvedValue(course());
    const { container } = renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='a' />);

    await screen.findByRole("heading", { name: "Welcome" });
    expect(container.querySelector("video")?.getAttribute("src")).toBe("rq-media://course/cf_1/a");

    fireEvent.click(screen.getByRole("button", { name: /Tuning/ }));

    expect(screen.getByRole("heading", { name: "Tuning" })).toBeTruthy();
    expect(screen.getByText("Blues Fundamentals · Lesson 2 of 3")).toBeTruthy();
    expect(container.querySelector("video")?.getAttribute("src")).toBe("rq-media://course/cf_1/b");
    expect(screen.getByRole("button", { name: /Tuning/ }).getAttribute("aria-current")).toBe("true");
    expect(replace).toHaveBeenCalledWith("/shelf/watch/cf_1?lesson=b", undefined, { shallow: true });
  });

  it("opens a lesson's files in the panel beside the video", async () => {
    const withFiles = course();
    withFiles.modules[0].lessons[0] = {
      ...lesson("a", "Welcome"),
      attachments: [
        { id: "a_pdf", kind: "pdf", title: "Welcome sheet", ext: ".pdf" },
        { id: "a_mp3", kind: "audio", title: "Welcome backing", ext: ".mp3" },
      ],
    };
    repository.getCourse.mockResolvedValue(withFiles);
    const { container } = renderWithQuery(<CoursePlayer courseId='cf_1' lessonId='a' />);

    // The tab carries how many files the lesson has.
    fireEvent.click(await screen.findByRole("button", { name: /^Files/ }));
    expect(screen.getByText("Welcome sheet")).toBeTruthy();

    // The backing track opens as a bar that stays put while the panel changes.
    fireEvent.click(screen.getByRole("button", { name: "Welcome backing" }));
    expect(container.querySelector("audio")?.getAttribute("src")).toBe("rq-media://course/cf_1/a_mp3");
    fireEvent.click(screen.getByRole("button", { name: "Lessons" }));
    expect(container.querySelector("audio")).toBeTruthy();

    // The bar between video and panel is there to drag.
    expect(screen.getByRole("separator", { name: "Resize the video" })).toBeTruthy();
  });
});
