import { type QueryClient, useQuery } from "@tanstack/react-query";
import { doc, getDoc } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

import { findEquippedGuitar } from "../data/equippedGuitar";
import type { ArsenalUserData } from "../types/arsenal.types";

export const userArsenalQueryKey = (userId: string) => [
  "arsenal",
  "user",
  userId,
];

const fetchUserArsenal = async (
  userId: string,
): Promise<ArsenalUserData | null> => {
  const snap = await getDoc(doc(db, "users", userId));
  if (!snap.exists()) return null;
  return (snap.data()?.arsenal as ArsenalUserData) ?? null;
};

/**
 * Any player's arsenal, straight off their user document — a profile is public,
 * so a visitor reads the same shape its owner does.
 *
 * `enabled` is how the callers hanging off a hover defer the read: a
 * leaderboard draws a dozen avatars and most are never opened.
 */
export const useUserArsenal = (
  userId: string | null | undefined,
  enabled = true,
) =>
  useQuery({
    queryKey: userArsenalQueryKey(userId ?? ""),
    queryFn: () => fetchUserArsenal(userId!),
    enabled: Boolean(userId) && enabled,
    staleTime: 60_000,
  });

/**
 * Brings the cached copy of the player's own arsenal up to an equip they just
 * made. The profile draws its guitar from this copy, and it stays fresh for a
 * minute — long enough to greet them with the guitar they just took off.
 *
 * `equipped` is what the server now wears (`null` after an unequip); leave it
 * out when the change is something else, and the copy is only refetched.
 */
export const refreshOwnArsenal = (
  queryClient: QueryClient,
  userId: string | null | undefined,
  equipped?: { itemId?: string | null; guitarId: number | string } | null,
) => {
  if (!userId) return;
  const queryKey = userArsenalQueryKey(userId);
  if (equipped !== undefined) {
    queryClient.setQueryData<ArsenalUserData | null>(queryKey, (old) => {
      if (!old) return old;
      if (!equipped) {
        return { ...old, equippedItemId: null, equippedGuitarId: null };
      }
      // Same pick the server makes when no item id comes along.
      const itemId =
        equipped.itemId ??
        // A raw user document can lack the inventory field altogether.
        old.inventory?.find((item) => item.guitarId === equipped.guitarId)
          ?.id ??
        null;
      return {
        ...old,
        equippedItemId: itemId,
        equippedGuitarId: equipped.guitarId,
      };
    });
  }
  queryClient.invalidateQueries({ queryKey });
};

/** The item behind the guitar a player wears on their profile. */
export const useEquippedGuitar = (
  userId: string | null | undefined,
  enabled = true,
) => {
  const { data, isLoading } = useUserArsenal(userId, enabled);
  return { item: findEquippedGuitar(data), isLoading };
};
