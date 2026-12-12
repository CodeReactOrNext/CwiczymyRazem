import { EFFECTS_BY_ID } from "../data/effectDefinitions";
import type { BoardTier } from "../data/rigHardware";
import { boardTierOf } from "../data/rigHardware";
import type {
  EffectInventoryItem,
  EffectJackLayout,
  PedalboardPlacement,
} from "../types/arsenal.types";

/**
 * Geometry of the pedalboard, shared by the editable board (Rig) and the
 * read-only one on a public profile, so a pedal lands in the same spot in both.
 *
 * Everything is in board percentages: `xPct`/`yPct` are a pedal's top-left
 * corner on the surface, whatever size that surface is.
 *
 * Percentages, and not units, because that is what is stored: a board saved on
 * one case and reopened on another keeps its proportions rather than its inches.
 * What changes with the case is the *scale* — a pedal is a fixed number of board
 * units tall (`PEDAL_H`) whatever it stands on, so a wider case turns that into
 * a smaller percentage, and more pedals fit. Which is the whole mechanic: the
 * pedals never shrink, the case grows around them.
 *
 * So nothing here is a constant any more. Every measurement is derived from the
 * case the player owns, by `geometryFor`, and handed to the functions that need
 * it. See `data/rigHardware` for the ladder itself.
 */

/**
 * A pedal's own height, in board units. The one fixed dimension in the system —
 * every other number here is measured against it.
 *
 * Its value is the one the original single board was drawn at (42% of a 16 × 7
 * deck), so the bottom rung of the case ladder renders pixel for pixel the board
 * everybody already had before the ladder existed.
 */
export const PEDAL_H = 2.94;

/** Case edge to first pedal, and the strip left above and below each row. */
const EDGE = 0.48;
const MARGIN_Y = 0.385;

/** The channel between two rows: where the cable to the row below runs. */
const ROW_GAP = 0.35;

/** Breathing room left between two pedals whenever the board places them. */
const GAP = 0.24;

export interface BoardGeometry {
  tier: BoardTier;
  /** The deck, in board units. */
  w: number;
  h: number;
  rows: number;
  /** …and in the units both looms draw in (`utils/cableGeometry`). */
  viewW: number;
  viewH: number;
  /** A pedal's height as a share of this deck — its width follows the image. */
  pedalHPct: number;
  /** The top of each row, in board percent. */
  rowYPct: number[];
  edgePct: number;
  gapPct: number;
}

/**
 * The deck a case gives you, worked out from the one fixed dimension.
 *
 * Memoised on the tier, because this is read on every render of the board and
 * every one of its cables, and because a stable object identity is what keeps
 * the `useMemo`s downstream from re-running for a board that has not changed.
 */
const geometryCache = new Map<number, BoardGeometry>();

export const geometryFor = (tier: BoardTier): BoardGeometry => {
  const cached = geometryCache.get(tier.id);
  if (cached) return cached;

  const h = MARGIN_Y * 2 + tier.rows * PEDAL_H + (tier.rows - 1) * ROW_GAP;
  const geometry: BoardGeometry = {
    tier,
    w: tier.w,
    h,
    rows: tier.rows,
    viewW: tier.w * 10,
    viewH: h * 10,
    pedalHPct: (PEDAL_H / h) * 100,
    rowYPct: Array.from(
      { length: tier.rows },
      (_, row) => ((MARGIN_Y + row * (PEDAL_H + ROW_GAP)) / h) * 100,
    ),
    edgePct: (EDGE / tier.w) * 100,
    gapPct: (GAP / tier.w) * 100,
  };
  geometryCache.set(tier.id, geometry);
  return geometry;
};

/** The deck a stored tier index means. The entry point for everything else. */
export const geometryOf = (storedTier?: number | null): BoardGeometry =>
  geometryFor(boardTierOf(storedTier));

/** Aspect used for an image we have no size for (a typical single pedal). */
export const DEFAULT_ASPECT = 480 / 515;

/**
 * What a pedal of this aspect takes across the deck, in board percent.
 *
 * Its real width is `PEDAL_H * aspect` whatever it stands on, so the share of
 * the board it eats is that over the deck's width — the same pedal on a wider
 * case is the same pedal, drawn smaller.
 */
export const widthPctForAspect = (geo: BoardGeometry, aspect: number) =>
  ((PEDAL_H * aspect) / geo.w) * 100;

