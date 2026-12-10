import type { BoardSkinState } from "feature/arsenal/data/boardSkins";
import type {
  ComponentDef,
  CustomGuitarRecord,
  OwnedComponent,
} from "feature/guitarBuilder/types/guitarBuilder.types";

import type { TraderState } from "./trader.types";

export type EffectType =
  | "Overdrive"
  | "Distortion"
  | "Delay"
  | "Reverb"
  | "Chorus"
  | "Wah"
  | "Compressor"
  | "EQ"
  | "Fuzz"
  | "Phaser"
  | "Flanger"
  | "Boost"
  | "Vibrato"
  | "Tremolo"
  | "Tuner";

/**
 * Where a pedal's signal sockets are, so the pedalboard's cable can be drawn
 * plugging into the artwork rather than through it.
 *
 * Positions are fractions of the pedal's own box, `0,0` being its top-left
 * corner, which keeps them true at any board size. `side` is the ordinary
 * enclosure — in on the right face, out on the left, the way the sockets are
 * silkscreened on a real one — and needs no coordinates.
 * `top` covers the pedals whose sockets are silkscreened along the top edge,
 * where the cable has to come up and over instead of straight across.
 */
export interface EffectJackLayout {
  edge: "side" | "top";
  in: { x: number; y: number };
  out: { x: number; y: number };
  /**
   * Where the `9V DC` inlet is, when it is not where it is on everything else.
   *
   * The default is the middle of the top edge, which is where a pedal takes its
   * power. The enclosures carrying their whole socket strip up there put it at
   * the end of that strip instead, so their DC cable has to be told.
   */
  dc?: {
    x: number;
    y: number;
    /**
     * `y` is where a stepped enclosure's top edge is rather than a socket set
     * into its face: the plug stands on that edge at its ordinary length.
     */
    edge?: boolean;
  };
  /**
   * How far the signal sockets' nuts stand proud of the case, as a fraction of
   * the pedal's width, when the artwork draws them long enough to matter.
   *
   * `in` and `out` stay on the tip of the nut, which is what the cable is routed
   * to; the plug is pushed on past it to the case wall and drawn over the
   * artwork, covering the nut the way a seated plug does. Drawn under it, as
   * every other plug is, the nut would be painted over the plug's tip.
   */
  nut?: number;
}

export interface EffectDefinition {
  id: number | string;
  name: string;
  brand: string;
  type: EffectType;
  /** Short player-facing description shown on the effect card. */
  description?: string;
  imageId: number | string;
  rarity: GuitarRarity;
  /** Where its sockets sit. Absent means the ordinary side-mounted pair. */
  jacks?: EffectJackLayout;
  /**
   * What it pulls off the power brick, in mA. Absent falls back to what its type
   * is worth — see `data/powerSupply`.
   */
  draw?: number;
  /** Optional production-era range for the vintage roll; falls back to global defaults. */
  yearFrom?: number;
  yearTo?: number;
  countries?: string[];
  /** Flat Item Level bonus for outsized units (e.g. wide multi-effect enclosures). */
  levelBonus?: number;
  /** Physical size relative to a standard pedal on the board. */
  boardScale?: number;
}

/**
 * One line of an item's bench chronicle: what was done, and when.
 *
 * Kept short (see `BUILD_LOG_LIMIT`) because the whole array travels with the
 * user document on every read of the Arsenal.
 */
export interface BuildLogEntry {
  label: string;
  /** Epoch ms. Absent on entries written before the log carried dates. */
  at?: number;
}

/** Legacy items stored the log as bare labels — `readBuildLog` normalises both. */
export type BuildLogLine = string | BuildLogEntry;

/** Per-category stat sums for an effect (Tone / Headroom / Versatility). */
export interface EffectStats {
  tone: number;
  headroom: number;
  versatility: number;
}

