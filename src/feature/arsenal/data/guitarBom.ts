import type { ScrapBom } from "../types/arsenal.types";

/**
 * What each guitar physically holds, in salvage order.
 *
 * The list is a priority, not an inventory: rarity decides how far down it a
 * teardown reaches (1 slot from a Common, 4 from a Mythic) and how high each slot
 * lands on the tier ladder. Nothing is locked by rarity — a Common still gives up
 * its headline part, just at Standard.
 *
 * Construction is expressed by *omission*: a part a guitar cannot physically give
 * up simply has no slot. That, plus the differing slot order between archetypes,
 * is what keeps every model from yielding the same rows.
 *
 * Screws never take a slot here. `getScrewYield` hands them out on top of whatever
 * the BOM pays, so a screws entry only ever cost the archetype a real part.
 *
 * The order also drives tier coverage: a part only ever reaches Legendary if it
 * sits in the first two slots of an archetype that exists at Legendary or Mythic.
 * `scrapYield.test.ts` asserts every part/tier pair stays reachable — reorder these
 * lists and that test will tell you what you broke.
 */

/** Three pickups on a full harness — S-Contour layout, bolt-on neck. */
const STRAT: ScrapBom = [
  { partId: "pickup", qty: 3 },
  { partId: "neck", qty: 1 },
  { partId: "body", qty: 1 },
  { partId: "tuners", qty: 1 },
];

/**
 * Single-cut layout. No `neck` slot: these are set-neck builds, the neck is glued
 * into the body and cannot be salvaged.
 *
 * The pickups sit in top-routed cavities and lift straight out from under their
 * rings; the pot harness has to be fished out through the control cavity with the
 * soldered leads still on it. So the pickups outrank the pots here — which they
 * did not until it turned out that put them last, a slot past anything but a
 * Mythic. This is the single biggest archetype in the game (29 models) and it was
 * paying out pickups on four of them.
 *
 * `bridge` keeps slot one whatever else moves: it is the game's only source of
 * Legendary bridges, because a part reaches Legendary from the first two slots of
 * a Legendary donor and no other archetype lists one that high.
 *
 * One pot, not the four the harness holds: a teardown recovers the one that comes
 * off the board clean. Paying the full count made pots three times more abundant
 * than the best-supplied structural part, which is screw territory, not filler.
 */
const SINGLECUT: ScrapBom = [
  { partId: "body", qty: 1 },
  { partId: "bridge", qty: 1 },
  { partId: "pickup", qty: 2 },
  { partId: "pot", qty: 1 },
];

/**
 * Two pickups, bolt-on neck — covers Telecaster, superstrat and seven-string.
 *
 * The slot the pots took used to be a screws slot, which paid out nothing a
 * teardown was not already handed on top of the BOM by `getScrewYield`. The bridge
 * keeps the last slot it always had: it is this archetype's Unique part and the
 * only thing a Mythic teardown of one is really after.
 */
const TWIN: ScrapBom = [
  { partId: "tuners", qty: 1 },
  { partId: "neck", qty: 1 },
  { partId: "pot", qty: 1 },
  { partId: "bridge", qty: 1 },
];

/**
 * Three pickups but a stripped-down harness — modern superstrat. One volume knob
 * is the whole point of the control layout, so the pickups come off well before
 * it does.
 *
 * Slot one is doing real work here: it is the only place outside the four
 * Legendary S-Contours that a Legendary pickup exists at all, since the tier
 * is reachable only from the first two slots of a Legendary donor. Move the
 * pickups back down and the entire Legendary supply is one guitar model again.
 */
const SUPER_HSS: ScrapBom = [
  { partId: "neck", qty: 1 },
  { partId: "pickup", qty: 3 },
  { partId: "pot", qty: 1 },
  { partId: "tuners", qty: 1 },
];

/** Headless build — no headstock, so no tuner set to recover. */
const HEADLESS: ScrapBom = [
  { partId: "body", qty: 1 },
  { partId: "pickup", qty: 2 },
  { partId: "pot", qty: 1 },
];