/**
 * Intrinsic width/height of every pedal image in
 * `public/static/images/effects`. Knowing the aspect up front — instead of
 * waiting for `img.onLoad` — lets the board place pedals without overlap on
 * the very first render. Images that report a different natural size once
 * loaded win over this table, and an image missing from it falls back to
 * `DEFAULT_ASPECT`.
 */
export const EFFECT_IMAGE_ASPECT: Record<number | string, number> = {
  1: 409 / 510,
  2: 410 / 511,
  3: 408 / 544,
  4: 408 / 544,
  5: 416 / 552,
  6: 413 / 515,
  7: 263 / 439,
  8: 264 / 447,
  9: 264 / 437,
  10: 480 / 515,
  11: 777 / 515,
  12: 777 / 515,
  13: 781 / 515,
  14: 776 / 515,
  15: 462 / 515,
  16: 264 / 447,
  17: 264 / 447,
  18: 326 / 535,
  19: 326 / 535,
  20: 326 / 535,
  21: 319 / 535,
  22: 414 / 544,
  23: 414 / 544,
  24: 414 / 544,
  25: 462 / 503,
  26: 462 / 515,
  27: 263 / 440,
  28: 326 / 535,
  29: 340 / 535,
  30: 347 / 535,
  31: 339 / 535,
  32: 343 / 535,
  33: 355 / 535,
  34: 777 / 515,
  35: 454 / 515,
  36: 335 / 800,
  37: 343 / 800,
  38: 343 / 800,
  39: 462 / 800,
  40: 479 / 800,
  41: 472 / 800,
  42: 438 / 800,
  43: 501 / 800,
  44: 399 / 800,
  45: 490 / 800,
  46: 488 / 800,
  47: 418 / 800,
  48: 444 / 800,
  49: 543 / 800,
  50: 551 / 800,
  51: 399 / 800,
  52: 450 / 800,
  53: 472 / 800,
  54: 451 / 800,
  55: 436 / 800,
  56: 727 / 735,
  57: 673 / 483,
  58: 570 / 619,
  59: 492 / 749,
  60: 559 / 736,
  61: 525 / 761,
  62: 294 / 511,
  63: 548 / 486,
  64: 341 / 526,
  65: 480 / 453,
  66: 222 / 445,
  67: 540 / 438,
};

/** How finely `packInOrder` walks a row past a tall enclosure above it. */
const SCAN_STEP_PCT = 0.5;

/**
 * How far a candidate spot is nudged off the neighbour it was measured from, so
 * floating-point noise cannot turn "exactly touching" into "overlapping".
 */
const NUDGE = 1e-6;

/** Positions that differ by less than this are the same position. */
const EPSILON = 0.01;

export interface LayoutBox {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct?: number;
}

/** Resolves a pedalboard placement to the width its pedal takes on the board. */
export type WidthResolver = ((itemId: string) => number) & {
  heightOf?: (itemId: string) => number;
};

export const heightPctFor = (
  geo: BoardGeometry,
  widthOf: WidthResolver,
  itemId: string,
) => widthOf.heightOf?.(itemId) ?? geo.pedalHPct;

const boxesOverlap = (
  geo: BoardGeometry,
  a: LayoutBox,
  b: LayoutBox,
  gap: number,
) =>
  a.xPct < b.xPct + b.wPct + gap &&
  a.xPct + a.wPct + gap > b.xPct &&
  a.yPct < b.yPct + (b.hPct ?? geo.pedalHPct) &&
  a.yPct + (a.hPct ?? geo.pedalHPct) > b.yPct;

/**
 * Does `box` hit anything in `others`? `gap` is the clearance demanded on top
 * of the pedals' own footprints — zero when the player drags a pedal snug
 * against its neighbour, wider when the board picks a spot on its own.
 */
export const collidesWithAny = (
  geo: BoardGeometry,
  box: LayoutBox,
  others: LayoutBox[],
  gap = 0,
) => others.some((other) => boxesOverlap(geo, box, other, gap));

const isOnBoard = (geo: BoardGeometry, box: LayoutBox) =>
  box.xPct >= -EPSILON &&
  box.yPct >= -EPSILON &&
  box.xPct + box.wPct <= 100 + EPSILON &&
  box.yPct + (box.hPct ?? geo.pedalHPct) <= 100 + EPSILON;

