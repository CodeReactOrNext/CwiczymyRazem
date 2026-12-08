import { describe, expect, it } from "vitest";

import { getIntlWordLocale } from "./dateLocale";

describe("getIntlWordLocale", () => {
  it("keeps an English browser's own region", () => {
    expect(getIntlWordLocale("en", "en-GB")).toBe("en-GB");
    expect(getIntlWordLocale("en", "en")).toBe("en");
  });

  it("stays English on a browser set to another language", () => {
    expect(getIntlWordLocale("en", "pl-PL")).toBe("en");
    expect(getIntlWordLocale("en", undefined)).toBe("en");
  });

  it("follows the app's language whatever the browser speaks", () => {
    expect(getIntlWordLocale("pl", "en-US")).toBe("pl");
  });
});
