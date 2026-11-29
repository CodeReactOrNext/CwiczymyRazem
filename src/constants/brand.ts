import { DISCORD_INVITE_URL } from "constants/community";

/**
 * Riff Quest's own presence outside the site: the profiles, the way the brand
 * describes itself, and the Organization it declares in JSON-LD. About, the
 * footer, /press, /links and the home page's schema all read from here, so a
 * new profile is one entry rather than five edits that drift apart.
 */

export const BRAND_NAME = "Riff Quest";
export const BRAND_URL = "https://riff.quest";

/** Support, press and partnership mail. Shown on /contact and /press. */
export const SUPPORT_EMAIL = "mjablonskidev@gmail.com";

export type BrandProfileId =
  | "instagram"
  | "tiktok"
  | "youtube"
  | "discord"
  | "buymeacoffee";

export interface BrandProfile {
  id: BrandProfileId;
  label: string;
  /** What the reader sees next to the label: the handle, or what the link opens. */
  handle: string;
  url: string;
  /**
   * Listed in the Organization's sameAs. Off for the Discord invite: an invite
   * is a door into the server, not a profile page about the brand, and it can
   * be rotated.
   */
  sameAs: boolean;
}

export const BRAND_PROFILES: readonly BrandProfile[] = [
  {
    id: "instagram",
    label: "Instagram",
    handle: "@riff.quest",
    url: "https://www.instagram.com/riff.quest/",
    sameAs: true,
  },
  {
    id: "tiktok",
    label: "TikTok",
    handle: "@riffquest",
    url: "https://www.tiktok.com/@riffquest",
    sameAs: true,
  },
  {
    id: "youtube",
    label: "YouTube",
    handle: "@riffquest-k3p",
    url: "https://www.youtube.com/@riffquest-k3p",
    sameAs: true,
  },
  {
    id: "discord",
    label: "Discord",
    handle: "Community server",
    url: DISCORD_INVITE_URL,
    sameAs: false,
  },
  {
    id: "buymeacoffee",
    label: "Buy Me a Coffee",
    handle: "riffquest",
    url: "https://buymeacoffee.com/riffquest",
    sameAs: true,
  },
];

export const BRAND_SAME_AS = BRAND_PROFILES.filter((p) => p.sameAs).map(
  (p) => p.url,
);

/**
 * The one Organization node. Pages embed it whole (home, About, Contact,
 * press) so every copy carries the same @id and sameAs.
 */
export const ORGANIZATION_JSON_LD = {
  "@type": "Organization",
  "@id": `${BRAND_URL}/#organization`,
  name: BRAND_NAME,
  alternateName: "riff.quest",
  url: BRAND_URL,
  logo: `${BRAND_URL}/favicon/apple-touch-icon.png`,
  sameAs: BRAND_SAME_AS,
} as const;

/**
 * The same description cut to the three lengths bios and directories ask for:
 * a tagline (~60), a bio or meta description (~160) and a directory listing
 * (~500). Facts follow the riff-quest skill: a tracker with a game layer, free
 * with no paywalls, built by one person.
 */
export const BRAND_DESCRIPTIONS = {
  short: "The free guitar practice tracker that plays like a game.",
  medium:
    "Riff Quest is a free guitar practice tracker that plays like a game: log sessions, keep a streak, follow ready-made routines and climb the leaderboards.",
  long: "Riff Quest is a free guitar practice tracker that plays like a game. Log a session with the timer or play exercises, routines and songs in the app, and the time turns into points, a streak multiplier and a level. It also shows which of four areas you keep skipping: technique, theory, ear training or creative work. When you don't know what to play, there are 200+ exercises, ready-made routines and a guided learning path. No subscriptions, no paywalls: one guitarist builds it and players fund it.",
} as const;

export const BRAND_DESCRIPTION_LIMITS = {
  short: 60,
  medium: 160,
  long: 500,
} as const;