/** Drops values that are the same position as one already kept. */
const distinct = (values: number[]) =>
  values.filter(
    (value, i) =>
      values.findIndex((other) => Math.abs(other - value) < EPSILON) === i,
  );

/**
 * Heights a pedal is tried at. The rows first, because that is where the board
 * would put it; then every height the pedals already standing there suggest —
 * level with one, just under one, just over one — because the board is free
 * placement, and a pedal dragged half a row down leaves its room at a height no
 * row line passes through.
 */
const candidateYs = (
  geo: BoardGeometry,
  occupied: LayoutBox[],
  hPct: number,
) => {
  const maxY = 100 - hPct;
  const rows = geo.rowYPct.map((rowY) => Math.min(rowY, maxY));
  const loose = occupied
    .flatMap((box) => {
      const boxH = box.hPct ?? geo.pedalHPct;
      return [box.yPct, box.yPct + boxH + NUDGE, box.yPct - hPct - NUDGE];
    })
    .concat([0, maxY])
    .filter((yPct) => yPct >= -EPSILON && yPct <= maxY + EPSILON)
    .map((yPct) => Math.max(0, Math.min(maxY, yPct)))
    .sort((a, b) => a - b);
  return { rows: distinct(rows), loose: distinct(loose) };
};

/**
 * Every place along one height a pedal could stand flush against something:
 * the right-hand end of the deck, either side of each pedal it would share the
 * height with, and the left-hand end. Right to left, the way the signal runs.
 *
 * Measured off the neighbours rather than stepped across the deck, so a gap
 * exactly as wide as the pedal is found — a scan in fixed steps walks straight
 * past one that does not happen to line up with its grid.
 */
const candidateXs = (
  geo: BoardGeometry,
  occupied: LayoutBox[],
  yPct: number,
  wPct: number,
  hPct: number,
  gap: number,
  edge: number,
) => {
  const xs = [100 - edge - wPct, edge];
  for (const box of occupied) {
    const boxH = box.hPct ?? geo.pedalHPct;
    if (box.yPct >= yPct + hPct || box.yPct + boxH <= yPct) continue;
    xs.push(box.xPct - gap - wPct - NUDGE, box.xPct + box.wPct + gap + NUDGE);
  }
  return distinct(
    xs.filter(
      (xPct) => xPct >= edge - EPSILON && xPct + wPct <= 100 - edge + EPSILON,
    ),
  ).sort((a, b) => b - a);
};

export interface FreeSpotOptions {
  /**
   * Also try the spots the board would never pick by itself — hard against a
   * neighbour — once the comfortable ones are all gone, so a gap a player can
   * see is a gap the board will use. The case walls keep their margin: the
   * input and amp jacks live there.
   * Default `true`; only the shop's slot count asks for the comfortable fill.
   */
  snug?: boolean;
}

/**
 * First spot in signal order where a `wPct`-wide pedal fits without touching
 * anything already on the board. The signal runs right to left, so the search
 * starts hard against the input jack's own corner and walks towards the amp.
 *
 * Tried in rounds, each only once the one before has come up empty: the rows,
 * with breathing room; any height at all, with breathing room; and then — when
 * `snug` — the same two again with none. That last round is what stops the
 * board saying "full" about room the player can see: a gap they cleared by hand
 * is a gap, even when it is not a whole pedal plus margins wide. `null` means
 * the board really is full.
 */
export const findFreeSpot = (
  geo: BoardGeometry,
  occupied: LayoutBox[],
  wPct: number,
  hPct = geo.pedalHPct,
  { snug = true }: FreeSpotOptions = {},
): { xPct: number; yPct: number } | null => {
  if (hPct > 100 || wPct > 100) return null;

  const { rows, loose } = candidateYs(geo, occupied, hPct);
  const rounds: { ys: number[]; gap: number; edge: number }[] = [
    { ys: rows, gap: geo.gapPct, edge: geo.edgePct },
    { ys: loose, gap: geo.gapPct, edge: geo.edgePct },
  ];
  if (snug) {
    rounds.push(
      { ys: rows, gap: 0, edge: geo.edgePct },
      { ys: loose, gap: 0, edge: geo.edgePct },
    );
  }

  for (const { ys, gap, edge } of rounds) {
    for (const yPct of ys) {
      for (const xPct of candidateXs(
        geo,
        occupied,
        yPct,
        wPct,
        hPct,
        gap,
        edge,
      )) {
        const box = { xPct, yPct, wPct, hPct };
        if (isOnBoard(geo, box) && !collidesWithAny(geo, box, occupied, gap)) {
          return { xPct, yPct };
        }
      }
    }
  }
  return null;
};

