// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { JAM_ORDER, JAM_STEPS } from "../data/jamChecklist";
import { JAM_LESSONS } from "../data/lessons/en";
import { JAM_LESSON_FIGURES } from "../data/lessons/lessonFigures";
import { JamLessonDialog } from "./JamLessonDialog";
import { JamLessonFigure } from "./JamLessonFigure";

afterEach(cleanup);

const renderLesson = (stepId: number, overrides: Partial<Parameters<typeof JamLessonDialog>[0]> = {}) => {
  const props = {
    step: JAM_STEPS[stepId],
    number: 11,
    unitTitle: "Chord tones",
    done: false,
    open: true,
    onOpenChange: vi.fn(),
    onTick: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JamLessonDialog {...props} />
    </QueryClientProvider>,
  );
  return props;
};

describe("JamLessonDialog", () => {
  it("reads the step's lesson, with its picture", async () => {
    renderLesson(7);

    expect(screen.getByRole("heading", { name: "Guide tones" })).toBeTruthy();
    expect(await screen.findByText(JAM_LESSONS[7].caption)).toBeTruthy();
    expect(screen.getByText(JAM_LESSONS[7].howTo[0])).toBeTruthy();
    expect(screen.getAllByText("½ step").length).toBeGreaterThan(0);
  });

  it("ticks the step and closes", async () => {
    const props = renderLesson(7);
    await screen.findByText(JAM_LESSONS[7].caption);

    fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));

    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(props.onTick).toHaveBeenCalledTimes(1);
  });

  it("shows a ticked step as done, with nothing left to tick", async () => {
    renderLesson(7, { done: true });
    await screen.findByText(JAM_LESSONS[7].caption);

    expect(screen.queryByRole("button", { name: "Mark as done" })).toBeNull();
  });
});

describe("JamLessonFigure", () => {
  it.each(JAM_ORDER.map((id) => [id]))("draws the picture of step %i", (id) => {
    const { container } = render(<JamLessonFigure figure={JAM_LESSON_FIGURES[id]} words={JAM_LESSONS[id].fig} />);
    expect(container.firstChild).not.toBeNull();
    expect(container.textContent).not.toMatch(/\b[a-z]+_[a-z0-9]+\b/);
  });
});