export interface EffectInventoryItem {
  id: string;
  effectId: number | string;
  acquiredAt: number;
  isNew: boolean;
  /** Rolled production year (vintage). Optional for legacy items. */
  year?: number;
  /** Country of manufacture. Optional for legacy items. */
  country?: string;
  /** Rolled cosmetic quality float 0–1. Optional for legacy items. */
  condition?: number;
  /** Global mint number for this effectId. Optional for legacy items. */
  serial?: number;
  /** Cached per-category stat sums; their total feeds the level. Optional for legacy/plain items. */
  stats?: EffectStats;
  /** Rolled named features that produced the stats. Optional for legacy/plain items. */
  features?: ItemFeature[];
  /** Rolled traits paying Fame/h while in service. Optional for legacy/plain items. */
  traits?: ItemTrait[];
  /** Workshop build level — uncapped, each point adds to the level. Absent = 0. */
  buildLevel?: number;
  /** Item Level points earned by merging duplicates into this pedal. Uncapped. Absent = 0. */
  mergeBonus?: number;
  /** How many duplicates have been merged in. Display only — the points are `mergeBonus`. */
  mergeCount?: number;
  /** Condition at mint. Pins the sell value so restoring cannot be flipped for profit. */
  mintCondition?: number;
  /** Set once the pedal has been through a workshop repair. */
  restored?: boolean;
  /** Bench work done in the workshop, newest last. Trimmed to the last 10. */
  buildLog?: BuildLogLine[];
}

/**
 * `Custom Shop` is the one tier no case can drop — it exists only at the top of the
 * workshop's promotion ladder, so a player who owns one built it themselves.
 */
export type GuitarRarity =
  | "Common"
  | "Uncommon"
  | "Rare"
  | "Epic"
  | "Legendary"
  | "Mythic"
  | "Custom Shop";

/** Scrap parts run on their own 3-step scale — item rarity decides which tiers roll. */
export type PartTier = "Standard" | "Epic" | "Legendary" | "Unique";

export type PartId =
  // Guitar teardown
  | "body"
  | "neck"
  | "bridge"
  | "pickup"
  | "tuners"
  // Pedal teardown
  | "enclosure"
  | "opamp"
  | "diode"
  // Dropped by both
  | "pot"
  | "screws";

export interface ScrapSlot {
  partId: PartId;
  qty: number;
}

/**
 * What an item physically holds — the hand-authored half of the scrap system.
 * The order is the salvage priority: earlier slots come off first and at a higher
 * tier, and low-rarity gear only ever reaches the first slot or two.
 */
export type ScrapBom = ScrapSlot[];

/** One stack of recovered parts. Parts are a currency: they stack by (partId, tier). */
export interface ScrapPart {
  partId: PartId;
  tier: PartTier;
  qty: number;
}

export type CaseType =
  | "standard"
  | "premium-guitar"
  | "premium-effect"
  | "elite-guitar"
  | "elite-effect"
  | "vault-guitar"
  | "vault-effect"
  | "parts"
  | "daily";

type ProductionCountry =
  | "USA"
  | "Japan"
  | "Korea"
  | "China"
  | "Mexico"
  | "Indonesia"
  | "Czech Republic"
  | "Germany"
  | "UK"
  | "Canada"
  | "Sweden";

const PRODUCTION_COUNTRIES: ProductionCountry[] = [
  "USA",
  "Japan",
  "Korea",
  "China",
  "Mexico",
  "Indonesia",
  "Czech Republic",
  "Germany",
  "UK",
  "Canada",
  "Sweden",
];

/**
 * The bridge the model was built with — the most restrictive fact about a guitar.
 *
 * It decides whether there is a tremolo block to swap out, saddles that come off
 * on their own, and whether the instrument has a whammy bar at all. `biscuit` is
 * the resonator's, and behaves like nothing else on the list.
 */
export type BridgeType =
  | "hardtail"
  | "vintage-trem"
  | "modern-trem"
  | "floyd"
  | "tom-stopbar"
  | "wraparound"
  | "floating-offset"
  | "biscuit";

/** Pickup layout, in the usual shorthand. `P90` is a pair of soapbars. */
export type PickupConfig = "SSS" | "SS" | "HSS" | "HSH" | "HH" | "P90" | "none";

export type BodyConstruction =
  | "solid"
  | "chambered"
  | "semi-hollow"
  | "hollow"
  | "resonator";

export type Electronics = "passive" | "active" | "none";

export type NeckJoint = "bolt-on" | "set-neck" | "neck-thru";