/**
 * How many ordinary pedals a case holds, packed as tight as the board itself
 * would pack them.
 *
 * Counted by actually filling the thing rather than by dividing one number by
 * another, so the figure on the shop card is the figure the board will honour —
 * including the half-pedal of edge it will not use. Ordinary meaning
 * `DEFAULT_ASPECT`: a board of wide enclosures holds fewer, and the card says
 * "about", because it is a guide and not a promise.
 *
 * Cached per tier: the fill is cheap but not free, and the shop asks for all
 * every rung on every render.
 */
const slotCache = new Map<number, number>();

export const slotEstimate = (geo: BoardGeometry): number => {
  const cached = slotCache.get(geo.tier.id);
  if (cached !== undefined) return cached;

  const wPct = widthPctForAspect(geo, DEFAULT_ASPECT);
  const occupied: LayoutBox[] = [];
  for (;;) {
    const spot = findFreeSpot(geo, occupied, wPct, geo.pedalHPct, {
      snug: false,
    });
    if (!spot) break;
    occupied.push({ ...spot, wPct });
  }
  slotCache.set(geo.tier.id, occupied.length);
  return occupied.length;
};

/** A box that knows whose it is — what trading two pedals over has to name. */
export interface BoardBox extends LayoutBox {
  itemId: string;
}

/** Alignments a pedal is tried at inside a slot: flush left, centred, flush right. */
const SLOT_ALIGNMENTS = [0, 0.5, 1];

/**
 * Where a `wPct`-wide pedal stands in a slot another pedal is vacating. The
 * two are rarely the same width, so the slot is a region rather than a
 * position: the pedal is tried flush left, centred and flush right, and takes
 * the first of those that clears the rest of the board. `null` when a wider
 * pedal simply cannot be squeezed into a narrower neighbour's place.
 */
const fitInSlot = (
  geo: BoardGeometry,
  slot: LayoutBox,
  wPct: number,
  others: LayoutBox[],
  hPct = geo.pedalHPct,
): { xPct: number; yPct: number } | null => {
  for (const align of SLOT_ALIGNMENTS) {
    const xPct = Math.max(
      0,
      Math.min(100 - wPct, slot.xPct + (slot.wPct - wPct) * align),
    );
    const yPct = Math.min(slot.yPct, 100 - hPct);
    const box = { xPct, yPct, wPct, hPct };
    if (isOnBoard(geo, box) && !collidesWithAny(geo, box, others)) {
      return { xPct, yPct };
    }
  }
  return null;
};

/**
 * The pedal a dragged one is standing on: the one its centre has crossed into.
 *
 * Centre-crossing rather than first touch is what makes carrying a pedal over
 * its neighbour feel deliberate — the two only trade places once the dragged
 * pedal has really covered the other one.
 */
export const findSwapTarget = (
  geo: BoardGeometry,
  dragged: LayoutBox,
  others: BoardBox[],
): BoardBox | null => {
  const xPct = dragged.xPct + dragged.wPct / 2;
  const yPct = dragged.yPct + (dragged.hPct ?? geo.pedalHPct) / 2;
  return (
    others.find(
      (box) =>
        xPct >= box.xPct &&
        xPct <= box.xPct + box.wPct &&
        yPct >= box.yPct &&
        yPct <= box.yPct + (box.hPct ?? geo.pedalHPct),
    ) ?? null
  );
};

export interface SwapPlan {
  /** Where the pedal being traded with moves to. */
  target: { xPct: number; yPct: number };
  /** The slot the dragged pedal now owns, and drops into when it is let go. */
  home: { xPct: number; yPct: number };
}

/**
 * Trades the slot a dragged pedal owns for the one it is standing on, which is
 * how the board is reordered: the signal runs row by row from the right, so
 * exchanging two pedals' places exchanges their places in the chain.
 *
 * Both halves have to land somewhere legal or nothing moves — `null` means the
 * pair cannot trade (a wide pedal and the narrow gap it was dragged onto), and
 * the drag carries on as an ordinary move.
 */
