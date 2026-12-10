import axios from "axios";
import { auth, firebaseGetCurrentUser } from "utils/firebase/client/firebase.utils";

import type { HardwareKind, UpgradeRigResult } from "../data/rigHardware";
import type {
  ArsenalInventoryResponse,
  BulkScrapResult,
  CaseType,
  FusePartsResult,
  MergeDuplicatesResult,
  MergeTraitRef,
  OpenCasePackResult,
  OpenCaseResult,
  PartId,
  PartTier,
  PedalboardPlacement,
  PowerLink,
  RigSetup,
  ScrapResult,
  WorkshopBuildResult,
  WorkshopCommissionResult,
  WorkshopKind,
  WorkshopModAction,
  WorkshopModResult,
  WorkshopRepairResult,
} from "../types/arsenal.types";

async function getIdToken(): Promise<string> {
  // The app can render from the saved profile before Firebase has restored its
  // user (see `userSnapshot`); the inventory query fires on the dashboard then.
  const user = auth.currentUser ?? (await firebaseGetCurrentUser());
  if (!user) throw new Error("Not signed in");
  return user.getIdToken();
}

export const openCase = async (
  caseType: CaseType,
  useToken = false,
): Promise<OpenCaseResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<OpenCaseResult>("/api/arsenal/open-case", {
    idToken,
    caseType,
    useToken,
  });
  return data;
};

/** Several opens of one case, paid in Fame one by one. See `/api/arsenal/open-case`. */
export const openCasePack = async (
  caseType: CaseType,
  count: number,
): Promise<OpenCasePackResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<OpenCasePackResult>(
    "/api/arsenal/open-case",
    { idToken, caseType, count },
  );
  return data;
};

/** Folds duplicates into the best copy of their model. See `/api/arsenal/merge-duplicates`. */
export const mergeDuplicates = async (
  kind: WorkshopKind,
  itemIds: string[],
  /** Fold away copies with workshop levels too — only after the player confirmed it. */
  discardBuilds = false,
  /** Which traits the merged copy keeps, when the two carry more than fit. */
  keepTraits?: MergeTraitRef[],
): Promise<MergeDuplicatesResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<MergeDuplicatesResult & { success: boolean }>(
    "/api/arsenal/merge-duplicates",
    { idToken, kind, itemIds, discardBuilds, keepTraits },
  );
  return data;
};

export const fetchInventory = async (): Promise<ArsenalInventoryResponse> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<ArsenalInventoryResponse>(
    "/api/arsenal/inventory",
    { idToken },
  );
  return data;
};

export const equipGuitar = async (
  guitarId: number | string,
  itemId?: string,
): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/equip-guitar", { idToken, guitarId, itemId });
};

export const unequipGuitar = async (): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/unequip-guitar", { idToken });
};

export const clearNewFlags = async (): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/clear-new-flags", { idToken });
};

export const updateRig = async (
  rig: RigSetup,
  selectedGuitar?: string | number | null,
  selectedGuitarYear?: number,
  selectedGuitarCountry?: string,
): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/update-rig", {
    idToken,
    rig,
    selectedGuitar,
    selectedGuitarYear,
    selectedGuitarCountry,
  });
};

export const updateStashLayout = async (
  layout: Record<string, number>,
): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/update-stash-layout", { idToken, layout });
};

export const updatePedalboard = async (
  items: PedalboardPlacement[],
  power: PowerLink[],
): Promise<void> => {
  const idToken = await getIdToken();
  await axios.post("/api/arsenal/update-pedalboard", { idToken, items, power });
};

/**
 * Buys the next case or the next brick. The tier and the price are the
 * server's to decide — see `/api/arsenal/upgrade-rig`.
 */
export const upgradeRig = async (
  kind: HardwareKind,
): Promise<UpgradeRigResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<UpgradeRigResult>(
    "/api/arsenal/upgrade-rig",
    { idToken, kind },
  );
  return data;
};

export const sellGuitar = async (
  inventoryItemId: string,
): Promise<{ fameReward: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number }>(
    "/api/arsenal/sell-guitar",
    {
      idToken,
      inventoryItemId,
    },
  );
  return data;
};

