import type { OwnedComponent } from "feature/guitarBuilder/types/guitarBuilder.types";

import type {
  EffectInventoryItem,
  InventoryItem,
  PartId,
  PartTier,
  SalvagedMod,
  ScrapPart,
  TraitExtractor,
  TraitImprint,
} from "./arsenal.types";

/**
 * What can change hands between players.
 *
 * `mod` is the odd one out and the reason it is here: a mod is the one thing in
 * the arsenal nobody can make. The bench stopped selling them (`data/workshop.ts`),
 * so the only sources are a case roll, the one that survives a teardown, and the
 * trader's single daily offer — which leaves a player who needs one specific mod
 * waiting on a roughly 2%-a-day counter. The market is the answer: mods a player
 * cannot use are exactly the mods somebody else has been hunting.
 */
export type MarketplaceItemType =
  | "guitar"
  | "effect"
  | "mod"
  | "component"
  | "imprint"
  | "extractor";

/** A Guitar Builder part in escrow — carries an `id` like every other listing. */
export type ListedComponent = OwnedComponent & { id: string };

/** Gear — the two kinds with a Dex, a teardown and a rig behind them. */
export const isGearListingType = (
  itemType: MarketplaceItemType,
): itemType is "guitar" | "effect" =>
  itemType === "guitar" || itemType === "effect";

/** Anything that can sit in a listing's escrow. */
export type ListedItem =
  | InventoryItem
  | EffectInventoryItem
  | SalvagedMod
  | ListedComponent
  | TraitImprint
  | TraitExtractor;

export type MarketplaceListingStatus = "active" | "sold" | "cancelled";

/** A player-to-player marketplace listing. One Firestore doc in `marketplace`. */
export interface MarketplaceListing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerAvatarUrl: string | null;
  sellerFrame: number;
  itemType: MarketplaceItemType;
  /**
   * The escrowed thing itself, held here while the listing is up and removed
   * from the seller's stash. A `SalvagedMod` for a mod listing — it carries its
   * own rolled value, so a listing is a specific `+5 Hand-wound pickups` and not
   * a generic one.
   */
  item: ListedItem;
  /** Instance id (== item.id) for quick lookups. */
  itemId: string;
  /** guitarId | effectId | featureId — for definition lookups on the client. */
  defId: number | string;
  // Denormalized for cards / logs / notifications:
  itemName: string;
  itemBrand: string;
  /** Empty on a mod: a component has no rarity of its own, only a roll. */
  itemRarity: string;
  itemImageId: number | string;
  /** Normal system sell value at list time — the price floor. */
  minPrice: number;
  /** Listed price (>= minPrice). */
  price: number;
  status: MarketplaceListingStatus;
  listedAt: number;
  soldAt?: number;
  buyerId?: string;
}

/** The 5-Fame fee charged up-front when listing an item (non-refundable). */
export const MARKETPLACE_LISTING_FEE = 5;

export type PartRequestStatus = "active" | "filled" | "cancelled";

/**
 * A buyer's standing offer for loose parts. One Firestore doc in
 * `marketPartRequests`. The Fame for every piece still wanted sits in escrow
 * here, taken from the buyer when the request went up. See `data/partRequests.ts`.
 */
export interface PartRequest {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerAvatarUrl: string | null;
  buyerFrame: number;
  partId: PartId;
  tier: PartTier;
  /** Pieces asked for. */
  qty: number;
  /** Pieces handed over so far. */
  filled: number;
  /** Fame per piece. */
  price: number;
  status: PartRequestStatus;
  createdAt: number;
  /** When the last piece arrived or the buyer called it off. */
  closedAt?: number;
}

export interface CreatePartRequestResult {
  requestId: string;
  newFame: number;
}

export interface FillPartRequestResult {
  /** Fame paid to the seller. */
  fameEarned: number;
  newParts: ScrapPart[];
}

export interface CancelPartRequestResult {
  /** Escrow handed back to the buyer. */
  refunded: number;
}

export interface ListItemResult {
  listingId: string;
  newFame: number;
}

export interface BuyItemResult {
  newFame: number;
  itemType: MarketplaceItemType;
  item: ListedItem;
}