export const planSwap = (
  geo: BoardGeometry,
  home: LayoutBox,
  target: BoardBox,
  others: LayoutBox[],
): SwapPlan | null => {
  const targetSpot = fitInSlot(geo, home, target.wPct, others, target.hPct);
  if (!targetSpot) return null;

  const homeSpot = fitInSlot(
    geo,
    target,
    home.wPct,
    [...others, { ...targetSpot, wPct: target.wPct, hPct: target.hPct }],
    home.hPct,
  );
  return homeSpot ? { target: targetSpot, home: homeSpot } : null;
};

/** Which row a stored `yPct` belongs to — used to read the board in order. */
export const rowIndexOf = (geo: BoardGeometry, yPct: number) => {
  let closest = 0;
  for (let i = 1; i < geo.rowYPct.length; i++) {
    if (
      Math.abs(yPct - geo.rowYPct[i]) < Math.abs(yPct - geo.rowYPct[closest])
    ) {
      closest = i;
    }
  }
  return closest;
};

/**
 * Row first, then right to left — the order the signal runs through the board,
 * which is the order a real one is wired in: a pedal takes its input on its
 * right face and hands its output out of its left, so a chain built out of them
 * travels leftwards. The input jack sits at the top right and the amp jack at
 * the bottom left, so tracing the cable and following the chain are the same
 * act. `data/signalChain` judges the chain in this order, which is why
 * `tidyBoard` can straighten a board without ever rewiring it.
 */
export const inChainOrder = (
  geo: BoardGeometry,
  items: PedalboardPlacement[],
) =>
  [...items].sort(
    (a, b) =>
      rowIndexOf(geo, a.yPct) - rowIndexOf(geo, b.yPct) || b.xPct - a.xPct,
  );

export interface BoardLayout {
  /** Pedals that fit, with the positions they should render at. */
  placed: PedalboardPlacement[];
  /** Pedals the board has no room for — nothing is ever dropped silently. */
  overflow: PedalboardPlacement[];
  /** True when `placed` moved anything, i.e. the layout is worth saving. */
  changed: boolean;
}

const buildLayout = (
  original: PedalboardPlacement[],
  placed: PedalboardPlacement[],
  overflow: PedalboardPlacement[],
): BoardLayout => {
  const byId = new Map(original.map((item) => [item.itemId, item]));
  const changed = placed.some((item) => {
    const before = byId.get(item.itemId);
    return (
      !before ||
      Math.abs(before.xPct - item.xPct) > EPSILON ||
      Math.abs(before.yPct - item.yPct) > EPSILON
    );
  });
  return { placed, overflow, changed };
};

/**
 * Takes the stored board and returns one where no two pedals overlap.
 *
 * Pedals sitting on a free spot keep it — free placement is the point of the
 * board. Only the ones landing on top of a neighbour (or hanging off the
 * surface) get moved to the first free spot, and anything the board has no
 * room for at all comes back as `overflow` rather than being thrown away.
 */
export const layoutBoard = (
  geo: BoardGeometry,
  items: PedalboardPlacement[],
  widthOf: WidthResolver,
): BoardLayout => {
  const kept: LayoutBox[] = [];
  const placed: PedalboardPlacement[] = [];
  const loose: PedalboardPlacement[] = [];

  for (const item of items) {
    const box = {
      xPct: item.xPct,
      yPct: item.yPct,
      wPct: widthOf(item.itemId),
      hPct: heightPctFor(geo, widthOf, item.itemId),
    };
    if (isOnBoard(geo, box) && !collidesWithAny(geo, box, kept)) {
      kept.push(box);
      placed.push(item);
    } else {
      loose.push(item);
    }
  }

  const overflow: PedalboardPlacement[] = [];
  for (const item of loose) {
    const wPct = widthOf(item.itemId);
    const hPct = heightPctFor(geo, widthOf, item.itemId);
    const spot = findFreeSpot(geo, kept, wPct, hPct);
    if (!spot) {
      overflow.push(item);
      continue;
    }
    kept.push({ ...spot, wPct, hPct });
    placed.push({ ...item, ...spot });
  }

  return buildLayout(items, placed, overflow);
};

/**
 * Packs the board into rows in exactly the order it is handed, so the caller
 * owns the ordering decision: `tidyBoard` keeps the order the pedals are already
 * read in, while "Wire It Up" hands over a chain-sorted list and gets the same
 * neat rows out. Pedals past the last row come back as `overflow`.
 */
