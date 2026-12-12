import axios from "axios";
import { auth } from "utils/firebase/client/firebase.utils";

import type { PartId, PartTier } from "../types/arsenal.types";
import type {
  BuyItemResult,
  CancelPartRequestResult,
  CreatePartRequestResult,
  FillPartRequestResult,
  ListItemResult,
  MarketplaceItemType,
  MarketplaceListing,
  PartRequest,
} from "../types/marketplace.types";

async function getIdToken(): Promise<string> {
  const token = await auth.currentUser!.getIdToken();
  return token;
}

export const fetchListings = async (): Promise<MarketplaceListing[]> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ listings: MarketplaceListing[] }>(
    "/api/arsenal/marketplace/get-listings",
    { idToken }
  );
  return data.listings;
};

export const listItem = async (
  itemType: MarketplaceItemType,
  inventoryItemId: string,
  price: number
): Promise<ListItemResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<ListItemResult>("/api/arsenal/marketplace/list-item", {
    idToken,
    itemType,
    inventoryItemId,
    price,
  });
  return data;
};

export const buyItem = async (listingId: string): Promise<BuyItemResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<BuyItemResult>("/api/arsenal/marketplace/buy-item", {
    idToken,
    listingId,
  });
  return data;
};

export const cancelListing = async (listingId: string): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/marketplace/cancel-listing", { idToken, listingId });
};

// ─── Part requests ───────────────────────────────────────────────────────────

export const fetchPartRequests = async (): Promise<PartRequest[]> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ requests: PartRequest[] }>(
    "/api/arsenal/marketplace/part-requests",
    { idToken },
  );
  return data.requests;
};

export const createPartRequest = async (request: {
  partId: PartId;
  tier: PartTier;
  qty: number;
  price: number;
}): Promise<CreatePartRequestResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<CreatePartRequestResult>(
    "/api/arsenal/marketplace/request-parts",
    { idToken, ...request },
  );
  return data;
};

export const fillPartRequest = async (
  requestId: string,
  qty: number,
): Promise<FillPartRequestResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<FillPartRequestResult>(
    "/api/arsenal/marketplace/fill-part-request",
    { idToken, requestId, qty },
  );
  return data;
};

export const cancelPartRequest = async (
  requestId: string,
): Promise<CancelPartRequestResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<CancelPartRequestResult>(
    "/api/arsenal/marketplace/cancel-part-request",
    { idToken, requestId },
  );
  return data;
};
