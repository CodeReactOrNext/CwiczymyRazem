import { describe, expect, it } from "vitest";

import {
  addHoliday,
  cancelHoliday,
  getCurrentHoliday,
  getHolidayDaysInYear,
  getHolidayLength,
  getHolidayReturnDay,
  getStreakHolidays,
  isHolidayDay,
  validateHoliday,
} from "../streakHolidays";

const TODAY = "2026-12-10";

describe("streak holidays", () => {
  it("reads only well-formed ranges, oldest first", () => {
    expect(
      getStreakHolidays({
        streakHolidays: [
          { from: "2026-12-21", to: "2027-01-03" },
          { from: "2026-08-01", to: "2026-08-05" },
          { from: "2026-09-10", to: "2026-09-01" },
          { from: "bad", to: "2026-09-01" },
          null,
        ],
      }),
    ).toEqual([
      { from: "2026-08-01", to: "2026-08-05" },
      { from: "2026-12-21", to: "2027-01-03" },
    ]);
    expect(getStreakHolidays({ streakHolidays: "nope" })).toEqual([]);
    expect(getStreakHolidays(undefined)).toEqual([]);
  });

  it("matches days inside a range, ends included", () => {
    const holidays = [{ from: "2026-12-21", to: "2027-01-03" }];

    expect(isHolidayDay("2026-12-21", holidays)).toBe(true);
    expect(isHolidayDay("2027-01-03", holidays)).toBe(true);
    expect(isHolidayDay("2027-01-04", holidays)).toBe(false);
    expect(getHolidayLength(holidays[0])).toBe(14);
    expect(getHolidayReturnDay(holidays[0])).toBe("2027-01-04");
  });

  it("accepts a holiday planned ahead within the limits", () => {
    expect(
      validateHoliday([], { from: "2026-12-21", to: "2027-01-03" }, TODAY),
    ).toBeNull();
    expect(validateHoliday([], { from: TODAY, to: TODAY }, TODAY)).toBeNull();
  });

  it("refuses one that reaches back, runs long or overlaps", () => {
    expect(
      validateHoliday([], { from: "2026-12-09", to: "2026-12-12" }, TODAY),
    ).toBe("past");
    expect(
      validateHoliday([], { from: "2026-12-21", to: "2027-01-04" }, TODAY),
    ).toBe("too_long");
    expect(
      validateHoliday([], { from: "2026-12-21", to: "2026-12-20" }, TODAY),
    ).toBe("order");
    expect(
      validateHoliday(
        [{ from: "2026-12-20", to: "2026-12-22" }],
        { from: "2026-12-22", to: "2026-12-24" },
        TODAY,
      ),
    ).toBe("overlap");
  });

  it("caps the holiday days that fall in one year", () => {
    const taken = [
      { from: "2026-07-01", to: "2026-07-14" },
      { from: "2026-08-01", to: "2026-08-10" },
    ];

    expect(getHolidayDaysInYear(taken, 2026)).toBe(24);
    expect(
      validateHoliday(taken, { from: "2026-12-20", to: "2026-12-23" }, TODAY),
    ).toBeNull();
    expect(
      validateHoliday(taken, { from: "2026-12-20", to: "2026-12-24" }, TODAY),
    ).toBe("year_cap");
    // Days after New Year count towards the next year.
    expect(
      validateHoliday(taken, { from: "2026-12-29", to: "2027-01-08" }, TODAY),
    ).toBeNull();
  });

  it("cancels one ahead and cuts one under way short", () => {
    const past = { from: "2026-08-01", to: "2026-08-05" };
    const ahead = { from: "2026-12-21", to: "2027-01-03" };
    const now = { from: "2026-12-05", to: "2026-12-15" };

    expect(cancelHoliday([past, ahead], TODAY)).toEqual([past]);
    expect(cancelHoliday([past, now], TODAY)).toEqual([
      past,
      { from: "2026-12-05", to: "2026-12-09" },
    ]);
    expect(cancelHoliday([{ from: TODAY, to: "2026-12-12" }], TODAY)).toEqual(
      [],
    );
    expect(getCurrentHoliday([past, now, ahead], TODAY)).toEqual(now);
  });

  it("keeps the list sorted when one is added", () => {
    expect(
      addHoliday([{ from: "2026-12-21", to: "2026-12-24" }], {
        from: "2026-08-01",
        to: "2026-08-02",
      }).map((h) => h.from),
    ).toEqual(["2026-08-01", "2026-12-21"]);
  });
});
