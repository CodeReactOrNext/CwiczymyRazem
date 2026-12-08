import type { CommunityTab } from "feature/logsBox/hooks/useCommunityDrawer";

/**
 * How tall the community panel's box is, and which of its tabs scroll inside that box.
 *
 * Phones used to get no height at all: the chat's message list then stretched the card to the
 * full length of the conversation and left the composer a couple of thousand pixels below the
 * fold, and the feed ran off the bottom of the page with its tab rail scrolled away with it.
 * So on phones the panel is a screen-sized box that scrolls inside itself — the shape the
 * drawer already has — and from `sm` up nothing changes.
 */

/** A box the height of the phone's screen, with the bottom nav still in view under it. */
const MOBILE_PANEL_HEIGHT = "h-[85dvh]";

/** The box the tall tabs have always had on wider screens. */
const DESKTOP_PANEL_HEIGHT = "sm:h-[650px] lg:h-[800px]";

/**
 * Fills its box and scrolls in it, with the panel's scrollbar. `relative` makes it the containing
 * block of everything absolute inside — without it each row's `sr-only` status sat at its spot in
 * the full-length list, positioned off the card instead of the scroller, so the overflow didn't
 * clip it and the phone page grew ~1900px of empty scroll under the feed. `overflow-x-hidden`,
 * because a vertical scroller scrolls sideways too, and a Motivate key sliding out of an avatar
 * at the top reaches past a phone's edge.
 */
export const PANEL_SCROLL_CLASS =
  "relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden scrollbar scrollbar-track-transparent scrollbar-thumb-zinc-600";

/**
 * Scrolls inside the panel on phones and grows the page from `sm` up — the feed's shape
 * everywhere but the drawer, where it scrolls at every width.
 */
export const MOBILE_PANEL_SCROLL_CLASS = `${PANEL_SCROLL_CLASS} sm:flex-none sm:overflow-visible`;

/**
 * The panel's height for the open tab. `hasOwnHeight` means something outside sized it already —
 * the drawer — and then the panel adds no height of its own.
 */
export const panelHeightClass = ({
  tab,
  hasOwnHeight,
}: {
  tab: CommunityTab;
  hasOwnHeight: boolean;
}): string => {
  if (hasOwnHeight) return "";
  // The feed is a page-long list from `sm` up, as it has always been: only phones bound it.
  if (tab === "logs") return `${MOBILE_PANEL_HEIGHT} sm:h-auto`;

  return `${MOBILE_PANEL_HEIGHT} ${DESKTOP_PANEL_HEIGHT}`;
};

/**
 * The surface and padding of the panel itself.
 *
 * On a phone's page there is none: the page's gutter, the panel and the card took 128 of 390px
 * between them, and the styleguide allows one level of card there. The feed's cards lie straight
 * on the page (`feed-on-page` is for their light-theme colour), and the tabs that aren't made of
 * cards bring a surface of their own — see {@link MOBILE_TAB_SURFACE_CLASS}. The drawer has no
 * surface at any width, only the padding.
 */
export const panelSurfaceClass = (contained: boolean): string =>
  contained
    ? "p-1 pb-3 xs:p-5 xs:pb-0"
    : "feed-on-page bg-transparent p-0 sm:bg-zinc-800/40 sm:p-5 sm:pb-0";

/** The card a chat or the changelog sits in on a phone's page, where the panel has no surface. */
export const MOBILE_TAB_SURFACE_CLASS =
  "rounded-lg bg-zinc-800/40 p-2 sm:rounded-none sm:bg-transparent sm:p-0";

/** Where the feed scrolls: in the drawer at every width, on a page only on phones. */
export const feedScrollClass = (contained: boolean): string =>
  contained ? PANEL_SCROLL_CLASS : MOBILE_PANEL_SCROLL_CLASS;
