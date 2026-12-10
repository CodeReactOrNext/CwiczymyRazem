import { PRESSABLE } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { EFFECTS_BY_ID } from "feature/arsenal/data/effectDefinitions";
import { getEffectValue } from "feature/arsenal/data/effectStats";
import { GUITARS_BY_ID } from "feature/arsenal/data/guitarDefinitions";
import { getItemValue } from "feature/arsenal/data/itemStats";
import {
  EFFECT_MERGE,
  getMergeState,
  GUITAR_MERGE,
  planMerge,
} from "feature/arsenal/data/merge";
import {
  getModResaleValue,
  getPartResaleValue,
} from "feature/arsenal/data/resale";
import {
  getSalvageableMod,
  getScrappedMods,
} from "feature/arsenal/data/salvage";
import {
  EXTRACTOR_RESALE_FAME,
  getImprintResaleValue,
  imprintAsTrait,
} from "feature/arsenal/data/traitCraft";
import { getItemTraits } from "feature/arsenal/data/traits";
import { getModDef } from "feature/arsenal/data/workshop";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { useBenchReadiness } from "feature/arsenal/hooks/useBenchReadiness";
import { useEquipGuitar } from "feature/arsenal/hooks/useEquipGuitar";
import { useFuseParts } from "feature/arsenal/hooks/useFuseParts";
import { useListItem } from "feature/arsenal/hooks/useMarketplace";
import { useMergeDuplicates } from "feature/arsenal/hooks/useMergeDuplicates";
import { useMergeScene } from "feature/arsenal/hooks/useMergeScene";
import { useScrapEffect } from "feature/arsenal/hooks/useScrapEffect";
import { useScrapEffectsBulk } from "feature/arsenal/hooks/useScrapEffectsBulk";
import { useScrapGuitar } from "feature/arsenal/hooks/useScrapGuitar";
import { useScrapGuitarsBulk } from "feature/arsenal/hooks/useScrapGuitarsBulk";
import { useSellEffect } from "feature/arsenal/hooks/useSellEffect";
import { useSellEffectsBulk } from "feature/arsenal/hooks/useSellEffectsBulk";
import { useSellGuitar } from "feature/arsenal/hooks/useSellGuitar";
import { useSellGuitarsBulk } from "feature/arsenal/hooks/useSellGuitarsBulk";
import { useSellPart } from "feature/arsenal/hooks/useSellPart";
import { useSellSalvagedMod } from "feature/arsenal/hooks/useSellSalvagedMod";
import {
  useExtractTrait,
  useInsertTrait,
  useSellTraitItem,
} from "feature/arsenal/hooks/useTraitCraft";
import { useUnequipGuitar } from "feature/arsenal/hooks/useUnequipGuitar";
import { useUpdatePedalboard } from "feature/arsenal/hooks/useUpdatePedalboard";
import { useUpdateRig } from "feature/arsenal/hooks/useUpdateRig";
import { useUpdateStashLayout } from "feature/arsenal/hooks/useUpdateStashLayout";
import type { BoardPiece } from "feature/arsenal/utils/boardPieces";
import {
  componentPieces,
  extractorPieces,
  guitarPiece,
  imprintPieces,
  modPieces,
  partPieces,
  pedalPiece,
} from "feature/arsenal/utils/boardPieces";
import {
  getEffectEntries,
  getGuitarEntries,
} from "feature/arsenal/utils/collectionEntries";
import type {
  CollectionScope,
  CollectionSort,
} from "feature/arsenal/utils/collectionFilter";
import {
  COLLECTION_SCOPES,
  filterAndSortEntries,
  matchesQuery,
} from "feature/arsenal/utils/collectionFilter";
import {
  getEffectDuplicates,
  getGuitarDuplicates,
} from "feature/arsenal/utils/duplicates";
import { getInUseGuitarIds } from "feature/arsenal/utils/inUse";
import {
  getEffectScrapYield,
  getGuitarScrapYield,
} from "feature/arsenal/utils/scrap";
import type { StashLayout } from "feature/arsenal/utils/stashLayout";
import {
  columnOf,
  resolveLayout,
  rowOf,
  toTabbedLayout,
} from "feature/arsenal/utils/stashLayout";
import { ShelfDepositDialog } from "feature/guilds/components/ShelfDepositDialog";
import { useShelfDeposit } from "feature/guilds/hooks/useShelfDeposit";
import { useSellComponent } from "feature/guitarBuilder/hooks/useSellComponent";
import type { OwnedComponent } from "feature/guitarBuilder/types/guitarBuilder.types";
import {
  getComponent,
  getComponentResaleValue,
} from "feature/guitarBuilder/utils/components";
import { rarityLockLabel } from "feature/progression/components/RarityLock";
import {
  rarityLockLvl,
  usePlayerLvl,
} from "feature/progression/hooks/usePlayerLvl";
import { guitarEquipRarity } from "feature/progression/utils/equipGuard";
import { selectCurrentUserStats } from "feature/user/store/userSlice";
import {
  ArrowDownWideNarrow,
  Boxes,
  Guitar,
  Hammer,
  Info,
  Layers,
  Merge,
  Store,
  Syringe,
  Trash2,
  Unplug,
  Wrench,
} from "lucide-react";
import { useRouter } from "next/router";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppSelector } from "store/hooks";
import { useResponsiveStore } from "store/useResponsiveStore";

import type {
  ArsenalUserData,
  MergeOffer,
  PartId,
  PartTier,
  RigSetup,
  SalvagedMod,
  TraitExtractor,
  TraitImprint,
} from "../../types/arsenal.types";
import { DEFAULT_RIG } from "../../types/arsenal.types";
import type { CardMergeAction } from "../CardActions";
import { BulkDuplicatesDialog } from "../GuitarInventory/BulkDuplicatesDialog";
import { EffectCard } from "../GuitarInventory/EffectCard";
import { EquipTargetDialog } from "../GuitarInventory/EquipTargetDialog";
import type { EquipTarget } from "../GuitarInventory/GuitarCard";
import { GuitarCard } from "../GuitarInventory/GuitarCard";
import { SellConfirmDialog } from "../GuitarInventory/SellConfirmDialog";
import { ListItemDialog } from "../Marketplace/ListItemDialog";
import { ScrapConfirmDialog } from "../Parts/ScrapConfirmDialog";
import { ExtractTraitDialog } from "../Traits/ExtractTraitDialog";
import { InsertTraitDialog } from "../Traits/InsertTraitDialog";
import { TraitItemCard } from "../Traits/TraitItemCard";
import { UseExtractorDialog } from "../Traits/UseExtractorDialog";
import { useBenchDialogStore } from "../Workshop/benchDialogStore";
import { BoardPieceTile } from "./BoardPieceTile";
import { CollectionEmptyResult } from "./CollectionEmptyResult";
import { SalvagedModCard } from "./SalvagedModCard";
import { ScrapPartCard } from "./ScrapPartCard";
import { StashBoard } from "./StashBoard";
import type { StashMenuItem } from "./StashContextMenu";
import { StashContextMenu } from "./StashContextMenu";
import { StashItemDialog } from "./StashItemDialog";
import type { StashPlacement } from "./StashTile";
import { useStashDrag } from "./useStashDrag";

/** Which half of the arsenal an id belongs to. */
type Kind = "guitar" | "effect";

/** A confirm dialog waiting on the player, whatever it is about. */
type Pending = {
  action: "sell" | "list" | "scrap";
  kind: Kind;
  itemId: string;
} | null;

/** A sale of something that is not gear, waiting on the same confirm dialog. */
type ResalePending =
  | { kind: "mod"; mod: SalvagedMod }
  | { kind: "component"; component: OwnedComponent }
  | { kind: "part"; partId: PartId; tier: PartTier; qty: number }
  | { kind: "imprint"; imprint: TraitImprint }
  | { kind: "extractor"; extractor: TraitExtractor }
  | null;

/** A Trait Imprint or the player's extractors, opened or on the way to the market. */
type TraitItemPending =
  | { kind: "imprint"; imprint: TraitImprint }
  | { kind: "extractor"; extractor: TraitExtractor }
  | null;