/**
 * What a guitar physically *is* — the hand-authored half of mod compatibility.
 *
 * Deliberately separate from `ScrapBom`, which says what comes *off* an instrument
 * on a teardown. The two answer different questions and gating mods on the BOM got
 * them backwards: a set-neck never gives up its neck, so every single-cut in the
 * game was treated as having no neck to do fret work on, while a Telecaster — whose
 * BOM lists a bridge — could be fitted with a tremolo block it has no tremolo for.
 *
 * Authored per model in `data/guitarSpecs.ts`. Required, so a guitar cannot ship
 * unclassified: there is no default, and TypeScript is the thing that enforces it.
 */
export interface GuitarSpec {
  bridge: BridgeType;
  pickups: PickupConfig;
  construction: BodyConstruction;
  electronics: Electronics;
  neckJoint: NeckJoint;
  /** False only on headless builds, where the tuners sit at the bridge. */
  headstock: boolean;
}

export interface GuitarDefinition {
  id: number | string;
  brand: string;
  imageId: number | string;
  name: string;
  rarity: GuitarRarity;
  yearFrom: number;
  yearTo: number;
  countries: ProductionCountry[];
  /** Gates which mods can roll on it and which the bench will fit. */
  spec: GuitarSpec;
}

interface ProbabilityTable {
  Common: number;
  Uncommon: number;
  Rare: number;
  Epic: number;
  Legendary: number;
  Mythic: number;
}

export interface CaseDefinition {
  id: CaseType;
  name: string;
  description: string;
  fameCost: number;
  probabilities: ProbabilityTable;
  yearFrom: number;
  yearTo: number;
  country: ProductionCountry;
  /**
   * Locks the drop to one pool. Undefined (standard/daily) rolls from both.
   * `component` is the Parts Crate: Guitar Builder parts and nothing else.
   */
  dropKind?: "guitar" | "effect" | "component";
  /** Guarantees that kick in after a run of unlucky opens. See `utils/pity`. */
  pity?: CasePityRules;
  /** A free case (reward token) cannot open this one — it is priced past what a token is worth. */
  noFreeCase?: boolean;
}

/**
 * What a case promises after a run of bad luck.
 *
 * Both numbers read "guaranteed within N opens" from the player's side of the
 * counter, which is why `within` and not "after N misses" — the card prints the
 * same number the rule is written in.
 */
export interface CasePityRules {
  /** A model the player has never held is guaranteed within this many opens. */
  newWithin?: number;
  /** This rarity or better is guaranteed within this many opens. */
  top?: { rarity: GuitarRarity; within: number };
}

/** One case's running counters. Opens since the last hit of each kind. */
export interface CasePityCounters {
  sinceNew: number;
  sinceTop: number;
}

/** Stored at `casePity` on the user document — top level, because the client must not write it. */
export type CasePityState = Partial<Record<CaseType, CasePityCounters>>;

/** Per-category stat sums (each a "+N" that adds into the item level). */
export interface ItemStats {
  pickups: number;
  sustain: number;
  playFeeling: number;
}

/** A single rolled named feature on an item (references a GuitarFeatureDef by id). */
export interface ItemFeature {
  id: string;
  points: number;
}

/**
 * A rolled trait (references a TraitDef by id) — see `data/traits.ts`.
 *
 * Deliberately not part of `stats`/`features`: features raise the item's *level*
 * and through it the whole rig's base rate, while a trait pays its own Fame/h on
 * top and usually only while something outside the item is true. Keeping them
 * apart is what stops a trait from silently inflating the gear leaderboard.
 */
export interface ItemTrait {
  id: string;
  /** Rolled Fame/h. Per counted unit when the trait has a counter. */
  value: number;
  /** Rolled parameters, e.g. `{ brand: "Fairmont" }` for `{brand} Endorsement`. */
  params?: Record<string, string>;
}

