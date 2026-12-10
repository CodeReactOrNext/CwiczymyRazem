import { useRef, useState } from "react";

import { MergeAnimation } from "../components/CaseOpeningModal/MergeAnimation";
import { MergeTraitsDialog } from "../components/Traits/MergeTraitsDialog";
import type {
  EffectDefinition,
  GuitarDefinition,
  MergeOffer,
  MergeTraitRef,
  WorkshopKind,
} from "../types/arsenal.types";
import { useMergeDuplicates } from "./useMergeDuplicates";

export interface MergeSceneRequest {
  kind: WorkshopKind;
  /** The copy being folded away. */
  itemId: string;
  /** The model, for the artwork and the rarity colour. */
  def: GuitarDefinition | EffectDefinition;
  /** What the merge will do, as the screen computed it. */
  offer: MergeOffer;
  /** The copy has workshop levels and the player agreed to lose them. */
  discardBuilds?: boolean;
}

interface UseMergeSceneOptions {
  /** Runs once the merge has been saved *and* the scene has played out. */
  onFinished?: () => void;
}

/**
 * Merges one duplicate and plays the scene while it does. When the two copies
 * carry more traits than the merged one keeps, it first asks which stay.
 *
 * The request and the scene start together and finish independently: a fast
 * connection waits for the scene, a slow one waits for the server, and
 * `onFinished` fires only when both are done. A failed request ends the scene on
 * the spot — the hook has already told the player what went wrong, and a "Merged"
 * caption over a merge that did not happen would be a lie.
 *
 * Returns the scene as an element to render, rather than owning a portal of its
 * own, so the caller decides where in the tree it lives.
 */
export const useMergeScene = ({ onFinished }: UseMergeSceneOptions = {}) => {
  // Silent: the scene says what was gained, and a toast on top says it twice.
  const { mutate } = useMergeDuplicates({ silent: true });
  const [scene, setScene] = useState<Omit<MergeSceneRequest, "itemId"> | null>(
    null,
  );
  /** A merge waiting for the player to pick the traits that stay. */
  const [choosing, setChoosing] = useState<MergeSceneRequest | null>(null);
  const saved = useRef(false);
  const played = useRef(false);

  const settle = () => {
    if (!saved.current || !played.current) return;
    saved.current = false;
    played.current = false;
    setScene(null);
    onFinished?.();
  };

  const play = (
    { kind, itemId, def, offer, discardBuilds }: MergeSceneRequest,
    keepTraits?: MergeTraitRef[],
  ) => {
    saved.current = false;
    played.current = false;
    setScene({ kind, def, offer });
    mutate(
      { kind, itemIds: [itemId], discardBuilds, keepTraits },
      {
        onSuccess: () => {
          saved.current = true;
          settle();
        },
        onError: () => setScene(null),
      },
    );
  };

  const start = (request: MergeSceneRequest) => {
    if (request.offer.traitChoice) setChoosing(request);
    else play(request);
  };

  const element = choosing?.offer.traitChoice ? (
    <MergeTraitsDialog
      // A fresh pick for every merge.
      key={choosing.itemId}
      itemName={choosing.def.name}
      offer={choosing.offer}
      choice={choosing.offer.traitChoice}
      onCancel={() => setChoosing(null)}
      onConfirm={(keepTraits) => {
        setChoosing(null);
        play(choosing, keepTraits);
      }}
    />
  ) : scene ? (
    <MergeAnimation
      kind={scene.kind}
      def={scene.def}
      offer={scene.offer}
      onDone={() => {
        played.current = true;
        settle();
      }}
    />
  ) : null;

  return { start, element, isActive: scene !== null || choosing !== null };
};
