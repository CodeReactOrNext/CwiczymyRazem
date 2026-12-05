import { describe, expect, it } from "vitest";

import en from "../../../../public/locales/en/jam.json";
import pl from "../../../../public/locales/pl/jam.json";
import { JAM_ORDER, JAM_SOURCES, JAM_STEP_COUNT, JAM_STEPS, JAM_UNITS } from "./jamChecklist";

describe("jam checklist", () => {
  it("puts all 31 steps on the path, each exactly once", () => {
    expect(JAM_STEP_COUNT).toBe(31);
    expect(new Set(JAM_ORDER).size).toBe(31);
    expect([...JAM_ORDER].sort((a, b) => a - b)).toEqual(Object.keys(JAM_STEPS).map(Number).sort((a, b) => a - b));
  });

  it("runs every unit from the easiest step to the hardest", () => {
    for (const unit of JAM_UNITS) {
      const levels = unit.steps.map((id) => JAM_STEPS[id].level);
      expect(levels, unit.id).toEqual([...levels].sort((a, b) => a - b));
    }
  });

  it("names a known source for every step", () => {
    for (const step of Object.values(JAM_STEPS)) {
      expect(step.sources.length, step.title).toBeGreaterThan(0);
      for (const source of step.sources) expect(JAM_SOURCES[source], source).toBeDefined();
    }
  });

  it("names a book by its author alone, with no link", () => {
    for (const [id, source] of Object.entries(JAM_SOURCES)) {
      if (source.kind !== "book") continue;
      expect(source.url, id).toBeNull();
      expect(source.label, id).not.toContain("·");
    }
  });

  it("keeps the English catalog in step with the data", () => {
    for (const step of Object.values(JAM_STEPS)) {
      const text = en.steps[String(step.id) as keyof typeof en.steps];
      expect(text).toEqual({ title: step.title, about: step.about, done_when: step.doneWhen });
    }
    for (const unit of JAM_UNITS) {
      expect(en.units[unit.id as keyof typeof en.units]).toEqual({ title: unit.title, about: unit.about });
    }
  });

  it("translates every step and unit into Polish", () => {
    expect(Object.keys(pl.steps).sort()).toEqual(Object.keys(en.steps).sort());
    expect(Object.keys(pl.units).sort()).toEqual(Object.keys(en.units).sort());
  });
});