export interface InventoryItem {
  id: string;
  guitarId: number | string;
  acquiredAt: number;
  isNew: boolean;
  year: number;
  country: ProductionCountry;
  /** Rolled quality float 0–1 → condition grade (Relic…Museum). Optional for legacy items. */
  condition?: number;
  /** Global mint number for this guitarId (e.g. 42 → "#0042"). Optional for legacy items. */
  serial?: number;
  /** Cached per-category stat sums; their total is the item level. Optional for legacy/plain items. */
  stats?: ItemStats;
  /** Rolled named features that produced the stats. Optional for legacy/plain items. */
  features?: ItemFeature[];
  /** Rolled traits paying Fame/h while in service. Optional for legacy/plain items. */
  traits?: ItemTrait[];
  /** Workshop build level — uncapped, each point adds to the level. Absent = 0. */
  buildLevel?: number;
  /** Item Level points earned by merging duplicates into this guitar. Uncapped. Absent = 0. */
  mergeBonus?: number;
  /** How many duplicates have been merged in. Display only — the points are `mergeBonus`. */
  mergeCount?: number;
  /** Condition at mint. Pins the sell value so restoring cannot be flipped for profit. */
  mintCondition?: number;
  /** Set once the guitar has been through a workshop repair. */
  restored?: boolean;
  /** Bench work done in the workshop, newest last. Trimmed to the last 10. */
  buildLog?: BuildLogLine[];
  /** Set on a guitar built in the Guitar Builder — see `customGuitar.ts`. */
  custom?: CustomGuitarRecord;
}

export interface PedalboardPlacement {
  itemId: string; // EffectInventoryItem.id
  xPct: number; // 0–100 from left edge of board
  yPct: number; // 0–100 from top edge of board
}

/** One DC cable: the pedal it feeds, and the brick output it is plugged into. */
export interface PowerLink {
  itemId: string; // EffectInventoryItem.id
  /** Index of the brick output, `0` to `POWER_OUTPUTS - 1`. */
  out: number;
}

export interface RigSetup {
  guitarSlots: [string | null, string | null, string | null];
  pedalboardItems: PedalboardPlacement[];
  ampHeadId: string | null;
  ampId: string | null;
  /**
   * What is plugged into the power brick. A pedal with no link here has no
   * power, and a pedal with no power is not in the signal chain at all.
   *
   * Absent — as opposed to empty — means a board saved before the brick existed.
   * Those are read as fully powered until the Rig is next opened and the board
   * patches itself for real, so nobody loses a wiring bonus to a migration.
   */
  power?: PowerLink[];
  /**
   * Which case the board stands in and which brick feeds it — indices into the
   * ladders in `data/rigHardware`, bought with Fame.
   *
   * Absent means the bottom rung, which is what a rig saved before the ladders
   * existed gets. Both are written only by `/api/arsenal/upgrade-rig`, because
   * both are things a player pays for.
   */
  boardTier?: number;
  supplyTier?: number;
}

export const DEFAULT_RIG: RigSetup = {
  guitarSlots: [null, null, null],
  pedalboardItems: [],
  ampHeadId: null,
  ampId: null,
  power: [],
  boardTier: 0,
  supplyTier: 0,
};

/**
 * A mod pulled off an instrument during a teardown and kept.
 *
 * It is a thing, not a currency: one entry per rescued mod, hanging in the stash
 * until it is fitted onto something else. The value it carries is the value it
 * had on the old instrument, minus the teardown's toll — see `data/salvage.ts`.
 */
export interface SalvagedMod {
  /** Stash id. Derived from the item it came off, so it cannot collide. */
  id: string;
  featureId: string;
  /** Which pool the feature belongs to — a pedal mod never fits a guitar. */
  kind: WorkshopKind;
  points: number;
  /** The instrument it was pulled out of. Flavour on the tile. */
  sourceName: string;
  salvagedAt: number;
}

/** A one-use tool that lifts one trait off an instrument. */
export interface TraitExtractor {
  id: string;
  acquiredAt: number;
}

/** A trait lifted off an instrument, waiting to be put into another. */
export interface TraitImprint {
  /** Stash id. Random — an imprint keeps no trace of where it came from. */
  id: string;
  traitId: string;
  /** Guitar or pedal — a guitar trait never goes into a pedal. */
  kind: WorkshopKind;
  /** The rolled Fame/h it had on the old instrument, unchanged. */
  value: number;
  params?: Record<string, string>;
  extractedAt: number;
}