interface StashInventoryProps {
  data: ArsenalUserData;
  query: string;
  sort: CollectionSort;
  /** The shelf on screen — every shelf is a board of its own. */
  scope: CollectionScope;
  /** The player dragged something while a sort was still driving the board. */
  onManualArrange: () => void;
  /**
   * Draws the collection's toolbar with this shelf's own keys (tidy up, clear
   * duplicates) on its right — one bar above the board instead of a second
   * header row under it.
   */
  renderToolbar: (actions: ReactNode) => ReactNode;
}

const bulkButtonClass =
  `${PRESSABLE} flex h-9 shrink-0 items-center gap-2 rounded-lg bg-red-500/10 px-3 text-xs font-bold text-red-300 transition-colors disabled:opacity-50 hover:bg-red-500/20 border-b-black/30`;

const arrangeButtonClass =
  `${PRESSABLE} flex h-9 shrink-0 items-center gap-2 rounded-lg bg-zinc-800/60 px-3 text-xs font-bold text-zinc-300 transition-colors hover:bg-zinc-700/60 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-arsenal-accent/60 border-b-black/30`;

/**
 * The orders Tidy up can lay the board out in, said as what the player gets
 * rather than as the name of a sort — this writes their arrangement, so it is
 * worth being plain about what is about to happen to it.
 */
const ARRANGE_ORDERS: CollectionSort[] = [
  "equipped",
  "rarity",
  "level",
  "newest",
];

/**
 * One board for the whole arsenal, arranged by hand.
 *
 * Guitars, pedals and salvaged parts used to be three separate walls, each with
 * its own heading and its own grid. They are all just things the player owns, so
 * they hang in one cabinet: parts take a socket, pedals take a socket, guitars
 * take two — and under `Manual` order every one of them can be picked up and
 * dropped somewhere else, which is the only ordering a collector really trusts.
 */
