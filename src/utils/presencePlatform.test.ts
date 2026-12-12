import { describe, expect, it } from "vitest";

import { detectPresencePlatform } from "./presencePlatform";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const IPAD_DESKTOP_SITE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

describe("detectPresencePlatform", () => {
  it("marks the desktop app, whatever the user agent says", () => {
    expect(
      detectPresencePlatform({ isElectron: true, userAgent: WINDOWS_CHROME }),
    ).toBe("desktop");
    expect(
      detectPresencePlatform({
        isElectron: true,
        userAgent: IPHONE,
        mobileHint: true,
      }),
    ).toBe("desktop");
  });

  it("knows a phone by its user agent", () => {
    expect(
      detectPresencePlatform({ isElectron: false, userAgent: IPHONE }),
    ).toBe("phone");
    expect(
      detectPresencePlatform({ isElectron: false, userAgent: ANDROID_PHONE }),
    ).toBe("phone");
  });

  it("leaves tablets and computers in the browser as web", () => {
    expect(
      detectPresencePlatform({ isElectron: false, userAgent: ANDROID_TABLET }),
    ).toBe("web");
    expect(
      detectPresencePlatform({
        isElectron: false,
        userAgent: IPAD_DESKTOP_SITE,
      }),
    ).toBe("web");
    expect(
      detectPresencePlatform({ isElectron: false, userAgent: WINDOWS_CHROME }),
    ).toBe("web");
  });

  it("trusts the browser's own mobile hint over the user agent", () => {
    expect(
      detectPresencePlatform({
        isElectron: false,
        userAgent: WINDOWS_CHROME,
        mobileHint: true,
      }),
    ).toBe("phone");
    expect(
      detectPresencePlatform({
        isElectron: false,
        userAgent: ANDROID_PHONE,
        mobileHint: false,
      }),
    ).toBe("web");
  });
});