export interface ArsenalUserData {
  inventory: InventoryItem[];
  equippedGuitarId: number | string | null;
  /** Unique inventory item id of the equipped guitar — distinguishes duplicates of the same guitarId */
  equippedItemId: string | null;
  rig: RigSetup;
  effectInventory: EffectInventoryItem[];
  /** Parts recovered from teardowns. A currency: stacked by (partId, tier). */
  parts: ScrapPart[];
  /** What the player has already taken from the trader in the current window. */
  trader?: TraderState;
  /**
   * Where each item hangs on the stash board — item id → cell index. Purely
   * cosmetic, and always re-resolved on load, so a stale or broken entry costs
   * nothing but the position it asked for. See `utils/stashLayout`.
   */
  stashLayout?: Record<string, number>;
  /** Mods rescued from teardowns, waiting to be fitted onto something else. */
  salvagedMods?: SalvagedMod[];
  /**
   * Every guitarId the account has ever held, whether or not a copy is still in
   * the stash. The Dex reads this — selling, scrapping or listing a model does
   * not un-discover it. Absent until the account's first read after the feature
   * shipped; the inventory route backfills it from what is currently owned.
   */
  dexGuitars?: (number | string)[];
  /** Same, for pedals. See `dexGuitars`. */
  dexEffects?: (number | string)[];
  /** Guitar Builder parts: bodies, necks, pickups, finishes… from cases. */
  components?: OwnedComponent[];
  /** One-use tools that lift a trait off an instrument. See `data/traitCraft.ts`. */
  traitExtractors?: TraitExtractor[];
  /** Traits lifted off instruments, waiting to go into another one. */
  traitImprints?: TraitImprint[];
  /**
   * Pedalboard skins bought in the supporter panel, and which the board wears.
   * Written only by `/api/supporter/skins`; read through `readBoardSkins`,
   * which is what makes a stale or hand-edited record harmless.
   */
  boardSkins?: BoardSkinState;
}

export interface ScrapResult {
  /** What this teardown paid out. */
  parts: ScrapPart[];
  /** The full wallet after the teardown. */
  newParts: ScrapPart[];
  /** The one mod that survived the teardown, if the item carried any. */
  salvaged?: SalvagedMod | null;
}

/** What a rework at the bench consumed and produced. See `data/fusion.ts`. */
export interface FusePartsResult {
  /** Fame charged — mirrored into the client's counter, which lives outside the query. */
  fameSpent: number;
  /** The pieces that came out, one tier up. */
  produced: ScrapPart;
  /** The pieces that went in. */
  spent: ScrapPart;
  /** The full wallet afterwards. */
  newParts: ScrapPart[];
  newFame: number;
}

/** What a whole batch teardown paid out — the duplicate sweep's receipt. */
export interface BulkScrapResult {
  /** The merged yield of the whole batch. */
  parts: ScrapPart[];
  /** The full wallet after the teardown. */
  newParts: ScrapPart[];
  /** How many items actually came apart — protected copies are skipped. */
  scrappedCount: number;
  /** How many mods were pulled out whole into the stash. */
  salvagedCount: number;
}

export interface OpenCaseResult {
  type: "guitar" | "effect" | "component";
  /** A Guitar Builder part, when the case dropped one instead of gear. */
  component?: ComponentDef;
  componentItem?: OwnedComponent;
  guitar?: GuitarDefinition;
  newItem?: InventoryItem;
  effect?: EffectDefinition;
  effectItem?: EffectInventoryItem;
  newFame: number;
  /** True if this is the first copy of this guitarId/effectId the user has ever pulled (dex-new), as opposed to a duplicate. */
  isNewToDex: boolean;
  /** Free cases left after this pull. */
  caseTokens: number;
  /** True when a free case paid for this pull instead of Fame. */
  usedToken: boolean;
  /**
   * What merging this pull into the copy the player already owns would do.
   * Present only on a duplicate that has a copy to merge into.
   */
  merge?: MergeOffer;
  /** Which guarantee decided this pull, when one did — the reveal says so out loud. */
  pityHit?: "new" | "top";
  /** The case's counters after this pull, so the shelf updates without a refetch. */
  pity?: CasePityCounters;
  /** A Trait Extractor that dropped alongside a Parts Crate pull. */
  extractor?: TraitExtractor;
}

