import { describe, expect, it } from "vitest";

import { JAM_ORDER } from "../jamChecklist";
import { JAM_LESSONS as EN } from "./en";
import type { JamFigure } from "./lessonFigures";
import { JAM_LESSON_FIGURES } from "./lessonFigures";
import type { JamLessons } from "./lessonTypes";
import { JAM_LESSONS as PL } from "./pl";

/** Every word a figure shows that is not a note or a chord. */
const figureWords = (figure: JamFigure): string[] => {
  switch (figure.kind) {
    case "beats":
      return figure.rows.map((row) => row.label);
    case "line":
      return figure.groups.map((group) => group.label);
    case "voices":
      return figure.voices.flatMap((voice) => voice.moves ?? []);
    case "scales":
      return figure.rows.map((row) => row.label);
    case "spans":
      return figure.rows.flat().flatMap((segment) => (segment.label ? [segment.label] : []));
    case "flow":
      return figure.stages;
    case "neck":
      return figure.panels.flatMap((panel) => (panel.title ? [panel.title] : []));
    default:
      return [];
  }
};

/** A key like `from_2` is never fit to show; it needs words in every language. */
const isKey = (word: string) => /^[a-z][a-z0-9_]*$/.test(word);

describe.each([
  ["en", EN],
  ["pl", PL],
] as [string, JamLessons][])("%s lessons", (lang, lessons) => {
  it("have a full lesson for every step on the path", () => {
    for (const id of JAM_ORDER) {
      const lesson = lessons[id];
      expect(lesson, `step ${id}`).toBeDefined();
      expect(lesson.idea.length, `step ${id} idea`).toBeGreaterThanOrEqual(2);
      expect(lesson.howTo.length, `step ${id} how to`).toBeGreaterThanOrEqual(3);
      expect(lesson.traps.length, `step ${id} traps`).toBeGreaterThanOrEqual(2);
      expect(lesson.caption, `step ${id} caption`).not.toBe("");
      expect(lesson.listenFor, `step ${id} listen for`).not.toBe("");
    }
    expect(Object.keys(lessons).map(Number).sort((a, b) => a - b)).toEqual([...JAM_ORDER].sort((a, b) => a - b));
  });

  it("put words to every label of their pictures", () => {
    for (const id of JAM_ORDER) {
      const fig = lessons[id].fig ?? {};
      for (const word of figureWords(JAM_LESSON_FIGURES[id])) {
        // English shows a plain-English title as is; a key needs words everywhere.
        const needsWords = isKey(word) || (lang !== "en" && word.includes(" "));
        if (needsWords) expect(fig[word], `${lang} step ${id}: "${word}"`).toBeTruthy();
      }
    }
  });
});

describe("lesson figures", () => {
  it("draw a picture for every step", () => {
    for (const id of JAM_ORDER) expect(JAM_LESSON_FIGURES[id], `step ${id}`).toBeDefined();
  });

  it("label each move between two notes of a voice", () => {
    for (const figure of Object.values(JAM_LESSON_FIGURES)) {
      if (figure.kind !== "voices") continue;
      for (const voice of figure.voices) {
        expect(voice.notes).toHaveLength(figure.chords.length);
        if (voice.moves) expect(voice.moves).toHaveLength(voice.notes.length - 1);
      }
    }
  });

  it("keep notes inside their bar and frets inside their window", () => {
    for (const figure of Object.values(JAM_LESSON_FIGURES)) {
      if (figure.kind === "beats") {
        for (const row of figure.rows) for (const note of row.notes) expect(note.at).toBeLessThan(row.slots);
      }
      if (figure.kind === "neck") {
        for (const panel of figure.panels) {
          for (const dot of panel.dots) {
            expect(dot.fret).toBeGreaterThanOrEqual(panel.from);
            expect(dot.fret).toBeLessThanOrEqual(panel.to);
          }
        }
      }
    }
  });
});