export const packInOrder = (
  geo: BoardGeometry,
  ordered: PedalboardPlacement[],
  widthOf: WidthResolver,
  /** Pack with no breathing room between pedals. */
  { snug = false }: { snug?: boolean } = {},
): BoardLayout => {
  const gap = snug ? 0 : geo.gapPct;
  const edge = geo.edgePct;
  const placed: PedalboardPlacement[] = [];
  const overflow: PedalboardPlacement[] = [];
  const occupied: LayoutBox[] = [];
  let row = 0;
  // The cursor is the right-hand edge of the next pedal, because the chain
  // starts at the input jack in the top right and each pedal is laid down to
  // the left of the one before it.
  let cursor = 100 - edge;

  for (const item of ordered) {
    const wPct = widthOf(item.itemId);
    const hPct = heightPctFor(geo, widthOf, item.itemId);
    let spot: LayoutBox | null = null;
    if (hPct <= 100 && wPct <= 100 - 2 * edge) {
      while (row < geo.rowYPct.length) {
        if (cursor - wPct < edge - EPSILON) {
          row += 1;
          cursor = 100 - edge;
          continue;
        }
        const candidate = {
          xPct: Math.max(edge, cursor - wPct),
          yPct: Math.min(geo.rowYPct[row], 100 - hPct),
          wPct,
          hPct,
        };
        if (!collidesWithAny(geo, candidate, occupied, gap)) {
          spot = candidate;
          break;
        }
        // A tall enclosure in the preceding row may occupy this column too.
        cursor -= SCAN_STEP_PCT;
      }
    }
    if (!spot) {
      overflow.push(item);
      continue;
    }
    occupied.push(spot);
    placed.push({ ...item, xPct: spot.xPct, yPct: spot.yPct });
    cursor = spot.xPct - gap;
  }

  return buildLayout(ordered, placed, overflow);
};

/** Repacks the whole board into rows without changing the signal order. */
export const tidyBoard = (
  geo: BoardGeometry,
  items: PedalboardPlacement[],
  widthOf: WidthResolver,
): BoardLayout => packInOrder(geo, inChainOrder(geo, items), widthOf);

/**
 * Room for one more pedal made by pushing everything already on the board
 * together: the same signal order, the newcomer at the amp end, packed first
 * with the usual breathing room and then without any. What a player would do by
 * hand with a dozen drags, in one go.
 *
 * `null` when not even a snug board has room — that pedal needs something else
 * to make way for it, or a bigger case.
 */
export const squeezeIn = (
  geo: BoardGeometry,
  items: PedalboardPlacement[],
  incomingId: string,
  widthOf: WidthResolver,
): BoardLayout | null => {
  const ordered = [
    ...inChainOrder(
      geo,
      items.filter((item) => item.itemId !== incomingId),
    ),
    { itemId: incomingId, xPct: 0, yPct: 0 },
  ];
  for (const snug of [false, true]) {
    const layout = packInOrder(geo, ordered, widthOf, { snug });
    if (layout.overflow.length === 0) return layout;
  }
  return null;
};

/**
 * Every pedal on the board a `wPct`-wide newcomer could trade places with, and
 * where the newcomer would then stand.
 *
 * The departing pedal's own slot first — flush left, centred or flush right in
 * it — so the newcomer inherits its place in the signal chain as well as its
 * room; anywhere its departure frees up otherwise. A pedal missing from the map
 * is one whose leaving would not make enough room on its own.
 */
export const replacementSpots = (
  geo: BoardGeometry,
  board: BoardBox[],
  wPct: number,
  hPct = geo.pedalHPct,
): Map<string, { xPct: number; yPct: number }> => {
  const spots = new Map<string, { xPct: number; yPct: number }>();
  for (const box of board) {
    const others = board.filter((other) => other.itemId !== box.itemId);
    const spot =
      fitInSlot(geo, box, wPct, others, hPct) ??
      findFreeSpot(geo, others, wPct, hPct);
    if (spot) spots.set(box.itemId, spot);
  }
  return spots;
};

/**
 * Width lookup for a board, in the units `layoutBoard` and friends work in.
 * `measured` holds aspects read off images that have actually loaded; it wins
 * over the static table so a swapped-out image corrects itself.
 */
