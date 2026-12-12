import type { PartId, PartTier } from "../types/arsenal.types";
import { MARKETPLACE_LISTING_FEE } from "../types/marketplace.types";
import { FUSION_FAME_COST, FUSION_INPUT_COUNT } from "./fusion";
import { PART_TIERS, PARTS_BY_ID } from "./partDefinitions";
import { PART_RESALE_VALUE } from "./resale";
import { getPartUnitPrice } from "./traderShop";

/**
 * Part requests: the market's other side.
 *
 * A listing is a seller saying "this, for that much". A request is a buyer
 * saying "I need three Unique Enclosures and will pay 1500 each" — the Fame goes
 * into escrow up front, and anyone holding the part can hand pieces over until
 * the request is full. Parts stack by (partId, tier), so a request never names
 * an instance: any piece of the right part and tier fills it.
 *
 * It exists because of the bench. Every pedal promotion asks for a Unique
 * Enclosure, the trader never sells Unique (`traderShop.ts`), and the pieces
 * that do exist sit in the stashes of players who tore a pedal down and have no
 * use for them — where the bin pays 8 Fame for the lot.
 *
 * Fame only changes hands here: the buyer's escrow goes to sellers and the
 * fee is the one thing that leaves the game.
 */

/** Firestore collection. Admin SDK only — see `firestore.rules`. */
export const PART_REQUESTS_COLLECTION = "marketPartRequests";

/** Charged when the request goes up, and kept if it is cancelled — same as a listing. */
export const PART_REQUEST_FEE = MARKETPLACE_LISTING_FEE;

/** Open requests per player. Escrow is real Fame, so this mostly guards the board. */
export const MAX_OPEN_PART_REQUESTS = 3;

/** Pieces one request can ask for. */
export const MAX_PART_REQUEST_QTY = 10;

/**
 * A ceiling on the price of one piece. Not a balance lever — escrow already
 * caps a request at the buyer's Fame — just a stop for a typo with three extra
 * zeros on it.
 */
export const MAX_PART_REQUEST_PRICE = 100_000;

/**
 * Tiers a player can ask for. Unique is open here, where the trader never
 * sells it: a request is filled by another player, not by the counter, so it
 * hands out nothing the game did not already pay somebody.
 */
export const getRequestableTiers = (partId: PartId): PartTier[] => {
  const def = PARTS_BY_ID.get(partId);
  if (!def) return [];
  const top = PART_TIERS.indexOf(def.maxTier);
  const tiers = PART_TIERS.slice(0, top + 1);
  return def.unique ? [...tiers, "Unique"] : tiers;
};

export const isRequestablePart = (partId: PartId, tier: PartTier): boolean =>
  getRequestableTiers(partId).includes(tier);

/**
 * The lowest price a request may offer: what the bin pays. Selling into a
 * request is then never worse than selling to the trader.
 */
export const getPartRequestMinPrice = (tier: PartTier): number =>
  PART_RESALE_VALUE[tier] ?? 1;

/** Fame held in escrow for `qty` pieces at `price` each. */
export const getPartRequestEscrow = (qty: number, price: number): number =>
  qty * price;

/**
 * What the same pieces would cost another way, to price a request against.
 *
 * `trader` is the counter's price per piece today; for Unique, which the
 * counter never sells, `rework` is what reworking Legendary pieces bought there
 * into one Unique would come to. Neither is a rule, only the number a buyer
 * would otherwise be paying.
 */
export interface PartRequestPriceGuide {
  trader: number | null;
  rework: number | null;
}

export const getPartRequestPriceGuide = (
  partId: PartId,
  tier: PartTier,
): PartRequestPriceGuide => {
  if (tier !== "Unique") {
    const trader = getPartUnitPrice(partId, tier);
    return { trader: trader > 0 ? trader : null, rework: null };
  }
  const legendary = getPartUnitPrice(partId, "Legendary");
  if (legendary <= 0) return { trader: null, rework: null };
  return {
    trader: null,
    rework: legendary * FUSION_INPUT_COUNT.Legendary + FUSION_FAME_COST,
  };
};

/** A sensible number to open the price field on. */
export const getSuggestedPartRequestPrice = (
  partId: PartId,
  tier: PartTier,
): number => {
  const guide = getPartRequestPriceGuide(partId, tier);
  return Math.max(
    getPartRequestMinPrice(tier),
    guide.trader ?? guide.rework ?? getPartRequestMinPrice(tier),
  );
};

export type PartRequestError =
  | "UNKNOWN_PART"
  | "INVALID_QTY"
  | "INVALID_PRICE"
  | "PRICE_TOO_LOW"
  | "PRICE_TOO_HIGH";

/** Checks the shape of a request. Fame and the open-request limit are the server's to check. */
export const validatePartRequest = ({
  partId,
  tier,
  qty,
  price,
}: {
  partId: PartId;
  tier: PartTier;
  qty: number;
  price: number;
}): PartRequestError | null => {
  if (!isRequestablePart(partId, tier)) return "UNKNOWN_PART";
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_PART_REQUEST_QTY)
    return "INVALID_QTY";
  if (!Number.isInteger(price) || price <= 0) return "INVALID_PRICE";
  if (price < getPartRequestMinPrice(tier)) return "PRICE_TOO_LOW";
  if (price > MAX_PART_REQUEST_PRICE) return "PRICE_TOO_HIGH";
  return null;
};

/** Pieces a request still wants. */
export const getPartRequestRemaining = (request: {
  qty: number;
  filled: number;
}): number => Math.max(0, request.qty - request.filled);