/** A duplicate that can be folded into the best copy of the same model. */
export interface MergeOffer {
  /** The item the duplicate would raise. */
  targetId: string;
  /** Item Level points the merge adds. */
  gain: number;
  levelBefore: number;
  levelAfter: number;
  /** Set when traits would be lost: the player picks which stay before merging. */
  traitChoice?: MergeTraitChoice;
}

/** One trait on either copy of a merge. */
export interface MergeTraitOption {
  /** The copy it sits on now: the target or the one being folded away. */
  itemId: string;
  trait: ItemTrait;
}

/** The traits of both copies, and how many of them the merged copy carries. */
export interface MergeTraitChoice {
  slots: number;
  options: MergeTraitOption[];
}

/** A picked trait, as the client names it to the merge route. */
export interface MergeTraitRef {
  itemId: string;
  traitId: string;
}

/** Several opens of one case, paid one by one. */
export interface OpenCasePackResult {
  results: OpenCaseResult[];
  newFame: number;
  caseTokens: number;
  /** How many were asked for. Fewer `results` than this means Fame ran out part-way. */
  requested: number;
}

export interface MergeDuplicatesResult {
  kind: WorkshopKind;
  /** How many duplicates were folded in. */
  merged: number;
  /** Item Level points added across the whole job. */
  gain: number;
  rigLevel: number;
  /** The raised items, as stored now. */
  items: (InventoryItem | EffectInventoryItem)[];
  /** Copies asked for but left in the stash. */
  skipped: string[];
}

/** What the inventory route returns: the stash plus the wallet the shelf spends. */
export type ArsenalInventoryResponse = ArsenalUserData & {
  fame: number;
  caseTokens: number;
  casePity?: CasePityState;
};

/** Which half of the wallet a workshop job draws on. */
export type WorkshopKind = "guitar" | "effect";

export interface WorkshopBuildResult {
  buildLevel: number;
  /** Item Level this level was worth. */
  levelGain: number;
  /** Fame the build actually cost — the client mirrors it into the header counter. */
  fameSpent: number;
  spent: ScrapPart[];
  /** The finished item, so the result card renders without waiting for a refetch. */
  item: InventoryItem | EffectInventoryItem;
  newParts: ScrapPart[];
  newFame: number;
  rigLevel: number;
}

/**
 * Bolting on a mod the player owns, re-rolling one already on the item, or
 * stripping one back off.
 *
 * There is no "buy a mod at the bench" action: a mod is a component, and fitting
 * one means owning one first. `fit-salvaged` therefore names every fit there is —
 * the stash entry it consumes came off a teardown or over the trader's counter,
 * and it keeps the value it arrived with rather than rolling a new one. A removal
 * destroys the mod outright.
 */
export type WorkshopModAction = "reroll" | "remove" | "fit-salvaged";

export interface WorkshopModResult {
  action: WorkshopModAction;
  /** The feature that was fitted, re-rolled or removed. */
  featureId: string;
  label: string;
  /** Zero on a removal — the mod is off the item and worth nothing to it. */
  points: number;
  /** The value before a re-roll or a removal — absent on a fit from the stash. */
  pointsBefore?: number;
  /** Item Level the job was worth. Negative on a removal, or a re-roll gone bad. */
  levelGain: number;
  spent: ScrapPart[];
  /** Fame the job cost. Only a removal charges any — the rest run on parts. */
  fameSpent?: number;
  /** The finished item, so the result card renders without waiting for a refetch. */
  item: InventoryItem | EffectInventoryItem;
  newParts: ScrapPart[];
  rigLevel: number;
}

/** A model built from scratch at the bench — see `data/commission.ts`. */
export interface WorkshopCommissionResult {
  kind: WorkshopKind;
  /** The delivered instance, so the result renders without waiting for a refetch. */
  item: InventoryItem | EffectInventoryItem;
  /** Fame charged — mirrored into the client's counter, which lives outside the query. */
  fameSpent: number;
  spent: ScrapPart[];
  newParts: ScrapPart[];
  newFame: number;
}

export interface WorkshopRepairResult {
  grade: string;
  condition: number;
  levelGain: number;
  spent: ScrapPart[];
  /** The finished item, so the result card renders without waiting for a refetch. */
  item: InventoryItem | EffectInventoryItem;
  newParts: ScrapPart[];
  rigLevel: number;
}