export const createWidthResolver = (
  geo: BoardGeometry,
  effectInventory: EffectInventoryItem[],
  measured: Record<number | string, number> = {},
): WidthResolver => {
  const cache = new Map<string, number>();
  const scaleOf = (itemId: string) => {
    const item = effectInventory.find((entry) => entry.id === itemId);
    return (item && EFFECTS_BY_ID.get(item.effectId)?.boardScale) || 1;
  };
  const resolve: WidthResolver = (itemId: string) => {
    const cached = cache.get(itemId);
    if (cached !== undefined) return cached;

    const invItem = effectInventory.find((e) => e.id === itemId);
    const effect = invItem ? EFFECTS_BY_ID.get(invItem.effectId) : null;
    const aspect = effect
      ? (measured[effect.imageId] ??
        EFFECT_IMAGE_ASPECT[effect.imageId] ??
        DEFAULT_ASPECT)
      : DEFAULT_ASPECT;

    const width = widthPctForAspect(geo, aspect) * scaleOf(itemId);
    cache.set(itemId, width);
    return width;
  };
  resolve.heightOf = (itemId) => geo.pedalHPct * scaleOf(itemId);
  return resolve;
};

/** Where a socket sits down an enclosure's side when nothing better is known. */
const DEFAULT_JACK_Y = 0.5;

/**
 * How far down each enclosure's sides its signal sockets are, as a fraction of
 * the pedal's height.
 *
 * Measured off the artwork rather than eyeballed: a quarter-inch socket is the
 * widest thing on nearly every one of these enclosures, so the rows where an
 * image's silhouette reaches furthest out are the rows its sockets are drawn
 * on — the same trick a trim tool uses, run one row at a time. Half way up,
 * which is what the board assumed before, is right for almost none of them: the
 * compact enclosures carry theirs around `0.43`, a good plug's width above
 * where a cable used to meet them.
 *
 * Only side-mounted pedals are listed. Top-mounted ones carry their own `jacks`
 * on the definition, and an image missing from here falls back to half way up.
 */
export const EFFECT_JACK_Y: Record<number | string, number> = {
  1: 0.532,
  2: 0.534,
  3: 0.506,
  4: 0.506,
  5: 0.495,
  6: 0.53,
  7: 0.474,
  8: 0.486,
  9: 0.475,
  16: 0.472,
  17: 0.472,
  18: 0.432,
  19: 0.443,
  20: 0.444,
  21: 0.442,
  22: 0.507,
  23: 0.507,
  24: 0.507,
  27: 0.486,
  28: 0.479,
  29: 0.516,
  30: 0.526,
  31: 0.517,
  32: 0.517,
  33: 0.522,
  34: 0.505,
};

/**
 * Where a pedal's DC inlet sits on its own box, as a fraction of it: the middle
 * of the top edge, which is where nearly every pedal ever built takes its power.
 */
export const DEFAULT_DC_JACK = { x: 0.5, y: 0 };

/**
 * Where each enclosure's `9V DC` inlet actually is, as a fraction of the pedal's
 * box — for the side-mounted pedals whose artwork does not put it where
 * `DEFAULT_DC_JACK` assumes.
 *
 * Measured off the artwork the same way `EFFECT_JACK_Y` is. Two kinds of
 * enclosure need it:
 *
 * - **A nut on the edge, off centre.** The Forge-style boxes and the compact
 *   `AT-10`/`GE-10`/`Aethernaut` family print the inlet last in their top strip,
 *   after the stereo and expression sockets, labelled `9V DC IN` — around
 *   `0.80` and `0.76` of the width respectively. `y` is `0`: the nut reaches the
 *   top of the image, and the plug stands on it.
 * - **A socket set into the top face.** The EchoPath, the Moss Drive, the Stellar OD
 *   and the Amber Forge Wood draw a square barrel jack flush on the enclosure,
 *   a unit or so in from the edge; the Forest Drive and Nova Drive a raised one
 *   between their two brass nuts. `y` is where the plug's tip has to go to sit
 *   in that hole — the far lip of it, so the body covers the whole hole rather
 *   than leaving its bottom half showing under the tip. The plug is drawn on
 *   the pedal, over the artwork, for exactly this case — see `PedalDcPlug`.
 *
 * A cable dropped onto the middle of the edge instead lands on bare enclosure,
 * a good plug's width from the hole — which is what the board did before this
 * table existed. An image missing from here takes `DEFAULT_DC_JACK`; the
 * top-mounted pedals carry their own `dc` on the definition, beside the signal
 * pair it has to stay clear of.
 *
 * - **No inlet drawn, and the case well short of the box.** The Blender Fuzz's
 *   artwork leaves a margin above its enclosure; `edge` puts the plug on the
 *   case's top edge rather than hanging in that margin.
 */