export const GUITAR_BOMS: Record<number, ScrapBom> = {
  // Skalberg — headless
  1: HEADLESS,
  2: HEADLESS,
  // Velmora Aurelis — set-neck single-cut family
  3: SINGLECUT,
  4: SINGLECUT,
  5: SINGLECUT,
  // Driftwood / Fairmont
  6: TWIN,
  7: STRAT,
  8: STRAT,
  9: STRAT,
  // Grayson Monarch V — set-neck
  10: SINGLECUT,
  11: SINGLECUT,
  12: SINGLECUT,
  13: SINGLECUT,
  // Lewis Palmer — set-neck
  14: SINGLECUT,
  15: SINGLECUT,
  // Izanor Omega / JSC — bolt-on superstrat family
  16: TWIN,
  17: TWIN,
  18: TWIN,
  19: SINGLECUT,
  20: TWIN,
  // (21 intentionally absent — no such guitar definition)
  22: TWIN,
  23: TWIN,
  24: STRAT,
  25: TWIN,
  26: SINGLECUT,
  27: STRAT,
  28: TWIN,
  29: TWIN,
  30: TWIN,
  31: TWIN,
  32: SINGLECUT,
  33: TWIN,
  34: TWIN,
  35: SINGLECUT,
  36: STRAT,
  37: SUPER_HSS,
  38: SUPER_HSS,
  39: SUPER_HSS,
  40: TWIN,
  41: SINGLECUT,
  42: SINGLECUT,
  43: STRAT,
  44: STRAT,
  45: SINGLECUT,
  // Jazzcaster — offset, set-neck
  46: SINGLECUT,
  47: STRAT,
  48: STRAT,
  49: STRAT,
  50: STRAT,
  // Izanor VII — seven-string, bolt-on
  51: TWIN,
  52: TWIN,
  53: TWIN,
  54: SINGLECUT,
  55: SINGLECUT,
  56: STRAT,
  57: SINGLECUT,
  58: TWIN,
  59: STRAT,
  // Private Stock batch — set-neck double-cuts, one bolt-on offset, two Explorers
  60: SINGLECUT,
  61: SINGLECUT,
  62: SUPER_HSS,
  63: SINGLECUT,
  64: SINGLECUT,
  65: SINGLECUT,
  66: SINGLECUT,
  // Roadmap trophies — two Strats, a set-neck single-cut and two superstrats.
  67: STRAT,
  68: STRAT,
  69: SINGLECUT,
  70: SUPER_HSS,
  71: SUPER_HSS,
  // Grayson double-cuts — both set-neck, so neither gives up a neck.
  72: SINGLECUT,
  73: SINGLECUT,
  // Jaguar — bolt-on offset. Two pickups on a switch-plate harness, so it pays
  // the pot rather than a third pickup.
  74: TWIN,
  75: TWIN,
  76: [
    { partId: "body", qty: 1 },
    { partId: "bridge", qty: 1 },
    { partId: "tuners", qty: 1 },
  ],
  77: SINGLECUT,
  78: HEADLESS,
  79: TWIN,
  // Expansion: explicit salvage layouts for the new hardware families.
  80: [
    { partId: "pickup", qty: 1 },
    { partId: "bridge", qty: 1 },
    { partId: "body", qty: 1 },
    { partId: "pot", qty: 1 },
  ],
  81: [
    { partId: "pickup", qty: 2 },
    { partId: "neck", qty: 1 },
    { partId: "pot", qty: 1 },
    { partId: "bridge", qty: 1 },
  ],
  82: SINGLECUT,
  83: SINGLECUT,
  84: HEADLESS,
  85: HEADLESS,
  86: TWIN,
  87: TWIN,
  88: [
    { partId: "body", qty: 1 },
    { partId: "bridge", qty: 1 },
    { partId: "tuners", qty: 1 },
  ],
  89: [
    { partId: "pickup", qty: 2 },
    { partId: "neck", qty: 1 },
    { partId: "pot", qty: 1 },
    { partId: "bridge", qty: 1 },
  ],
  // Vintage Classics.
  90: TWIN,
  91: TWIN,
  92: TWIN,
  93: SINGLECUT,
  94: SINGLECUT,
  95: SINGLECUT,
  // Lap steel — one pickup on a cast body, nothing else worth pulling.
  96: [
    { partId: "pickup", qty: 1 },
    { partId: "body", qty: 1 },
    { partId: "tuners", qty: 1 },
  ],
  97: SINGLECUT,
  98: SINGLECUT,
  // Ambient & Space
  99: TWIN,
  100: TWIN,
  101: SINGLECUT,
  102: SINGLECUT,
  103: SINGLECUT,
  104: TWIN,
  105: SINGLECUT,
  106: SINGLECUT,
  107: SUPER_HSS,
};

/** Fallback for any guitar id added before its BOM is authored. */
export const DEFAULT_GUITAR_BOM: ScrapBom = TWIN;

export const getGuitarBom = (id: number | string): ScrapBom =>
  GUITAR_BOMS[Number(id)] ?? DEFAULT_GUITAR_BOM;
