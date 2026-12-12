/**
 * Where a player is online from, as their presence entry says it. Only the desktop app and a phone
 * get a mark in the "online" row; a browser on a computer is the usual case and wears nothing.
 */
export type PresencePlatform = "desktop" | "web" | "phone";

interface PlatformSignals {
  /** Running inside the Electron app. */
  isElectron: boolean;
  userAgent: string;
  /** `navigator.userAgentData.mobile`, where the browser has it (Chromium only). */
  mobileHint?: boolean;
}

/**
 * A tablet counts as "web": Android tablets leave "Mobile" out of their user agent, and an iPad
 * asks for the desktop site under a Mac's name.
 */
const PHONE_USER_AGENT = /iPhone|iPod|Android.+Mobile|Windows Phone/i;

export const detectPresencePlatform = ({
  isElectron,
  userAgent,
  mobileHint,
}: PlatformSignals): PresencePlatform => {
  if (isElectron) return "desktop";
  if (mobileHint ?? PHONE_USER_AGENT.test(userAgent)) return "phone";
  return "web";
};
