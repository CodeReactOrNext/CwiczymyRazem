import { RARITY_STYLES } from "feature/arsenal/components/RarityBadge";
import { type RackLookId, readBoardSkins, wornRackLooks } from "feature/arsenal/data/boardSkins";
import { GUITARS_BY_ID } from "feature/arsenal/data/guitarDefinitions";
import { getEffectiveRarity, getItemLevel } from "feature/arsenal/data/itemStats";
import { useArsenalData } from "feature/arsenal/hooks/useArsenalData";
import type { ArsenalUserData, GuitarDefinition, InventoryItem } from "feature/arsenal/types/arsenal.types";
import { getRankBadgeSrc } from "feature/arsenal/utils/guitarImage";
import { useMemo } from "react";

/** As many as the Rig's guitar wall holds. */
export const STAGE_GUITARS_MAX = 3;

export interface StageGuitar {
  key: string;
  src: string;
  name: string;
  /** The rarity's colour: its case's lamp is tinted with it, as in the Rig. */
  color: string;
  /** The display case the player put in that bay of their Rig; none — the studio's own. */
  look?: RackLookId;
}

/** A guitar as the wall shows it, in the studio's own case unless a `look` is added. */
const toStageGuitar = (key: string, guitar: GuitarDefinition, rarity = guitar.rarity): StageGuitar => ({
  key,
  src: getRankBadgeSrc(guitar.imageId, "large"),
  name: guitar.name,
  color: RARITY_STYLES[rarity]?.baseColor ?? RARITY_STYLES.Common.baseColor,
});

/**
 * The player's own guitars for the studio wall: the ones hanging on their Rig,
 * in its order; with an empty Rig, their best ones. Pure, for the tests.
 */
export function pickStageGuitars(
  data: Pick<ArsenalUserData, "inventory" | "rig" | "boardSkins"> | undefined,
): StageGuitar[] {
  if (!data) return [];
  const known = (item: InventoryItem | undefined): item is InventoryItem =>
    // get(), not has(): a Builder build resolves too, with its own render.
    !!item && !!GUITARS_BY_ID.get(item.guitarId);
  const byId = new Map(data.inventory.map((item) => [item.id, item]));

  // Each Rig bay keeps its own case, so a guitar takes the case of the bay it hangs in.
  const looks = wornRackLooks(readBoardSkins(data.boardSkins));
  let hung = (data.rig?.guitarSlots ?? [])
    .map((id, bay) => ({ item: id ? byId.get(id) : undefined, look: looks[bay] }))
    .filter((entry): entry is { item: InventoryItem; look: RackLookId | undefined } => known(entry.item));
  if (hung.length === 0) {
    hung = data.inventory
      .filter(known)
      .map((item) => ({ item, level: getItemLevel(item, GUITARS_BY_ID.get(item.guitarId) as GuitarDefinition) }))
      .sort((a, b) => b.level - a.level)
      .map(({ item }) => ({ item, look: undefined }));
  }

  return hung.slice(0, STAGE_GUITARS_MAX).map(({ item, look }) => {
    const guitar = GUITARS_BY_ID.get(item.guitarId) as GuitarDefinition;
    const rarity = getEffectiveRarity(guitar.rarity, item.buildLevel);
    return { ...toStageGuitar(item.id, guitar, rarity), look };
  });
}

/**
 * The studio's own guitars, in its own cases: they fill the bays the player's
 * guitars leave empty — a player with no guitars yet still plays in a room
 * with three of them on the wall. Warm woods and a black, to sit in the walnut.
 */
const STUDIO_GUITAR_IDS = [82, 81, 14];

/** `guitars`, topped up to a full wall with the studio's own — none of them the same model twice. Pure, for the tests. */
export function withStudioGuitars(guitars: StageGuitar[]): StageGuitar[] {
  const shown = new Set(guitars.map((g) => g.src));
  const studio = STUDIO_GUITAR_IDS.map((id) => GUITARS_BY_ID.get(id))
    .filter((guitar): guitar is GuitarDefinition => !!guitar)
    .map((guitar) => toStageGuitar(`studio-${guitar.id}`, guitar))
    .filter((g) => !shown.has(g.src));
  return [...guitars, ...studio].slice(0, STAGE_GUITARS_MAX);
}

/**
 * The guitars for the stage: the player's, then the studio's to fill the wall;
 * fetched only while the stage is open. Nothing while the player's are still on
 * their way, so their own don't pop in over the studio's; if the fetch fails,
 * the studio's alone.
 */
export function useStageGuitars(enabled: boolean): StageGuitar[] {
  const { data, isError } = useArsenalData(enabled);
  const settled = data !== undefined || isError;
  return useMemo(() => (settled ? withStudioGuitars(pickStageGuitars(data)) : []), [data, settled]);
}
