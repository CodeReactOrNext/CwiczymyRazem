import axios from "axios";
import type { BoardSkinState, SkinKind } from "feature/arsenal/data/boardSkins";
import type {
  RoadmapBoard,
  SupporterWallet,
} from "feature/supporterPanel/types/supporterPanel.types";
import { auth } from "utils/firebase/client/firebase.utils";

/**
 * Every call answers with what the server now holds. Tokens are worth real
 * money, so the server recomputes the wallet on each write and the client just
 * renders what came back instead of keeping its own tally.
 */

const getIdToken = async (): Promise<string> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  return user.getIdToken();
};

export const fetchRoadmapBoard = async (): Promise<RoadmapBoard> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<RoadmapBoard>("/api/supporter/board", {
    idToken,
  });
  return data;
};

/** The skin shop as the server holds it: what is left to spend, what is owned. */
export interface SkinShopState {
  wallet: SupporterWallet;
  boardSkins: BoardSkinState;
}

const postSkinShop = async (
  body: Record<string, unknown>,
): Promise<SkinShopState> => {
  const idToken = await getIdToken();
  const { data } = await axios.post<SkinShopState>("/api/supporter/skins", {
    idToken,
    ...body,
  });
  return data;
};

export const fetchSkinShop = (): Promise<SkinShopState> =>
  postSkinShop({ action: "read" });

/**
 * Only the id travels: the price is the server's to look up. `bays` is for a
 * display case — the bays of the guitar wall it goes straight into.
 */
export const buyBoardSkin = (
  skinId: string,
  bays?: number[],
): Promise<SkinShopState> => postSkinShop({ action: "buy", skinId, bays });

/**
 * `null` goes back to the stock cable, the stock case, or the stock niche in
 * the `bays` named (every bay when none are).
 */
export const wearBoardSkin = (
  kind: SkinKind,
  skinId: string | null,
  bays?: number[],
): Promise<SkinShopState> =>
  postSkinShop({ action: "wear", kind, skinId, bays });