export const EFFECT_DC_JACK: Record<
  number | string,
  NonNullable<EffectJackLayout["dc"]>
> = {
  1: { x: 0.49, y: 0.055 },
  2: { x: 0.5, y: 0.055 },
  3: { x: 0.797, y: 0 },
  4: { x: 0.81, y: 0 },
  5: { x: 0.5, y: 0.05 },
  6: { x: 0.5, y: 0.047 },
  8: { x: 0.5, y: 0.055 },
  19: { x: 0.752, y: 0 },
  20: { x: 0.759, y: 0 },
  21: { x: 0.773, y: 0 },
  22: { x: 0.806, y: 0 },
  23: { x: 0.802, y: 0 },
  24: { x: 0.803, y: 0 },
  27: { x: 0.5, y: 0.055 },
  34: { x: 0.5, y: 0.15, edge: true },
};

/**
 * The ordinary enclosure: in on the right face, out on the left, half way up.
 *
 * That is the way the sockets are printed on the artwork — the enclosures that
 * label theirs at all say `OUTPUT` down the left side — and the way a real
 * pedal is built, which is why a board is wired right to left rather than the
 * way it is read.
 */
export const SIDE_JACKS: EffectJackLayout = {
  edge: "side",
  in: { x: 1, y: DEFAULT_JACK_Y },
  out: { x: 0, y: DEFAULT_JACK_Y },
};

/**
 * The side-mounted pair at the height this particular enclosure wears them —
 * and its power inlet, when the artwork puts that anywhere but on the middle of
 * the top edge.
 */
const sideJacksFor = (imageId?: number | string): EffectJackLayout => {
  const y = (imageId !== undefined && EFFECT_JACK_Y[imageId]) || DEFAULT_JACK_Y;
  const dc = imageId !== undefined ? EFFECT_DC_JACK[imageId] : undefined;
  if (y === DEFAULT_JACK_Y && dc === undefined) return SIDE_JACKS;

  return {
    edge: "side",
    in: { x: 1, y },
    out: { x: 0, y },
    ...(dc ? { dc } : {}),
  };
};

/** Resolves a pedalboard placement to where its pedal's sockets are. */
export type JackResolver = (itemId: string) => EffectJackLayout;

/** …and to where its power goes in. */
export type DcResolver = (
  itemId: string,
) => NonNullable<EffectJackLayout["dc"]>;

/**
 * DC inlet lookup for a board. The middle of the top edge unless the pedal's own
 * jack layout says otherwise — a top-mounted definition's `dc`, or the socket
 * `EFFECT_DC_JACK` measured off a side-mounted enclosure's artwork — because
 * that is where a pedal takes its power. See `utils/powerLayout` for what the
 * cable does with it, and `PedalDcPlug` for the plug that sits in it.
 */
export const createDcResolver = (jacksOf: JackResolver): DcResolver => {
  const cache = new Map<string, NonNullable<EffectJackLayout["dc"]>>();
  return (itemId: string) => {
    const cached = cache.get(itemId);
    if (cached !== undefined) return cached;

    const dc = jacksOf(itemId).dc ?? DEFAULT_DC_JACK;
    cache.set(itemId, dc);
    return dc;
  };
};

/**
 * Socket lookup for a board, the companion to `createWidthResolver`. A pedal
 * whose definition says nothing about its jacks gets the side-mounted pair,
 * which is what all but a handful of the enclosures actually have — at the
 * height `EFFECT_JACK_Y` measured off its own artwork.
 */
export const createJackResolver = (
  effectInventory: EffectInventoryItem[],
): JackResolver => {
  const cache = new Map<string, EffectJackLayout>();
  return (itemId: string) => {
    const cached = cache.get(itemId);
    if (cached !== undefined) return cached;

    const invItem = effectInventory.find((e) => e.id === itemId);
    const effect = invItem ? EFFECTS_BY_ID.get(invItem.effectId) : null;
    const jacks = effect?.jacks ?? sideJacksFor(effect?.imageId);
    cache.set(itemId, jacks);
    return jacks;
  };
};