export const StashInventory = ({
  data,
  query,
  sort,
  scope,
  onManualArrange,
  renderToolbar,
}: StashInventoryProps) => {
  const router = useRouter();
  const { mutate: equip, isPending: isEquipping } = useEquipGuitar();
  const { mutate: unequip } = useUnequipGuitar();
  const { mutate: sellGuitar, isPending: isSellingGuitar } = useSellGuitar();
  const { mutate: sellEffect, isPending: isSellingEffect } = useSellEffect();
  const { mutate: sellGuitarsBulk, isPending: isSellingGuitarsBulk } =
    useSellGuitarsBulk();
  const { mutate: sellEffectsBulk, isPending: isSellingEffectsBulk } =
    useSellEffectsBulk();
  const { mutate: scrapGuitarsBulk, isPending: isScrappingGuitarsBulk } =
    useScrapGuitarsBulk();
  const { mutate: scrapEffectsBulk, isPending: isScrappingEffectsBulk } =
    useScrapEffectsBulk();
  const { mutate: listOnMarket, isPending: isListing } = useListItem();
  const { mutate: scrapGuitar, isPending: isScrappingGuitar } =
    useScrapGuitar();
  const { mutate: scrapEffect, isPending: isScrappingEffect } =
    useScrapEffect();
  const { mutate: saveRig } = useUpdateRig();
  const { mutate: savePedalboard, isPending: isRemovingFromBoard } =
    useUpdatePedalboard();
  const { mutate: saveLayout } = useUpdateStashLayout();
  const { mutate: sellMod, isPending: isSellingMod } = useSellSalvagedMod();
  const { mutate: sellPart, isPending: isSellingPart } = useSellPart();
  const { mutate: fusePartsStack, isPending: isFusingPart } = useFuseParts();
  // One duplicate at a time plays the merge scene; the sweep over every
  // duplicate at once just reports what it did, with a toast.
  const mergeScene = useMergeScene();
  const { mutate: mergeBulk, isPending: isMergingBulk } = useMergeDuplicates();
  const shelf = useShelfDeposit(data);
  const currentFame = useAppSelector(selectCurrentUserStats)?.fame || 0;
  // What the bench could do right now: the green hammer mark on sockets and in the menu.
  const { readyIds: benchReadyIds, modTargets } = useBenchReadiness(data);
  const openBench = useBenchDialogStore((state) => state.openBench);
  const playerLvl = usePlayerLvl();
  const isMobile = useResponsiveStore((state) => state.isMobile);
  const labels = useArsenalLabels();
  const { t } = labels;
  const modName = (mod: Pick<SalvagedMod, "kind" | "featureId">) =>
    labels.mod(
      mod.featureId,
      getModDef(mod.kind, mod.featureId)?.label ?? mod.featureId,
    );
  const componentName = (component: OwnedComponent) =>
    t("stash.component_name", {
      name: getComponent(component.defId)?.name ?? t("stash.part"),
      level: component.level,
    });
  /** A trait imprint by its translated trait name. */
  const imprintTitle = (imprint: TraitImprint) => {
    const [trait] = getItemTraits({ traits: [imprintAsTrait(imprint)] });
    return trait ? labels.traitLabel(trait) : imprint.traitId;
  };
  /** What a piece is called on screen; `piece.name` stays English for search. */
  const pieceTitle = (piece: BoardPiece) =>
    piece.kind === "part"
      ? labels.partName(piece.part.tier, piece.part.partId)
      : piece.kind === "mod"
        ? modName(piece.mod)
        : piece.kind === "imprint"
          ? `${t("trait_craft.imprint_name")}: ${imprintTitle(piece.imprint)}`
          : piece.kind === "extractor"
            ? t("trait_craft.extractor_name")
            : piece.name;

  const rig: RigSetup = data.rig ?? DEFAULT_RIG;
  // Stable identity: the pieces and the arrangement are both memoised on it.
  const effectInventory = useMemo(
    () => data.effectInventory ?? [],
    [data.effectInventory],
  );
  const salvagedMods = useMemo(
    () => data.salvagedMods ?? [],
    [data.salvagedMods],
  );
  const traitImprints = useMemo(
    () => data.traitImprints ?? [],
    [data.traitImprints],
  );
  const traitExtractors = useMemo(
    () => data.traitExtractors ?? [],
    [data.traitExtractors],
  );
  // Memoised because "what is in use" is now an ordering input, not just a flag
  // on a card: it feeds the pieces of the whole board.
  const pedalboardItemIds = useMemo(
    () => new Set(rig.pedalboardItems?.map((p) => p.itemId) ?? []),
    [rig.pedalboardItems],
  );
  const inUseGuitarIds = useMemo(
    () => getInUseGuitarIds(data.equippedItemId, rig.guitarSlots),
    [data.equippedItemId, rig.guitarSlots],
  );

  /** The socket the player opened, and the confirm dialog they triggered from it. */
  const [detail, setDetail] = useState<{ kind: Kind; itemId: string } | null>(
    null,
  );
  const [pending, setPending] = useState<Pending>(null);
  /** A merge waiting for the player to accept losing the copy's workshop levels. */
  const [mergeLoss, setMergeLoss] = useState<{
    kind: Kind;
    itemId: string;
    name: string;
    levels: number;
    gain: number;
  } | null>(null);
  /** A salvaged mod the player tapped. Its own sheet — it has no card. */
  const [modDetail, setModDetail] = useState<SalvagedMod | null>(null);
  /** A part stack the player tapped. Parts have no card of their own either. */
  const [partDetail, setPartDetail] = useState<{
    partId: PartId;
    tier: PartTier;
    qty: number;
  } | null>(null);
  /**
   * A sale of stash clutter waiting to be confirmed. Gear confirms through
   * `pending`, which is keyed by inventory id; neither a mod nor a part stack has
   * one, so they carry what they are instead.
   */
  const [resale, setResale] = useState<ResalePending>(null);
  /**
   * A mod on its way to the market. Kept apart from `pending`, which is keyed by
   * an inventory id a mod does not have — the same reason `resale` carries the
   * mod itself rather than an id.
   */
  const [listMod, setListMod] = useState<SalvagedMod | null>(null);
  /** A Builder part on its way to the market — same reasoning as `listMod`. */
  const [listComponent, setListComponent] = useState<OwnedComponent | null>(
    null,
  );
  const { mutate: sellComponent, isPending: isSellingComponent } =
    useSellComponent();
  const { mutate: sellTraitItem, isPending: isSellingTraitItem } =
    useSellTraitItem();
  const { mutate: extractTraitJob, isPending: isExtracting } =
    useExtractTrait();
  const { mutate: insertTraitJob, isPending: isInserting } = useInsertTrait();
  /** An imprint or the extractor stack the player tapped. */
  const [traitDetail, setTraitDetail] = useState<TraitItemPending>(null);
  /** An imprint or an extractor on its way to the market. */
  const [listTrait, setListTrait] = useState<TraitItemPending>(null);
  /** The instrument a trait is about to be pulled out of. */
  const [extractFrom, setExtractFrom] = useState<{
    kind: Kind;
    itemId: string;
    name: string;
  } | null>(null);
  /** The extractor's own picker: every trait it could pull out, on one screen. */
  const [usingExtractor, setUsingExtractor] = useState(false);
  /** "itemId:traitId" of the trait coming out right now. */
  const [extractingKey, setExtractingKey] = useState<string | null>(null);
  /** The imprint whose destination the player is choosing. */
  const [insertImprint, setInsertImprint] = useState<TraitImprint | null>(
    null,
  );
  /** The socket that was right-clicked, and where the menu should hang. */
  const [menu, setMenu] = useState<{
    piece: BoardPiece;
    x: number;
    y: number;
  } | null>(null);
  const [bulk, setBulk] = useState<Kind | null>(null);
  const [equipItemId, setEquipItemId] = useState<string | null>(null);
  /** The arrangement being edited, before it comes back from the server. */
  const [draft, setDraft] = useState<StashLayout | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const guitarOf = (itemId: string) => {
    const item = data.inventory.find((i) => i.id === itemId);
    const guitar = item ? GUITARS_BY_ID.get(item.guitarId) : undefined;
    return item && guitar ? { item, guitar } : null;
  };
  const effectOf = (itemId: string) => {
    const item = effectInventory.find((i) => i.id === itemId);
    const effect = item ? EFFECTS_BY_ID.get(item.effectId) : undefined;
    return item && effect ? { item, effect } : null;
  };
  const rigSlotOf = (itemId: string) => {
    const index = rig.guitarSlots.indexOf(itemId);
    return index >= 0 ? index : null;
  };

  /**
   * What merging one copy would do, and when it cannot, why not.
   *
   * `null` when the model is held only once: with nothing to fold it into, the
   * key would only ever be switched off, so it is not shown at all. The reasons
   * are the ones the server enforces, said before the click instead of after it.
   */
  const mergeStateOf = (
    kind: Kind,
    itemId: string,
  ): {
    offer: MergeOffer | null;
    reason?: string;
    discardsBuild?: number;
  } | null => {
    const state =
      kind === "guitar"
        ? getMergeState(data.inventory, itemId, GUITAR_MERGE, inUseGuitarIds)
        : getMergeState(
            effectInventory,
            itemId,
            EFFECT_MERGE,
            pedalboardItemIds,
          );
    if (!state) return null;
    if (state.offer) {
      return { offer: state.offer, discardsBuild: state.discardsBuild };
    }

    if (state.blocked === "built") {
      return { offer: null, reason: t("stash.reason_merge_built") };
    }
    if (state.blocked === "best") {
      return { offer: null, reason: t("stash.reason_merge_best") };
    }
    // In use: say where to take it out of.
    const slot = rigSlotOf(itemId);
    return {
      offer: null,
      reason:
        kind === "effect"
          ? t("stash.reason_off_board")
          : data.equippedItemId === itemId
            ? t("stash.reason_unequip_profile")
            : slot != null
              ? t("stash.reason_remove_rig", { slot: slot + 1 })
              : undefined,
    };
  };

  /**
   * Plays the scene and sends the merge, for the one copy the player picked. A
   * copy with workshop levels asks first — those levels go with it — and comes
   * back here with `confirmed` once the player agreed.
   */
  const startMerge = (kind: Kind, itemId: string, confirmed = false) => {
    const state = mergeStateOf(kind, itemId);
    const offer = state?.offer;
    const def =
      kind === "guitar"
        ? GUITARS_BY_ID.get(
            data.inventory.find((i) => i.id === itemId)?.guitarId ?? "",
          )
        : EFFECTS_BY_ID.get(
            effectInventory.find((i) => i.id === itemId)?.effectId ?? "",
          );
    if (!offer || !def || mergeScene.isActive) return;
    setDetail(null);
    const discardsBuild = state.discardsBuild ?? 0;
    if (discardsBuild > 0 && !confirmed) {
      setMergeLoss({
        kind,
        itemId,
        name: def.name,
        levels: discardsBuild,
        gain: offer.gain,
      });
      return;
    }
    mergeScene.start({
      kind,
      itemId,
      def,
      offer,
      discardBuilds: discardsBuild > 0,
    });
  };

  /** The merge key of one item's card, or nothing when there is no copy to fold it into. */
  const mergeActionOf = (
    kind: Kind,
    itemId: string,
  ): CardMergeAction | undefined => {
    const state = mergeStateOf(kind, itemId);
    if (!state) return undefined;
    return {
      gain: state.offer?.gain ?? 0,
      disabled: !state.offer || mergeScene.isActive,
      reason: state.reason,
      onClick: () => startMerge(kind, itemId),
    };
  };

  const guitarDuplicates = useMemo(
    () =>
      getGuitarDuplicates(data.inventory, {
        equippedItemId: data.equippedItemId,
        rigSlots: rig.guitarSlots,
      }),
    [data.inventory, data.equippedItemId, rig.guitarSlots],
  );
  const effectDuplicates = useMemo(
    () => getEffectDuplicates(effectInventory, pedalboardItemIds),
    [effectInventory, pedalboardItemIds],
  );
  // What folding every duplicate would do, worked out the way the server will.
  // Copies that carry workshop levels, or traits to choose from, are skipped
  // there, so the figure the dialog quotes is the one that will actually be paid.
  const guitarMergePlan = useMemo(
    () => planMerge(data.inventory, guitarDuplicates.ids, GUITAR_MERGE),
    [data.inventory, guitarDuplicates.ids],
  );
  const effectMergePlan = useMemo(
    () => planMerge(effectInventory, effectDuplicates.ids, EFFECT_MERGE),
    [effectInventory, effectDuplicates.ids],
  );

  const manual = sort === "manual";

  // One shelf of what the player owns, as pieces. Under a sort the board is a
  // listing and only shows what passes the search; arranged by hand it is a
  // place, so the search dims rather than reshuffles — a stash you have to
  // re-learn after every search is not worth arranging.
  //
  // Takes the order and the shelf it should build rather than reading them off
  // the props, because Tidy up asks for an order the board is not showing, and
  // the per-shelf layout needs every shelf at once.
  const buildPieces = useCallback(
    (
      order: CollectionSort,
      search: string,
      shelfId: CollectionScope,
    ): BoardPiece[] => {
      const byHand = order === "manual";
      const keep = (piece: BoardPiece) =>
        byHand || matchesQuery(piece.name, search);

      // Rescued mods hang next to the scrap they came out with: both are loose
      // parts waiting for a bench. Mods lead — they are the rarer of the two.
      if (shelfId === "parts") {
        const parts = partPieces(data.parts ?? []).filter(keep);
        const mods = modPieces(salvagedMods).filter(keep);
        // Trait items lead: they are rarer than either.
        const traitItems = [
          ...extractorPieces(traitExtractors),
          ...imprintPieces(traitImprints),
        ].filter(keep);
        return byHand
          ? [...parts, ...mods, ...traitItems]
          : [...traitItems, ...mods, ...parts];
      }

      // Guitar Builder parts are owned copies like mods — one socket each,
      // gone from the board once a build uses them.
      if (shelfId === "builder")
        return componentPieces(data.components ?? []).filter(keep);

      // Hand-arranged: the saved layout decides where everything hangs, so the
      // order the pieces are listed in only settles what was never placed.
      if (shelfId === "guitars" && byHand) return data.inventory.map(guitarPiece);
      if (shelfId === "pedals" && byHand) return effectInventory.map(pedalPiece);

      if (shelfId === "guitars")
        return filterAndSortEntries(
          getGuitarEntries(data.inventory, inUseGuitarIds).map((entry) => ({
            ...entry,
            item: guitarPiece(entry.item),
          })),
          search,
          order,
        );
      return filterAndSortEntries(
        getEffectEntries(effectInventory, pedalboardItemIds).map((entry) => ({
          ...entry,
          item: pedalPiece(entry.item),
        })),
        search,
        order,
      );
    },
    [
      data.inventory,
      data.parts,
      data.components,
      effectInventory,
      inUseGuitarIds,
      pedalboardItemIds,
      salvagedMods,
      traitImprints,
      traitExtractors,
    ],
  );

  const pieces = useMemo(
    () => buildPieces(sort, query, scope),
    [buildPieces, sort, query, scope],
  );

  // Every shelf counts its own cells, so a layout saved back when everything
  // hung on one board is folded into one per shelf before it is drawn. The
  // fold is only written back with the player's next drop or tidy-up.
  const savedLayout = useMemo(
    () =>
      toTabbedLayout(
        data.stashLayout ?? {},
        COLLECTION_SCOPES.map((id) => buildPieces("manual", "", id)),
      ),
    [data.stashLayout, buildPieces],
  );
  /** Every shelf's positions, with whatever the player just changed on top. */
  const baseLayout = draft ?? savedLayout;

  // Hand-arranged positions are only honoured under Manual order; every other
  // order flows the pieces from the top-left in the order the toolbar chose.
  const { layout, rows } = useMemo(
    () => resolveLayout(pieces, manual ? baseLayout : {}),
    [pieces, manual, baseLayout],
  );

  /** Writes this shelf's positions back into the whole map and saves it. */
  const commitShelf = (shelfLayout: StashLayout) => {
    const next = { ...baseLayout, ...shelfLayout };
    setDraft(next);
    saveLayout(next);
  };

  /**
   * Sort the arrangement itself, rather than looking at the shelf through a
   * sort.
   *
   * The toolbar's orders are a way of *looking* at the board and leave the
   * saved positions alone — the point of arranging a stash by hand is that
   * nothing moves behind your back. But a board that has been lived in gets
   * messy, and re-dragging sixty sockets to fix it is not a hobby. This lays the
   * whole shelf out in a chosen order and writes that down as the player's own
   * arrangement, which they can then keep pulling apart by hand.
   */
  // Counted off the shelf rather than off what is on the board, so a search
  // that narrows the view down to one socket doesn't take the button away —
  // it arranges the whole shelf either way.
  const canArrange = buildPieces("manual", "", scope).length > 1;

  const arrangeBy = (order: CollectionSort) => {
    // The whole shelf, not just what the search is showing: a tidy-up that
    // only placed the results would bury the rest underneath.
    commitShelf(resolveLayout(buildPieces(order, "", scope), {}).layout);
    // It is a hand-made arrangement now, made by machine — so the board goes
    // back to Manual and the next drag is an edit, not a takeover.
    onManualArrange();
  };

  const { ghost, drop, dragHandlers, consumeClick } = useStashDrag({
    pieces,
    layout,
    rows,
    gridRef,
    // A draggable socket has to swallow touch gestures to work at all, which
    // would cost the player the ability to scroll the board on a phone. So on
    // touch the pieces only come loose once Manual order is chosen deliberately.
    enabled: manual || !isMobile,
    onMove: commitShelf,
    // The first drag under a sort freezes what is on screen and hands the board
    // over to the player, so the piece doesn't snap back the moment it lands.
    onTakeOver: () => {
      if (manual) return;
      setDraft({ ...baseLayout, ...layout });
      onManualArrange();
    },
  });

  const closeDetail = () => setDetail(null);
  /** Builder parts have no sheet of their own — they're used on the bench. */
  const openBuilder = () =>
    router.replace({ query: { ...router.query, tab: "builder" } }, undefined, {
      shallow: true,
    });
  /** Hangs the stash menu off the cursor, or off the socket for a keypress. */
  const showMenuAt = (
    piece: BoardPiece,
    event: ReactMouseEvent<HTMLElement>,
  ) => {
    // A keyboard press has no cursor (detail 0, coordinates 0:0).
    if (event.detail === 0) {
      const rect = event.currentTarget.getBoundingClientRect();
      setMenu({ piece, x: rect.left, y: rect.bottom });
      return;
    }
    setMenu({ piece, x: event.clientX, y: event.clientY });
  };
  /** A socket opened from the board — every kind has somewhere to open into. */
  const openPiece = (
    piece: BoardPiece,
    event: ReactMouseEvent<HTMLElement>,
  ) => {
    if (consumeClick()) return;
    if (piece.kind === "guitar" || piece.kind === "effect") {
      setDetail({ kind: piece.kind, itemId: piece.id });
    } else if (piece.kind === "mod") {
      setModDetail(piece.mod);
    } else if (piece.kind === "imprint") {
      // A tap goes straight to what an imprint is for: choosing where it goes.
      setInsertImprint(piece.imprint);
    } else if (piece.kind === "extractor") {
      // …and an extractor straight to the traits it can pull out.
      setUsingExtractor(true);
    } else if (piece.kind === "component") {
      // A Builder part has no sheet, and jumping tabs on a tap read as "you
      // can't do anything with this". Its menu says what can be done instead.
      showMenuAt(piece, event);
    } else {
      setPartDetail(piece.part);
    }
  };
  /** Opening a confirm dialog always closes the sheet it was triggered from. */
  const open = (
    action: "sell" | "list" | "scrap",
    kind: Kind,
    itemId: string,
  ) => {
    closeDetail();
    setPending({ action, kind, itemId });
  };
  /** Same for the guild stash, which confirms in a dialog of its own. */
  const askShelf = (kind: Kind, itemId: string) => {
    closeDetail();
    shelf.ask(kind, itemId);
  };

  const handleEquipTo = (itemId: string, target: EquipTarget) => {
    const found = guitarOf(itemId);
    if (!found) return;
    if (target === "profile") {
      equip({
        guitarId: found.item.guitarId,
        itemId: found.item.id,
        year: found.item.year,
        country: found.item.country,
      });
      return;
    }
    // A guitar can occupy only one slot — clear it from any other first.
    const slots = rig.guitarSlots.map((id) =>
      id === itemId ? null : id,
    ) as RigSetup["guitarSlots"];
    slots[target] = itemId;
    saveRig({ rig: { ...rig, guitarSlots: slots } });
  };

  const handleRemoveFrom = (itemId: string, target: EquipTarget) => {
    if (target === "profile") {
      unequip();
      return;
    }
    const slots = [...rig.guitarSlots] as RigSetup["guitarSlots"];
    if (slots[target] === itemId) slots[target] = null;
    saveRig({ rig: { ...rig, guitarSlots: slots } });
  };

  const handleRemoveFromBoard = (itemId: string) => {
    closeDetail();
    savePedalboard({
      items: (rig.pedalboardItems ?? []).filter((p) => p.itemId !== itemId),
      // The pedal is off the board, so its DC cable comes out with it.
      power: (rig.power ?? []).filter((link) => link.itemId !== itemId),
    });
  };

  const confirmSell = () => {
    if (!pending) return;
    const done = { onSuccess: () => setPending(null) };
    if (pending.kind === "guitar") sellGuitar(pending.itemId, done);
    else sellEffect(pending.itemId, done);
  };

  const confirmScrap = () => {
    if (!pending) return;
    const done = { onSuccess: () => setPending(null) };
    if (pending.kind === "guitar") scrapGuitar(pending.itemId, done);
    else scrapEffect(pending.itemId, done);
  };

  const confirmList = (price: number) => {
    if (!pending) return;
    listOnMarket(
      { itemType: pending.kind, inventoryItemId: pending.itemId, price },
      { onSuccess: () => setPending(null) },
    );
  };

  const confirmBulkSell = () => {
    const done = { onSuccess: () => setBulk(null) };
    if (bulk === "guitar") sellGuitarsBulk(guitarDuplicates.ids, done);
    if (bulk === "effect") sellEffectsBulk(effectDuplicates.ids, done);
  };

  const confirmBulkMerge = () => {
    const done = { onSuccess: () => setBulk(null) };
    if (bulk === "guitar") {
      mergeBulk({ kind: "guitar", itemIds: guitarDuplicates.ids }, done);
    }
    if (bulk === "effect") {
      mergeBulk({ kind: "effect", itemIds: effectDuplicates.ids }, done);
    }
  };

  const confirmBulkScrap = () => {
    const done = { onSuccess: () => setBulk(null) };
    if (bulk === "guitar") scrapGuitarsBulk(guitarDuplicates.ids, done);
    if (bulk === "effect") scrapEffectsBulk(effectDuplicates.ids, done);
  };

  const isSelling = isSellingGuitar || isSellingEffect;
  const isScrapping = isScrappingGuitar || isScrappingEffect;
  /** Under Manual order the search greys a piece out instead of removing it. */
  const isDimmed = (piece: BoardPiece) =>
    manual && !matchesQuery(piece.name, query);

  /**
   * What the right-click menu offers for one piece.
   *
   * The same actions its card carries, under the same locks: a guitar on the
   * profile cannot be sold from here either. Blocked entries stay in the list
   * rather than vanishing — "why can this not be scrapped" is a question the
   * menu should answer, and a missing row answers nothing.
   */
  /** "Extract trait…" for an instrument that carries one — locked without an extractor. */
  const extractEntry = (
    kind: Kind,
    itemId: string,
    name: string,
    traitCount: number,
  ): StashMenuItem[] =>
    traitCount > 0
      ? [
          {
            id: "extract",
            label: t("trait_craft.menu_extract", {
              count: traitExtractors.length,
            }),
            icon: Syringe,
            disabled: traitExtractors.length === 0 || isExtracting,
            reason:
              traitExtractors.length === 0
                ? t("trait_craft.need_extractor")
                : undefined,
            onSelect: () => setExtractFrom({ kind, itemId, name }),
          },
        ]
      : [];

  const menuItemsFor = (piece: BoardPiece): StashMenuItem[] => {
    if (piece.kind === "guitar") {
      const equipped = data.equippedItemId === piece.id;
      const slot = rigSlotOf(piece.id);
      const inUse = equipped || slot != null;
      const reason = equipped
        ? t("stash.reason_unequip_profile")
        : slot != null
          ? t("stash.reason_remove_rig", { slot: slot + 1 })
          : undefined;
      // The equip cap, said in the row that would trip it rather than in a
      // toast after the click. A copy already in use is grandfathered in.
      const lockedLvl = rarityLockLvl(
        guitarEquipRarity(piece.item),
        playerLvl,
        inUse,
      );

      return [
        {
          id: "details",
          label: t("stash.menu.details"),
          icon: Info,
          onSelect: () => setDetail({ kind: "guitar", itemId: piece.id }),
        },
        {
          id: "workshop",
          label: t("stash.menu.workshop"),
          icon: Hammer,
          onSelect: () => openBench(piece.id),
        },
        ...extractEntry("guitar", piece.id, piece.name, piece.item.traits?.length ?? 0),
        {
          id: "equip",
          label: t("stash.menu.equip"),
          icon: Guitar,
          disabled: isEquipping || lockedLvl != null,
          reason: lockedLvl != null ? rarityLockLabel(lockedLvl, t) : undefined,
          onSelect: () => setEquipItemId(piece.id),
        },
        ...(equipped
          ? [
              {
                id: "unequip",
                label: t("stash.menu.unequip_profile"),
                icon: Unplug,
                onSelect: () => handleRemoveFrom(piece.id, "profile"),
              },
            ]
          : []),
        ...(slot != null
          ? [
              {
                id: "unrig",
                label: t("stash.menu.take_out_rig", { slot: slot + 1 }),
                icon: Unplug,
                onSelect: () => handleRemoveFrom(piece.id, slot as EquipTarget),
              },
            ]
          : []),
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing || inUse,
          reason,
          onSelect: () => open("list", "guitar", piece.id),
        },
        ...(shelf.inGuild
          ? [
              {
                id: "guild",
                label: t("stash.menu.guild_stash"),
                icon: Boxes,
                disabled: shelf.isDepositing || inUse,
                reason,
                onSelect: () => askShelf("guitar", piece.id),
              },
            ]
          : []),
        ...(() => {
          const merge = mergeStateOf("guitar", piece.id);
          if (!merge) return [];
          return [
            {
              id: "merge",
              label: merge.offer
                ? t("stash.menu.merge", { gain: merge.offer.gain })
                : t("stash.menu.merge_plain"),
              icon: Merge,
              disabled: !merge.offer || mergeScene.isActive,
              reason: merge.reason,
              onSelect: () => startMerge("guitar", piece.id),
            },
          ];
        })(),
        {
          id: "scrap",
          label: t("stash.menu.scrap"),
          icon: Wrench,
          danger: true,
          disabled: isScrappingGuitar || inUse,
          reason,
          onSelect: () => open("scrap", "guitar", piece.id),
        },
        {
          id: "sell",
          label: t("common.sell"),
          icon: Trash2,
          danger: true,
          disabled: isSellingGuitar || equipped,
          reason: equipped ? t("stash.reason_unequip_profile") : undefined,
          onSelect: () => open("sell", "guitar", piece.id),
        },
      ];
    }

    if (piece.kind === "effect") {
      const onBoard = pedalboardItemIds.has(piece.id);
      const reason = onBoard ? t("stash.reason_off_board") : undefined;

      return [
        {
          id: "details",
          label: t("stash.menu.details"),
          icon: Info,
          onSelect: () => setDetail({ kind: "effect", itemId: piece.id }),
        },
        {
          id: "workshop",
          label: t("stash.menu.workshop"),
          icon: Hammer,
          onSelect: () => openBench(piece.id),
        },
        ...extractEntry("effect", piece.id, piece.name, piece.item.traits?.length ?? 0),
        ...(onBoard
          ? [
              {
                id: "unboard",
                label: t("stash.menu.remove_from_board"),
                icon: Unplug,
                disabled: isRemovingFromBoard,
                onSelect: () => handleRemoveFromBoard(piece.id),
              },
            ]
          : []),
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing || onBoard,
          reason,
          onSelect: () => open("list", "effect", piece.id),
        },
        ...(shelf.inGuild
          ? [
              {
                id: "guild",
                label: t("stash.menu.guild_stash"),
                icon: Boxes,
                disabled: shelf.isDepositing || onBoard,
                reason,
                onSelect: () => askShelf("effect", piece.id),
              },
            ]
          : []),
        ...(() => {
          const merge = mergeStateOf("effect", piece.id);
          if (!merge) return [];
          return [
            {
              id: "merge",
              label: merge.offer
                ? t("stash.menu.merge", { gain: merge.offer.gain })
                : t("stash.menu.merge_plain"),
              icon: Merge,
              disabled: !merge.offer || mergeScene.isActive,
              reason: merge.reason,
              onSelect: () => startMerge("effect", piece.id),
            },
          ];
        })(),
        {
          id: "scrap",
          label: t("stash.menu.scrap"),
          icon: Wrench,
          danger: true,
          disabled: isScrappingEffect || onBoard,
          reason,
          onSelect: () => open("scrap", "effect", piece.id),
        },
        {
          id: "sell",
          label: t("common.sell"),
          icon: Trash2,
          danger: true,
          disabled: isSellingEffect || onBoard,
          reason,
          onSelect: () => open("sell", "effect", piece.id),
        },
      ];
    }

    if (piece.kind === "mod") {
      // Where the mod could go right now, if anywhere — a free slot that takes it.
      const target = modTargets.get(piece.mod.id);
      return [
        ...(target
          ? [
              {
                id: "install",
                label: t("stash.menu.install_on", { name: target.name }),
                icon: Hammer,
                onSelect: () => openBench(target.id, piece.mod.featureId),
              },
            ]
          : []),
        {
          id: "details",
          label: t("stash.menu.details"),
          icon: Info,
          onSelect: () => setModDetail(piece.mod),
        },
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing,
          onSelect: () => setListMod(piece.mod),
        },
        {
          id: "sell",
          label: t("common.sell"),
          icon: Trash2,
          danger: true,
          disabled: isSellingMod,
          onSelect: () => setResale({ kind: "mod", mod: piece.mod }),
        },
      ];
    }

    if (piece.kind === "imprint")
      return [
        {
          id: "insert",
          label: t("trait_craft.insert_into"),
          icon: Syringe,
          onSelect: () => setInsertImprint(piece.imprint),
        },
        {
          id: "details",
          label: t("stash.menu.details"),
          icon: Info,
          onSelect: () =>
            setTraitDetail({ kind: "imprint", imprint: piece.imprint }),
        },
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing,
          onSelect: () =>
            setListTrait({ kind: "imprint", imprint: piece.imprint }),
        },
        {
          id: "sell",
          label: t("stash.menu.sell_for", {
            fame: getImprintResaleValue(piece.imprint),
          }),
          icon: Trash2,
          danger: true,
          disabled: isSellingTraitItem,
          onSelect: () => setResale({ kind: "imprint", imprint: piece.imprint }),
        },
      ];

    if (piece.kind === "extractor")
      return [
        {
          id: "use",
          label: t("trait_craft.use"),
          icon: Syringe,
          onSelect: () => setUsingExtractor(true),
        },
        {
          id: "details",
          label: t("stash.menu.details"),
          icon: Info,
          onSelect: () =>
            setTraitDetail({ kind: "extractor", extractor: piece.extractors[0] }),
        },
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing,
          onSelect: () =>
            setListTrait({ kind: "extractor", extractor: piece.extractors[0] }),
        },
        {
          id: "sell",
          label: t("stash.menu.sell_for", { fame: EXTRACTOR_RESALE_FAME }),
          icon: Trash2,
          danger: true,
          disabled: isSellingTraitItem,
          onSelect: () =>
            setResale({ kind: "extractor", extractor: piece.extractors[0] }),
        },
      ];

    if (piece.kind === "component")
      return [
        {
          id: "builder",
          label: t("opening.open_in_builder"),
          icon: Wrench,
          onSelect: openBuilder,
        },
        {
          id: "list",
          label: t("stash.menu.market"),
          icon: Store,
          disabled: isListing,
          onSelect: () => setListComponent(piece.component),
        },
        {
          id: "sell",
          label: t("stash.menu.sell_for", {
            fame: getComponentResaleValue(piece.component),
          }),
          icon: Trash2,
          danger: true,
          disabled: isSellingComponent,
          onSelect: () =>
            setResale({ kind: "component", component: piece.component }),
        },
      ];

    // A part stack sells whole from here; splitting one off is what its sheet
    // is for, and the menu is the shortcut, not the second way of doing it.
    return [
      {
        id: "details",
        label: t("stash.menu.details"),
        icon: Info,
        onSelect: () => setPartDetail(piece.part),
      },
      {
        id: "sell",
        label: t("stash.menu.sell_all", { qty: piece.part.qty }),
        icon: Trash2,
        danger: true,
        disabled: isSellingPart,
        onSelect: () =>
          setResale({
            kind: "part",
            partId: piece.part.partId,
            tier: piece.part.tier,
            qty: piece.part.qty,
          }),
      },
    ];
  };

  const openMenu =
    (piece: BoardPiece) => (event: ReactMouseEvent<HTMLElement>) => {
      // The browser's own menu has nothing to say about a socket.
      event.preventDefault();
      showMenuAt(piece, event);
    };

  const renderPiece = (piece: BoardPiece, carried = false) => {
    const placement: StashPlacement = carried
      ? { column: 0, row: 0 }
      : {
          column: columnOf(layout[piece.id]),
          row: rowOf(layout[piece.id]),
          dragging: ghost?.id === piece.id,
          dimmed: isDimmed(piece),
          dragHandlers: dragHandlers(piece),
          onContextMenu: openMenu(piece),
        };

    return (
      <BoardPieceTile
        key={piece.id}
        {...placement}
        piece={piece}
        isEquipped={data.equippedItemId === piece.id}
        rigSlot={rigSlotOf(piece.id)}
        isOnPedalboard={pedalboardItemIds.has(piece.id)}
        ready={
          piece.kind === "mod"
            ? modTargets.has(piece.mod.id)
            : benchReadyIds.has(piece.id)
        }
        fame={currentFame}
        onClick={(event) => openPiece(piece, event)}
      />
    );
  };

  const carried = ghost ? pieces.find((p) => p.id === ghost.id) : undefined;

  return (
    <div className='flex flex-col gap-5'>
      {renderToolbar(
        <>
          {/* Only under Manual: under a sort the board is already in order,
              and re-laying an arrangement is the one thing this key does. */}
          {manual && canArrange && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={arrangeButtonClass}
                title={t("stash.tidy_hint")}>
                <ArrowDownWideNarrow size={14} />
                {t("stash.tidy_up")}
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end'>
                {ARRANGE_ORDERS.map((order) => (
                  <DropdownMenuItem
                    key={order}
                    onSelect={() => arrangeBy(order)}
                    className='cursor-pointer rounded px-3 py-2 text-xs font-semibold text-zinc-300 focus:bg-zinc-800 focus:text-white'>
                    {t(`stash.arrange.${order}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {scope === "guitars" && guitarDuplicates.ids.length > 0 && (
            <button
              onClick={() => setBulk("guitar")}
              disabled={isSellingGuitarsBulk || isScrappingGuitarsBulk}
              className={bulkButtonClass}
              title={t("stash.dupes_guitars_hint")}>
              <Layers size={14} />
              {t("collection.clear_dupes", {
                count: guitarDuplicates.ids.length,
              })}
            </button>
          )}
          {scope === "pedals" && effectDuplicates.ids.length > 0 && (
            <button
              onClick={() => setBulk("effect")}
              disabled={isSellingEffectsBulk || isScrappingEffectsBulk}
              className={bulkButtonClass}
              title={t("stash.dupes_pedals_hint")}>
              <Layers size={14} />
              {t("collection.clear_dupes", {
                count: effectDuplicates.ids.length,
              })}
            </button>
          )}
        </>,
      )}

      {pieces.length === 0 ? (
        <CollectionEmptyResult query={query} />
      ) : (
        <StashBoard
          rows={rows}
          gridRef={gridRef}
          drop={drop}
          label={t("stash.board_label")}>
          {pieces.map((piece) => renderPiece(piece))}
        </StashBoard>
      )}

      {/* The carried piece, drawn at the size of the socket it came from. */}
      {ghost &&
        carried &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            aria-hidden
            className='pointer-events-none fixed z-[60] opacity-90'
            style={{
              left: ghost.x,
              top: ghost.y,
              width: ghost.width,
              height: ghost.height,
              filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.75))",
            }}>
            {renderPiece(carried, true)}
          </div>,
          document.body,
        )}

      {/* Right-click: the same actions, without opening the card first. */}
      <StashContextMenu
        anchor={menu}
        title={menu ? pieceTitle(menu.piece) : ""}
        items={menu ? menuItemsFor(menu.piece) : []}
        onClose={() => setMenu(null)}
      />

      {/* A socket opens the item's own card, actions and all. */}
      {(() => {
        if (!detail) return null;
        if (detail.kind === "guitar") {
          const found = guitarOf(detail.itemId);
          if (!found) return null;
          const { item, guitar } = found;
          return (
            <StashItemDialog
              isOpen
              onClose={closeDetail}
              title={`${guitar.brand} ${guitar.name}`}>
              <GuitarCard
                item={item}
                isEquipped={data.equippedItemId === item.id}
                rigSlot={rigSlotOf(item.id)}
                onEquipClick={() => {
                  closeDetail();
                  setEquipItemId(item.id);
                }}
                isEquipping={isEquipping}
                onSellClick={(itemId) => open("sell", "guitar", itemId)}
                isSelling={isSellingGuitar}
                onListClick={(itemId) => open("list", "guitar", itemId)}
                isListing={isListing}
                onScrapClick={(itemId) => open("scrap", "guitar", itemId)}
                isScrapping={isScrappingGuitar}
                merge={mergeActionOf("guitar", item.id)}
                onStashClick={
                  shelf.inGuild
                    ? (itemId) => askShelf("guitar", itemId)
                    : undefined
                }
                isStashing={shelf.isDepositing}
                onWorkshopClick={() => {
                  closeDetail();
                  openBench(item.id);
                }}
                workshopReady={benchReadyIds.has(item.id)}
              />
            </StashItemDialog>
          );
        }
        const found = effectOf(detail.itemId);
        if (!found) return null;
        const { item, effect } = found;
        return (
          <StashItemDialog
            isOpen
            onClose={closeDetail}
            title={`${effect.brand} ${effect.name}`}>
            <EffectCard
              item={item}
              isOnPedalboard={pedalboardItemIds.has(item.id)}
              onSellClick={(itemId) => open("sell", "effect", itemId)}
              isSelling={isSellingEffect}
              onListClick={(itemId) => open("list", "effect", itemId)}
              isListing={isListing}
              onScrapClick={(itemId) => open("scrap", "effect", itemId)}
              isScrapping={isScrappingEffect}
              merge={mergeActionOf("effect", item.id)}
              onStashClick={
                shelf.inGuild
                  ? (itemId) => askShelf("effect", itemId)
                  : undefined
              }
              isStashing={shelf.isDepositing}
              onRemoveFromBoard={handleRemoveFromBoard}
              isRemovingFromBoard={isRemovingFromBoard}
              onWorkshopClick={() => {
                closeDetail();
                openBench(item.id);
              }}
              workshopReady={benchReadyIds.has(item.id)}
            />
          </StashItemDialog>
        );
      })()}

      <ShelfDepositDialog {...shelf.dialog} />

      {/* A rescued mod has no card anywhere else — this is the only place it
          explains itself. */}
      <StashItemDialog
        isOpen={modDetail !== null}
        onClose={() => setModDetail(null)}
        title={modDetail ? modName(modDetail) : ""}>
        {modDetail && (
          <SalvagedModCard
            mod={modDetail}
            onSellClick={() => {
              setModDetail(null);
              setResale({ kind: "mod", mod: modDetail });
            }}
            isSelling={isSellingMod}
            onListClick={() => {
              setModDetail(null);
              setListMod(modDetail);
            }}
            isListing={isListing}
            install={(() => {
              const target = modTargets.get(modDetail.id);
              if (!target) return undefined;
              return {
                targetName: target.name,
                onClick: () => {
                  setModDetail(null);
                  openBench(target.id, modDetail.featureId);
                },
              };
            })()}
          />
        )}
      </StashItemDialog>

      {/* Same for a stack of parts: a currency the player can cash out. */}
      <StashItemDialog
        isOpen={partDetail !== null}
        wide
        onClose={() => setPartDetail(null)}
        title={
          partDetail ? labels.partName(partDetail.tier, partDetail.partId) : ""
        }>
        {partDetail && (
          <ScrapPartCard
            partId={partDetail.partId}
            tier={partDetail.tier}
            qty={partDetail.qty}
            onSellClick={(qty) => {
              setPartDetail(null);
              setResale({
                kind: "part",
                partId: partDetail.partId,
                tier: partDetail.tier,
                qty,
              });
            }}
            isSelling={isSellingPart}
            onFuseClick={(crafts) => {
              setPartDetail(null);
              fusePartsStack({
                partId: partDetail.partId,
                tier: partDetail.tier,
                crafts,
              });
            }}
            isFusing={isFusingPart}
            fame={currentFame}
          />
        )}
      </StashItemDialog>

      {/* Mods and parts confirm the same way gear does — a sale is a sale. */}
      {resale && (
        <SellConfirmDialog
          isOpen
          itemType={
            resale.kind === "mod"
              ? "Mod"
              : resale.kind === "component"
                ? "Part"
                : resale.kind === "imprint"
                  ? "Imprint"
                  : resale.kind === "extractor"
                    ? "Extractor"
                    : "Parts"
          }
          itemName={
            resale.kind === "mod"
              ? `${modName(resale.mod)} +${resale.mod.points}`
              : resale.kind === "component"
                ? componentName(resale.component)
                : resale.kind === "imprint"
                  ? `${t("trait_craft.imprint_name")}: ${imprintTitle(resale.imprint)}`
                  : resale.kind === "extractor"
                    ? t("trait_craft.extractor_name")
                    : `${labels.partName(resale.tier, resale.partId)} ×${resale.qty}`
          }
          fameReward={
            resale.kind === "mod"
              ? getModResaleValue(
                  resale.mod.kind,
                  resale.mod.featureId,
                  resale.mod.points,
                )
              : resale.kind === "component"
                ? getComponentResaleValue(resale.component)
                : resale.kind === "imprint"
                  ? getImprintResaleValue(resale.imprint)
                  : resale.kind === "extractor"
                    ? EXTRACTOR_RESALE_FAME
                    : getPartResaleValue(resale.partId, resale.tier, resale.qty)
          }
          onConfirm={() => {
            if (resale.kind === "component") {
              sellComponent(resale.component.uid, {
                onSuccess: () => setResale(null),
              });
              return;
            }
            if (resale.kind === "mod") {
              sellMod(resale.mod.id, { onSuccess: () => setResale(null) });
              return;
            }
            if (resale.kind === "imprint" || resale.kind === "extractor") {
              sellTraitItem(
                {
                  itemType: resale.kind,
                  id:
                    resale.kind === "imprint"
                      ? resale.imprint.id
                      : resale.extractor.id,
                },
                { onSuccess: () => setResale(null) },
              );
              return;
            }
            sellPart(
              { partId: resale.partId, tier: resale.tier, qty: resale.qty },
              { onSuccess: () => setResale(null) },
            );
          }}
          onCancel={() => setResale(null)}
          isLoading={
            isSellingMod ||
            isSellingPart ||
            isSellingComponent ||
            isSellingTraitItem
          }
        />
      )}

      {/*
        A mod goes to the market through the same dialog gear does. The floor is
        the bin price, which for a component nobody can build is well under what
        it is worth — so this is the one listing where the asking price is the
        whole point rather than a formality.
      */}
      {listComponent && (
        <ListItemDialog
          isOpen
          itemType='Part'
          itemName={componentName(listComponent)}
          minPrice={getComponentResaleValue(listComponent)}
          currentFame={currentFame}
          onConfirm={(price) =>
            listOnMarket(
              {
                itemType: "component",
                inventoryItemId: listComponent.uid,
                price,
              },
              { onSuccess: () => setListComponent(null) },
            )
          }
          onCancel={() => setListComponent(null)}
          isLoading={isListing}
        />
      )}

      {/* Trait items explain themselves here, the way a rescued mod does. */}
      <StashItemDialog
        isOpen={traitDetail !== null}
        onClose={() => setTraitDetail(null)}
        title={
          traitDetail?.kind === "imprint"
            ? t("trait_craft.imprint_name")
            : t("trait_craft.extractor_name")
        }>
        {traitDetail && (
          <TraitItemCard
            item={
              traitDetail.kind === "imprint"
                ? traitDetail
                : {
                    kind: "extractor",
                    extractor: traitDetail.extractor,
                    owned: traitExtractors.length,
                  }
            }
            onInsertClick={
              traitDetail.kind === "imprint"
                ? () => {
                    setTraitDetail(null);
                    setInsertImprint(traitDetail.imprint);
                  }
                : undefined
            }
            onUseClick={
              traitDetail.kind === "extractor"
                ? () => {
                    setTraitDetail(null);
                    setUsingExtractor(true);
                  }
                : undefined
            }
            onListClick={() => {
              setTraitDetail(null);
              setListTrait(traitDetail);
            }}
            isListing={isListing}
            onSellClick={() => {
              setTraitDetail(null);
              setResale(traitDetail);
            }}
            isSelling={isSellingTraitItem}
          />
        )}
      </StashItemDialog>

      {listTrait && (
        <ListItemDialog
          isOpen
          itemType={listTrait.kind === "imprint" ? "Imprint" : "Extractor"}
          itemName={
            listTrait.kind === "imprint"
              ? `${imprintTitle(listTrait.imprint)} +${listTrait.imprint.value}`
              : t("trait_craft.extractor_name")
          }
          minPrice={
            listTrait.kind === "imprint"
              ? getImprintResaleValue(listTrait.imprint)
              : EXTRACTOR_RESALE_FAME
          }
          currentFame={currentFame}
          onConfirm={(price) =>
            listOnMarket(
              {
                itemType: listTrait.kind,
                inventoryItemId:
                  listTrait.kind === "imprint"
                    ? listTrait.imprint.id
                    : listTrait.extractor.id,
                price,
              },
              { onSuccess: () => setListTrait(null) },
            )
          }
          onCancel={() => setListTrait(null)}
          isLoading={isListing}
        />
      )}

      {extractFrom &&
        (() => {
          const item =
            extractFrom.kind === "guitar"
              ? data.inventory.find((entry) => entry.id === extractFrom.itemId)
              : effectInventory.find((entry) => entry.id === extractFrom.itemId);
          if (!item) return null;
          return (
            <ExtractTraitDialog
              isOpen
              itemName={extractFrom.name}
              traits={getItemTraits(item)}
              extractors={traitExtractors.length}
              onConfirm={(traitId) =>
                extractTraitJob(
                  { itemId: extractFrom.itemId, kind: extractFrom.kind, traitId },
                  {
                    onSuccess: (result) => {
                      setExtractFrom(null);
                      setTraitDetail({ kind: "imprint", imprint: result.imprint });
                    },
                  },
                )
              }
              onCancel={() => setExtractFrom(null)}
              isLoading={isExtracting}
            />
          );
        })()}

      {usingExtractor && (
        <UseExtractorDialog
          isOpen
          inventory={data.inventory}
          effectInventory={effectInventory}
          extractors={traitExtractors.length}
          pendingTraitKey={extractingKey}
          onExtract={(input) => {
            setExtractingKey(`${input.itemId}:${input.traitId}`);
            extractTraitJob(input, {
              onSuccess: (result) => {
                setUsingExtractor(false);
                // Straight on to where the new imprint can go.
                setInsertImprint(result.imprint);
              },
              onSettled: () => setExtractingKey(null),
            });
          }}
          onCancel={() => setUsingExtractor(false)}
        />
      )}

      {insertImprint && (
        <InsertTraitDialog
          isOpen
          imprint={insertImprint}
          inventory={data.inventory}
          effectInventory={effectInventory}
          fame={currentFame}
          onConfirm={(target) =>
            insertTraitJob(
              {
                imprintId: insertImprint.id,
                itemId: target.itemId,
                kind: target.kind,
              },
              {
                onSuccess: () => {
                  setInsertImprint(null);
                  setDetail({ kind: target.kind, itemId: target.itemId });
                },
              },
            )
          }
          onCancel={() => setInsertImprint(null)}
          isLoading={isInserting}
        />
      )}

      {listMod && (
        <ListItemDialog
          isOpen
          itemType='Mod'
          itemName={`${modName(listMod)} +${listMod.points}`}
          minPrice={getModResaleValue(
            listMod.kind,
            listMod.featureId,
            listMod.points,
          )}
          currentFame={currentFame}
          onConfirm={(price) =>
            listOnMarket(
              { itemType: "mod", inventoryItemId: listMod.id, price },
              { onSuccess: () => setListMod(null) },
            )
          }
          onCancel={() => setListMod(null)}
          isLoading={isListing}
        />
      )}

      {/* Sell / Market / Scrap all confirm against the same pending action. */}
      {(() => {
        if (!pending) return null;
        const guitar =
          pending.kind === "guitar" ? guitarOf(pending.itemId) : null;
        const effect =
          pending.kind === "effect" ? effectOf(pending.itemId) : null;
        if (!guitar && !effect) return null;

        const itemType = pending.kind === "guitar" ? "Guitar" : "Effect";
        const itemName = guitar
          ? `${guitar.guitar.brand} ${guitar.guitar.name}`
          : `${effect!.effect.brand} ${effect!.effect.name}`;
        const value = guitar
          ? getItemValue(guitar.item, guitar.guitar)
          : getEffectValue(effect!.effect);
        const cancel = () => setPending(null);

        if (pending.action === "sell")
          return (
            <SellConfirmDialog
              isOpen
              itemType={itemType}
              itemName={itemName}
              fameReward={value}
              onConfirm={confirmSell}
              onCancel={cancel}
              isLoading={isSelling}
            />
          );

        if (pending.action === "list")
          return (
            <ListItemDialog
              isOpen
              itemType={itemType}
              itemName={itemName}
              minPrice={value}
              currentFame={currentFame}
              onConfirm={confirmList}
              onCancel={cancel}
              isLoading={isListing}
            />
          );

        return (
          <ScrapConfirmDialog
            isOpen
            itemType={itemType}
            itemName={itemName}
            parts={
              guitar
                ? getGuitarScrapYield(guitar.item, guitar.guitar)
                : getEffectScrapYield(effect!.item, effect!.effect)
            }
            salvaged={
              guitar
                ? getSalvageableMod(guitar.item, "guitar")
                : getSalvageableMod(effect!.item, "effect")
            }
            scrapped={
              guitar
                ? getScrappedMods(guitar.item, "guitar")
                : getScrappedMods(effect!.item, "effect")
            }
            onConfirm={confirmScrap}
            onCancel={cancel}
            isLoading={isScrapping}
          />
        );
      })()}

      <BulkDuplicatesDialog
        isOpen={bulk !== null}
        items={
          bulk === "effect" ? effectDuplicates.items : guitarDuplicates.items
        }
        fameReward={
          bulk === "effect" ? effectDuplicates.fame : guitarDuplicates.fame
        }
        scrapParts={
          bulk === "effect" ? effectDuplicates.parts : guitarDuplicates.parts
        }
        salvagedCount={
          bulk === "effect"
            ? effectDuplicates.salvagedCount
            : guitarDuplicates.salvagedCount
        }
        protectedNote={
          bulk === "effect" ? t("stash.pedals_protected") : undefined
        }
        mergeGain={
          bulk === "effect" ? effectMergePlan.gain : guitarMergePlan.gain
        }
        mergeCount={
          bulk === "effect" ? effectMergePlan.merged : guitarMergePlan.merged
        }
        mergeTraitCount={
          (bulk === "effect" ? effectMergePlan : guitarMergePlan)
            .awaitingTraits.length
        }
        onSell={confirmBulkSell}
        onScrap={confirmBulkScrap}
        onMerge={confirmBulkMerge}
        onCancel={() => setBulk(null)}
        isSelling={isSellingGuitarsBulk || isSellingEffectsBulk}
        isScrapping={isScrappingGuitarsBulk || isScrappingEffectsBulk}
        isMerging={isMergingBulk}
      />

      <ConfirmDialog
        open={mergeLoss !== null}
        onOpenChange={(next) => {
          if (!next) setMergeLoss(null);
        }}
        title={t("stash.merge_built.title")}
        description={
          mergeLoss
            ? t("stash.merge_built.body", {
                name: mergeLoss.name,
                count: mergeLoss.levels,
                gain: mergeLoss.gain,
              })
            : undefined
        }
        confirmLabel={t("stash.merge_built.confirm")}
        cancelLabel={t("stash.merge_built.cancel")}
        destructive
        onConfirm={() => {
          if (!mergeLoss) return;
          setMergeLoss(null);
          startMerge(mergeLoss.kind, mergeLoss.itemId, true);
        }}
      />

      {mergeScene.element}

      {(() => {
        const found = equipItemId ? guitarOf(equipItemId) : null;
        return (
          <EquipTargetDialog
            isOpen={found !== null}
            itemId={equipItemId ?? ""}
            inventory={data.inventory}
            equippedItemId={data.equippedItemId}
            rigSlots={rig.guitarSlots}
            onSelect={(target) => {
              if (equipItemId) handleEquipTo(equipItemId, target);
              setEquipItemId(null);
            }}
            onRemove={(target) => {
              if (equipItemId) handleRemoveFrom(equipItemId, target);
              setEquipItemId(null);
            }}
            onClose={() => setEquipItemId(null)}
          />
        );
      })()}
    </div>
  );
};
