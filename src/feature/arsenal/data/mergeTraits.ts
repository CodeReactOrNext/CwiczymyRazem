import type {
  ItemTrait,
  MergeTraitChoice,
  MergeTraitOption,
  MergeTraitRef,
} from "../types/arsenal.types";
import { TRAITS_BY_ID } from "./traits";

/**
 * Which traits a merged copy ends up with.
 *
 * A merge used to keep the target's traits and drop the source's without a word,
 * so a better trait on the weaker copy could only be saved with an extractor and
 * the insert fee. Now both copies' traits are on the table and the player picks.
 *
 * ─── What stops it being a free way to stack traits ─────────────────────────
 *
 * The merged copy carries no more traits than the better-equipped of the two
 * did. Going from one trait to two is still what an insert is for, at its price;
 * a merge only decides *which* trait sits in the place that was already there.
 *
 * ─── When it asks ───────────────────────────────────────────────────────────
 *
 * Only when something would be lost. A trait that lands on a copy with room for
 * it, or a better roll of a trait the copy already has, is simply taken.
 */

interface TraitHolder {
  id: string;
  traits?: ItemTrait[];
}

/** Traits the game still knows. A retired one has no name to offer a player. */
const knownTraits = (item: TraitHolder): ItemTrait[] =>
  (item.traits ?? []).filter((trait) => TRAITS_BY_ID.has(trait.id));

/** Same trait, same roll of it — an endorsement of another brand is another thing. */
const isSameTrait = (a: ItemTrait, b: ItemTrait): boolean => {
  const keys = new Set([
    ...Object.keys(a.params ?? {}),
    ...Object.keys(b.params ?? {}),
  ]);
  return (
    a.id === b.id &&
    [...keys].every((key) => a.params?.[key] === b.params?.[key])
  );
};

/** Every trait there is to pick from, the target's first; a double keeps its better roll. */
const listOptions = (
  target: TraitHolder,
  source: TraitHolder,
): MergeTraitOption[] => {
  const options: MergeTraitOption[] = knownTraits(target).map((trait) => ({
    itemId: target.id,
    trait,
  }));
  for (const trait of knownTraits(source)) {
    const at = options.findIndex((option) => isSameTrait(option.trait, trait));
    if (at === -1) options.push({ itemId: source.id, trait });
    else if (trait.value > options[at].trait.value) {
      options[at] = { itemId: source.id, trait };
    }
  }
  return options;
};

const uniqueTraitCount = (options: readonly MergeTraitOption[]): number =>
  new Set(options.map((option) => option.trait.id)).size;

/** What the player has to decide before this merge, or `null` when nothing is lost. */
export const getMergeTraitChoice = (
  target: TraitHolder,
  source: TraitHolder,
): MergeTraitChoice | null => {
  if (knownTraits(source).length === 0) return null;
  const options = listOptions(target, source);
  const slots = Math.min(
    Math.max(knownTraits(target).length, knownTraits(source).length),
    uniqueTraitCount(options),
  );
  return options.length > slots ? { slots, options } : null;
};

/**
 * The target's traits after the merge, or `null` when the player still has to
 * choose — including when `keep` does not answer the choice as it stands now, so
 * a pick made against a stale stash never throws a trait away.
 */
export const resolveMergeTraits = (
  target: TraitHolder,
  source: TraitHolder,
  keep?: readonly MergeTraitRef[],
): ItemTrait[] | null => {
  if (knownTraits(source).length === 0) return target.traits ?? [];

  const choice = getMergeTraitChoice(target, source);
  if (!choice) return listOptions(target, source).map(({ trait }) => trait);
  if (!keep || keep.length !== choice.slots) return null;

  const picked: ItemTrait[] = [];
  for (const ref of keep) {
    const option = choice.options.find(
      ({ itemId, trait }) => itemId === ref.itemId && trait.id === ref.traitId,
    );
    if (!option || picked.some((trait) => trait.id === ref.traitId)) return null;
    picked.push(option.trait);
  }
  return picked;
};