export const sellGuitarsBulk = async (
  inventoryItemIds: string[],
): Promise<{ fameReward: number; soldCount: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number; soldCount: number }>(
    "/api/arsenal/sell-guitars-bulk",
    { idToken, inventoryItemIds },
  );
  return data;
};

export const sellEffect = async (
  inventoryItemId: string,
): Promise<{ fameReward: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number }>(
    "/api/arsenal/sell-effect",
    {
      idToken,
      inventoryItemId,
    },
  );
  return data;
};

export const sellSalvagedMod = async (
  modId: string,
): Promise<{ fameReward: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number }>(
    "/api/arsenal/sell-mod",
    {
      idToken,
      modId,
    },
  );
  return data;
};

export const sellPart = async (
  partId: PartId,
  tier: PartTier,
  qty: number,
): Promise<{ fameReward: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number }>(
    "/api/arsenal/sell-part",
    {
      idToken,
      partId,
      tier,
      qty,
    },
  );
  return data;
};

/**
 * Reworks `crafts` pieces of a part up a tier. The bill is recomputed server-side
 * from `data/fusion.ts`, so this only says what to make and how much of it.
 */
export const fuseParts = async (
  partId: PartId,
  tier: PartTier,
  crafts: number,
): Promise<FusePartsResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<FusePartsResult>(
    "/api/arsenal/parts-fuse",
    {
      idToken,
      partId,
      tier,
      crafts,
    },
  );
  return data;
};

export const scrapGuitar = async (
  inventoryItemId: string,
): Promise<ScrapResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<ScrapResult>("/api/arsenal/scrap-guitar", {
    idToken,
    inventoryItemId,
  });
  return data;
};

export const scrapEffect = async (
  inventoryItemId: string,
): Promise<ScrapResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<ScrapResult>("/api/arsenal/scrap-effect", {
    idToken,
    inventoryItemId,
  });
  return data;
};

export const scrapGuitarsBulk = async (
  inventoryItemIds: string[],
): Promise<BulkScrapResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<BulkScrapResult>(
    "/api/arsenal/scrap-guitars-bulk",
    { idToken, inventoryItemIds },
  );
  return data;
};

export const scrapEffectsBulk = async (
  inventoryItemIds: string[],
): Promise<BulkScrapResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<BulkScrapResult>(
    "/api/arsenal/scrap-effects-bulk",
    { idToken, inventoryItemIds },
  );
  return data;
};

export const buildItem = async (
  itemId: string,
  kind: WorkshopKind,
): Promise<WorkshopBuildResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<WorkshopBuildResult>(
    "/api/arsenal/workshop/build",
    {
      idToken,
      itemId,
      kind,
    },
  );
  return data;
};

/** Orders a model the account has never held — see `data/commission.ts`. */
export const commissionItem = async (
  kind: WorkshopKind,
  definitionId: number | string,
): Promise<WorkshopCommissionResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<WorkshopCommissionResult>(
    "/api/arsenal/workshop/commission",
    {
      idToken,
      kind,
      definitionId,
    },
  );
  return data;
};

export const repairItem = async (
  itemId: string,
  kind: WorkshopKind,
): Promise<WorkshopRepairResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<WorkshopRepairResult>(
    "/api/arsenal/workshop/repair",
    {
      idToken,
      itemId,
      kind,
    },
  );
  return data;
};

/**
 * Fits, re-rolls or removes one named mod. Which one is the player's call; the
 * value is rolled server-side. A `fit-salvaged` job names a stash entry instead
 * of a feature, and brings its own value with it.
 */
export const modItem = async (
  itemId: string,
  kind: WorkshopKind,
  featureId: string | null,
  action: WorkshopModAction,
  salvagedId?: string,
): Promise<WorkshopModResult> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<WorkshopModResult>(
    "/api/arsenal/workshop/mod",
    {
      idToken,
      itemId,
      kind,
      featureId,
      action,
      salvagedId,
    },
  );
  return data;
};

export const sellEffectsBulk = async (
  inventoryItemIds: string[],
): Promise<{ fameReward: number; soldCount: number }> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<{ fameReward: number; soldCount: number }>(
    "/api/arsenal/sell-effects-bulk",
    { idToken, inventoryItemIds },
  );
  return data;
};
