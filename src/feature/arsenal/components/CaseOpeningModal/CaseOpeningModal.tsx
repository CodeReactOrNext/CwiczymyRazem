"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { FreeCaseIcon } from "components/Rewards/FreeCaseIcon";
import { CardRevealProvider } from "feature/arsenal/components/CardReveal";
import { ExtractorArt } from "feature/arsenal/components/Traits/TraitItemArt";
import { EFFECTS_BY_ID } from "feature/arsenal/data/effectDefinitions";
import { getEffectFeatures, getEffectValue } from "feature/arsenal/data/effectStats";
import { GUITARS_BY_ID } from "feature/arsenal/data/guitarDefinitions";
import {
  getConditionTier,
  getItemCondition,
  getItemFeatures,
  getItemValue,
} from "feature/arsenal/data/itemStats";
import { getItemTraits } from "feature/arsenal/data/traits";
import { ARSENAL_QUERY_KEY } from "feature/arsenal/hooks/useArsenalData";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { useEquipGuitar } from "feature/arsenal/hooks/useEquipGuitar";
import { useMergeScene } from "feature/arsenal/hooks/useMergeScene";
import { useSellEffect } from "feature/arsenal/hooks/useSellEffect";
import { useSellGuitar } from "feature/arsenal/hooks/useSellGuitar";
import { fetchInventory } from "feature/arsenal/services/arsenal.service";
import {
  buildCardRevealTimeline,
  type CardRevealCounts,
  cardRevealCues,
  delayCardRevealTimeline,
} from "feature/arsenal/utils/cardRevealTimeline";
import { caseSounds } from "feature/arsenal/utils/caseSounds";
import { getEffectImageSrc } from "feature/arsenal/utils/effectImage";
import { getRankBadgeSrc } from "feature/arsenal/utils/guitarImage";
import { isAtLeast } from "feature/arsenal/utils/pity";
import { ComponentThumb } from "feature/guitarBuilder/components/ComponentThumb";
import { SLOT_LABELS } from "feature/guitarBuilder/data/components";
import { AnimatePresence, motion, type Transition, useReducedMotion } from "framer-motion";
import { readableText } from "lib/colorTheme/colorTheme";
import { EASE } from "lib/motion/motion";
import { useRouter } from "next/router";
import type { MouseEvent } from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import type {
  CaseDefinition,
  EffectInventoryItem,
  InventoryItem,
  OpenCaseResult,
} from "../../types/arsenal.types";
import { getCaseArt } from "../CaseShop/CaseCard";
import { EffectCard } from "../GuitarInventory/EffectCard";
import { GuitarCard } from "../GuitarInventory/GuitarCard";
import { RARITY_STYLES } from "../RarityBadge";
import { CaseReel } from "./CaseReel";
import { buildRouletteStrip, REEL_WIN_INDEX, type StripItem } from "./reelMath";
import { RevealTilt } from "./RevealTilt";
import { REEL_RAYS_SCALE, RewardRays, RewardSparkles } from "./RewardRays";

/** What the pull is, as a reel item. */
const winItemOf = (result: OpenCaseResult | null): StripItem | null => {
  if (!result) return null;
  if (result.type === "guitar" && result.guitar) {
    const def = GUITARS_BY_ID.get(result.guitar.id);
    return def ? { kind: "guitar", def } : null;
  }
  if (result.type === "effect" && result.effect) {
    const def = EFFECTS_BY_ID.get(result.effect.id);
    return def ? { kind: "effect", def } : null;
  }
  if (result.type === "component" && result.component) {
    return { kind: "component", def: result.component };
  }
  return null;
};

const subscribeToNothing = () => () => {};

/** The big picture on the reward screen. */
const rewardImageOf = (item: StripItem | null): string | null =>
  item?.kind === "guitar"
    ? getRankBadgeSrc(item.def.imageId, "large")
    : item?.kind === "effect"
      ? getEffectImageSrc(item.def.imageId, "full")
      : null;

/** One line of the reward screen arriving, a beat after the one above it. */
const enter = (delay: number) => ({
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.38, ease: EASE.out },
});

/**
 * A line of the screen arriving at `delay` — or right away once the player has
 * tapped through the card's reveal. Variants rather than a plain transition:
 * a new transition alone would not cut short a delay already running.
 */
const arrive = (delay: number, now: boolean) => ({
  initial: "hidden",
  animate: now ? "now" : "later",
  variants: {
    hidden: { opacity: 0, y: 10 },
    later: { opacity: 1, y: 0, transition: { delay, duration: 0.38, ease: EASE.out } },
    now: { opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE.out } },
  },
});

/**
 * The card dropping onto the stage and settling with a little give. Constants,
 * so a re-render never hands framer new keyframes to restart.
 */
const LAND_FROM = { opacity: 0, y: -34, scale: 1.07 };
const LAND_TO = { opacity: [0, 1, 1], y: [-34, 5, 0], scale: [1.07, 0.985, 1] };
const LAND_TRANSITION: Transition = {
  duration: 0.62,
  ease: [0.2, 0.9, 0.25, 1],
  times: [0, 0.55, 1],
};
/** The card's flight out of the drum. */
const FLIGHT_MS = 560;
/** How far into the flight the card is close enough to full size for its parts to start. */
const FLIGHT_LEAD_S = 0.15;
/** Things around the card (the copy behind, the sheen) wait for it to arrive. */
const AFTER_FLIGHT_S = FLIGHT_MS / 1000;

/**
 * Where the rays are centred on the card: high on it, so the burst opens above
 * and around the card while its core stays behind it — the line above the
 * card stays readable on a dimmer part of the light.
 */
const RAYS_AT = 0.24;

const countsOf = (
  item: InventoryItem | EffectInventoryItem,
  affixCount: number,
): CardRevealCounts => ({
  conditionTier: getConditionTier(getItemCondition(item)),
  affixCount,
  traitCount: getItemTraits(item).length,
});

/** How the same case can be opened once more, if at all. */
export type OpenAgainPayment =
  | { kind: "fame"; cost: number }
  | { kind: "token" }
  | null;

interface CaseOpeningModalProps {
  result: OpenCaseResult | null;
  caseDef?: CaseDefinition;
  onClose: () => void;
  /** Pays for and opens the same case again; the new result replaces this one. */
  onOpenAgain?: (useToken: boolean) => void;
  openAgainPayment?: OpenAgainPayment;
  isOpeningAgain?: boolean;
}

/**
 * A single case opening, in two screens.
 *
 * First the reel (`CaseReel`): the case is knocked, bursts, and a drum of item
 * cards unrolls out of it and spins onto the pull on black. When it lands,
 * rays in the pull's colour burst behind its tile (`RewardRays`), and the tile
 * grows into its card, carrying the rays with it onto the reward screen. Then the reward, on a screen of its own: the pull's own
 * card from the Collection in the middle (level, condition, mods, traits — read
 * only), the one thing to do with it as the big key pinned at the
 * bottom (keep it, or merge it into the copy already owned), opening another
 * under that, and the item's own smaller actions (equip, sell) right under the
 * item. A player who asked for less motion goes straight to the reward.
 *
 * The card is staged rather than just shown, and every effect says something
 * about the pull: a beam in its rarity colour lights it from above (brighter
 * the rarer), the card drops into the pool of that light, then its condition,
 * level, mods and traits come in one after another with a tick each
 * (`CardReveal`). An Epic or better gets one pass of sheen, a duplicate has the
 * copy Merge would go into fanned out behind it, and the card leans after the
 * pointer. A tap anywhere but a key skips to the end.
 */
export const CaseOpeningModal = ({
  result,
  caseDef,
  onClose,
  onOpenAgain,
  openAgainPayment = null,
  isOpeningAgain = false,
}: CaseOpeningModalProps) => {
  // Which pull has finished its reel. Keyed by the result itself, so "Open
  // another" starts on the reel again without an effect resetting anything.
  const [revealedFor, setRevealedFor] = useState<OpenCaseResult | null>(null);
  // Where the winning tile was on the drum when it left for its card, for the
  // pull it belongs to.
  const [flight, setFlight] = useState<{ result: OpenCaseResult; from: DOMRect } | null>(null);
  const flyFrom = flight && flight.result === result ? flight.from : null;
  // The opening's root carries the stage light (see `stageLight`).
  const stageRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const labels = useArsenalLabels();
  const { t } = labels;
  const { mutate: equip, isPending: isEquipping } = useEquipGuitar();
  const { mutate: sellGuitar, isPending: isSellingGuitar } = useSellGuitar();
  const { mutate: sellEffect, isPending: isSellingEffect } = useSellEffect();
  // The merge scene and the request behind it run together; the modal closes
  // only when both are finished.
  const merge = useMergeScene({ onFinished: onClose });
  const isMerging = merge.isActive;
  const isSelling = isSellingGuitar || isSellingEffect;
  const isBusy = isEquipping || isSelling || isMerging || isOpeningAgain;
  const router = useRouter();

  // False on the server and in the hydrating render, true after: the portal
  // needs `document`.
  const mounted = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

  const winItem = useMemo(() => winItemOf(result), [result]);
  // Built once per pull: a new strip mid-spin would swap every image on it.
  const strip = useMemo(
    () => (caseDef && winItem ? buildRouletteStrip(caseDef, winItem) : []),
    [caseDef, winItem],
  );
  const rewardImage = rewardImageOf(winItem);
  const isOpen = result !== null && winItem !== null;
  const showReward = isOpen && (reduceMotion || revealedFor === result);

  const guitar = winItem?.kind === "guitar" ? winItem.def : null;
  const component = winItem?.kind === "component" ? winItem.def : null;
  const rarity = winItem?.def.rarity ?? "Common";
  const color = RARITY_STYLES[rarity].baseColor;

  // The same functions /api/arsenal/sell-guitar and sell-effect pay out with:
  // a guitar is worth its own rolled condition and year, not a flat rarity
  // price, so the reveal and the Arsenal quote the same number.
  const sellValue =
    winItem?.kind === "guitar"
      ? result?.newItem
        ? getItemValue(result.newItem, winItem.def)
        : 0
      : winItem?.kind === "effect"
        ? getEffectValue(winItem.def)
        : 0;

  // A duplicate with a copy to go into can be folded into it for a few levels.
  const mergeOffer = result?.merge ?? null;
  const handleMerge = () => {
    if (!mergeOffer || isBusy || !winItem || winItem.kind === "component") return;
    const itemId = winItem.kind === "guitar" ? result?.newItem?.id : result?.effectItem?.id;
    if (!itemId) return;
    merge.start({ kind: winItem.kind, itemId, def: winItem.def, offer: mergeOffer });
  };

  const handleSell = () => {
    if (!winItem || isBusy) return;
    if (winItem.kind === "guitar" && result?.newItem?.id) {
      sellGuitar(result.newItem.id, { onSuccess: onClose });
    } else if (winItem.kind === "effect" && result?.effectItem?.id) {
      sellEffect(result.effectItem.id, { onSuccess: onClose });
    }
  };

  const openBuilder = () => {
    onClose();
    router.replace({ query: { ...router.query, tab: "builder" } }, undefined, { shallow: true });
  };

  // Escape leaves the reward screen as the big key would: the pull is already
  // saved, so closing keeps it.
  useEffect(() => {
    if (!showReward) return undefined;
    const onKey = (event: KeyboardEvent) => {
      // defaultPrevented: a dialog on top (the trait pick) took this Escape.
      if (event.key === "Escape" && !event.defaultPrevented && !isBusy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showReward, isBusy, onClose]);

  const keepLabel =
    winItem?.kind === "guitar" ? t("opening.keep_in_arsenal") : t("opening.add_to_collection");

  // A builder part has no card: one line under its name says which slot it
  // fits and its level.
  const componentMeta =
    winItem?.kind === "component"
      ? [
          t(`builder.slots.${winItem.def.slot}`, SLOT_LABELS[winItem.def.slot]),
          result?.componentItem ? t("common.lvl", { level: result.componentItem.level }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";

  // Guitars and pedals show the card the Collection shows. The bare picture
  // stays only as a fallback for a pull that came back without its item.
  const pulledCard =
    winItem?.kind === "guitar" && result?.newItem ? (
      <GuitarCard item={result.newItem} readOnly dark />
    ) : winItem?.kind === "effect" && result?.effectItem ? (
      <EffectCard item={result.effectItem} readOnly dark />
    ) : null;

  // A duplicate's best copy — the one Merge would fold it into — peeks out from
  // behind the pull. Read from the cached arsenal, never fetched: without a
  // cache the pull simply stands alone.
  const { data: arsenal } = useQuery({
    queryKey: ARSENAL_QUERY_KEY,
    queryFn: fetchInventory,
    enabled: false,
  });
  const targetId = mergeOffer?.targetId;
  const bestCopy =
    !targetId || !arsenal
      ? null
      : winItem?.kind === "guitar"
        ? arsenal.inventory?.find((item) => item.id === targetId) ?? null
        : winItem?.kind === "effect"
          ? arsenal.effectInventory?.find((item) => item.id === targetId) ?? null
          : null;
  const bestCopyCard =
    bestCopy && winItem?.kind === "guitar" && "guitarId" in bestCopy ? (
      <GuitarCard item={bestCopy} readOnly dark />
    ) : bestCopy && winItem?.kind === "effect" && "effectId" in bestCopy ? (
      <EffectCard item={bestCopy} readOnly dark />
    ) : null;

  // What the card has to show, for its step-by-step reveal.
  const revealCounts = useMemo<CardRevealCounts | null>(() => {
    if (winItem?.kind === "guitar" && result?.newItem) {
      return countsOf(result.newItem, getItemFeatures(result.newItem).length);
    }
    if (winItem?.kind === "effect" && result?.effectItem) {
      return countsOf(result.effectItem, getEffectFeatures(result.effectItem).length);
    }
    return null;
  }, [winItem, result]);
  const revealTimeline = useMemo(() => {
    if (!revealCounts) return null;
    const timeline = buildCardRevealTimeline(revealCounts);
    // A card flying in from the drum is still on its way for the first part:
    // its parts start once it has (nearly) arrived.
    return flyFrom ? delayCardRevealTimeline(timeline, FLIGHT_LEAD_S) : timeline;
  }, [revealCounts, flyFrom]);
  // Which pull had its reveal cut short by a tap. Keyed by the result, like
  // `revealedFor`, so the next pull reveals in full again.
  const [skippedFor, setSkippedFor] = useState<OpenCaseResult | null>(null);
  const skipped = skippedFor === result;
  const revealing = !reduceMotion && !skipped && revealTimeline !== null;
  // Where the screen's own lines come in: after the card has said its piece.
  const linesAt = revealTimeline && !reduceMotion ? revealTimeline.keysAt : 0.42;

  // The reveal's ticks run on timers from the moment the card starts to land.
  const cueTimers = useRef<number[]>([]);
  const clearCues = () => {
    cueTimers.current.forEach((id) => window.clearTimeout(id));
    cueTimers.current = [];
  };
  const startCues = () => {
    clearCues();
    if (!revealing || !revealTimeline || !revealCounts) return;
    cueTimers.current = cardRevealCues(revealTimeline, revealCounts).map((cue) =>
      window.setTimeout(
        () => (cue.kind === "segment" ? caseSounds.tick() : caseSounds.line(cue.n)),
        cue.at * 1000,
      ),
    );
  };
  useEffect(
    () => () => {
      cueTimers.current.forEach((id) => window.clearTimeout(id));
      cueTimers.current = [];
    },
    [result],
  );
  const skipReveal = (event: MouseEvent<HTMLDivElement>) => {
    if (!revealing || (event.target as HTMLElement).closest("button")) return;
    clearCues();
    setSkippedFor(result);
  };

  const showSheen = !reduceMotion && isAtLeast(rarity, "Epic");

  // When the rays come in: once the card has arrived.
  const raysAt = reduceMotion ? 0 : flyFrom ? AFTER_FLIGHT_S - 0.2 : 0.25;

  // The card grows out of where the winning tile was on the drum, instead of
  // dropping in a second time. A callback ref, because the card mounts only
  // once the reel has gone — after `showReward` has already turned true.
  const startCuesRef = useRef(startCues);
  useEffect(() => {
    startCuesRef.current = startCues;
  });
  const flyIn = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      const box = el.getBoundingClientRect();
      // Centre the rays on the card's picture. Measured before any motion:
      // only the drop-in has already moved it up by its first frame.
      const screen = el.closest<HTMLElement>("[data-reward-screen]");
      if (screen) {
        const dropped = !flyFrom && !reduceMotion ? -LAND_FROM.y : 0;
        const y = box.top - screen.getBoundingClientRect().top + box.height * RAYS_AT + dropped;
        screen.style.setProperty("--rays-y", `${Math.round(y)}px`);
      }
      if (!flyFrom || reduceMotion) return;
      // The rays that burst behind the tile travel with the card, from the
      // reel's size and place to their own.
      const carrier = screen?.querySelector<HTMLElement>("[data-rays-carrier]");
      if (screen && carrier) {
        const screenBox = screen.getBoundingClientRect();
        const raysY = box.top - screenBox.top + box.height * RAYS_AT;
        const tx = flyFrom.left + flyFrom.width / 2 - (screenBox.left + screenBox.width / 2);
        const ty = flyFrom.top + flyFrom.height / 2 - screenBox.top - raysY;
        carrier.animate?.(
          [
            { transform: `translate(${tx}px, ${ty}px) scale(${REEL_RAYS_SCALE})` },
            { transform: "none" },
          ],
          { duration: FLIGHT_MS, easing: "cubic-bezier(.2,.9,.25,1)" },
        );
      }
      const dx = flyFrom.left + flyFrom.width / 2 - (box.left + box.width / 2);
      const dy = flyFrom.top + flyFrom.height / 2 - (box.top + box.height / 2);
      // Width and height apart: the drum's card is stubbier than the reward's,
      // and starting in its exact shape makes the hand-over seamless — the card
      // then straightens out into its own proportions as it grows.
      const fromX = Math.min(0.7, flyFrom.width / Math.max(1, box.width));
      const fromY = Math.min(0.7, flyFrom.height / Math.max(1, box.height));
      el.animate?.(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${fromX}, ${fromY})` },
          { transform: "translate(0, 0) scale(1.03)", offset: 0.75 },
          { transform: "none" },
        ],
        { duration: FLIGHT_MS, easing: "cubic-bezier(.2,.9,.25,1)" },
      );
      startCuesRef.current();
    },
    [flyFrom, reduceMotion],
  );

  if (!mounted) return null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {result && winItem && strip.length > 0 && (
            <motion.div
              // force-dark: the opening is a show on a black stage, in either theme.
              ref={stageRef}
              className='force-dark fixed inset-0 z-[1000] bg-black'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}>
              <AnimatePresence mode='wait'>
                {!showReward ? (
                  <motion.div
                    key={`reel-${result.newItem?.id ?? result.effectItem?.id ?? result.componentItem?.uid ?? "pull"}`}
                    className='absolute inset-0'
                    // A tile that flew out is already gone: no fade to wait on.
                    exit={{ opacity: 0, transition: { duration: flyFrom ? 0 : 0.22 } }}>
                    <CaseReel
                      strip={strip}
                      winIndex={REEL_WIN_INDEX}
                      caseImage={caseDef ? getCaseArt(caseDef).image : undefined}
                      rewardImage={rewardImage}
                      stageRef={stageRef}
                      flyOut={pulledCard !== null}
                      onFinished={(from) => {
                        if (from) setFlight({ result, from });
                        setRevealedFor(result);
                      }}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key='reward'
                    // select-none: a tap skips the reveal, and taps on text
                    // would otherwise leave it highlighted.
                    data-reward-screen
                    className='absolute inset-0 flex select-none flex-col overflow-hidden'
                    // Flown in from the drum, the card brings its own fade:
                    // a second one over the whole screen would dim its flight.
                    initial={flyFrom ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}>
                    {/* The rays behind the pull, in its colour, as strong as it is rare. */}
                    <RewardRays
                      color={color}
                      rarity={rarity}
                      delay={raysAt}
                      still={!!reduceMotion}
                      // Already shining behind the tile the card flew out of.
                      carried={!!flyFrom && !reduceMotion}
                    />
                    {/* Centred by the inner column's min-h-full, not by
                        justify-center on the scroller: a card taller than a
                        short phone would have its top cut off out of reach.
                        overflow-x-hidden: the copy behind a duplicate
                        reaches past a phone's edge. */}
                    <div
                      className='relative z-10 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 pb-4 pt-8 sm:pt-10'
                      onClick={skipReveal}>
                      <div className='mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center gap-4 text-center'>
                        <motion.div
                          {...enter(0.06)}
                          className='flex flex-wrap items-center justify-center gap-x-3 gap-y-2'>
                          <span
                            className='flex items-center gap-2 text-sm font-bold'
                            style={{ color: readableText(color) }}>
                            <span className='h-2 w-2 rounded-full' style={{ background: color }} />
                            {labels.rarity(rarity)}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-1 text-xs font-bold",
                              result.isNewToDex || component
                                ? "bg-amber-500/10 text-amber-300"
                                : "bg-zinc-800/60 text-zinc-300",
                            )}>
                            {component
                              ? t("opening.builder_part")
                              : result.isNewToDex
                                ? t("opening.first_pull")
                                : t("opening.duplicate")}
                          </span>
                        </motion.div>

                        {pulledCard ? (
                          // The pull as the Collection shows it — level, condition,
                          // year, mods, traits — so nobody has to go and find it
                          // there to learn what they got. Read-only: the screen's
                          // own keys below are the actions.
                          <div className='flex w-full justify-center'>
                            <motion.div
                              // isolate: the copy behind sits under the card
                              // without slipping under the rays.
                              className='relative isolate w-full max-w-[300px] sm:max-w-[320px]'
                              ref={flyIn}
                              // Reduced motion: a plain fade. Flown in from the
                              // drum: `flyIn` moves it. Otherwise it drops in.
                              {...(reduceMotion
                                ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
                                : flyFrom
                                  ? {}
                                  : {
                                      initial: LAND_FROM,
                                      animate: LAND_TO,
                                      transition: LAND_TRANSITION,
                                      onAnimationStart: startCues,
                                    })}>
                              <RewardSparkles rarity={rarity} delay={raysAt + 0.3} still={!!reduceMotion} />
                              {/* A duplicate: the copy Merge would fold it into,
                                  fanned out behind the pull. */}
                              {bestCopyCard && (
                                <motion.div
                                  aria-hidden
                                  className='pointer-events-none absolute inset-0 -z-10 brightness-[.45] saturate-[.75]'
                                  initial={reduceMotion ? false : { opacity: 0, x: 0, y: 0, rotate: 0 }}
                                  animate={{ opacity: 1, x: 20, y: 8, rotate: 4 }}
                                  transition={{
                                    delay: flyFrom ? AFTER_FLIGHT_S : 0.42,
                                    duration: 0.5,
                                    ease: EASE.out,
                                  }}>
                                  {bestCopyCard}
                                </motion.div>
                              )}
                              <RevealTilt disabled={!!reduceMotion}>
                                <CardRevealProvider value={revealing ? revealTimeline : null}>
                                  {pulledCard}
                                </CardRevealProvider>
                                {/* One pass of light over an Epic or better as it lands. */}
                                {showSheen && (
                                  <div
                                    aria-hidden
                                    className='pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[10px]'>
                                    <motion.span
                                      className='absolute -bottom-[20%] -top-[20%] w-[45%] -skew-x-[18deg] bg-gradient-to-r from-transparent via-white/20 to-transparent'
                                      initial={{ left: "-60%" }}
                                      animate={{ left: "120%" }}
                                      transition={{
                                        delay: flyFrom ? AFTER_FLIGHT_S : 0.5,
                                        duration: 0.95,
                                        ease: [0.4, 0, 0.2, 1],
                                      }}
                                    />
                                  </div>
                                )}
                              </RevealTilt>
                            </motion.div>
                          </div>
                        ) : (
                          <>
                            <div className='relative my-1 flex h-44 w-full max-w-sm items-center justify-center sm:h-56'>
                              <motion.div
                                className='relative z-10 flex h-full w-full items-center justify-center'
                                initial={{ opacity: 0, scale: 0.6 }}
                                animate={{ opacity: 1, scale: [0.6, 1.05, 1] }}
                                transition={{ duration: 0.56, ease: EASE.out }}>
                                {component ? (
                                  <ComponentThumb def={component} className='h-32 w-56' />
                                ) : (
                                  <img
                                    src={rewardImage ?? ""}
                                    alt={winItem.def.name}
                                    draggable={false}
                                    className={cn(
                                      "object-contain",
                                      guitar ? "max-h-full max-w-full" : "max-h-[75%] max-w-[60%]",
                                    )}
                                  />
                                )}
                              </motion.div>
                            </div>

                            <motion.h2
                              {...enter(0.22)}
                              className='text-balance font-display text-2xl font-extrabold leading-tight text-zinc-50 sm:text-3xl'>
                              {winItem.def.name}
                            </motion.h2>
                            {componentMeta && (
                              <motion.p {...enter(0.28)} className='text-sm text-zinc-400'>
                                {componentMeta}
                              </motion.p>
                            )}
                          </>
                        )}

                        {result.pityHit && (
                          <motion.p
                            {...arrive(linesAt - 0.04, skipped)}
                            className='text-xs font-medium text-amber-400'>
                            {result.pityHit === "top" && caseDef?.pity?.top
                              ? t("opening.pity_top", { rarity: labels.rarity(caseDef.pity.top.rarity) })
                              : t("opening.pity_new")}
                          </motion.p>
                        )}

                        {/* The bonus a Parts Crate sometimes carries: it lands a beat
                            after the part, so it reads as a second drop. */}
                        {result.extractor && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.6, y: 12 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={{ delay: 0.9, type: "spring", stiffness: 420, damping: 16 }}
                            className='flex items-center gap-3 rounded-lg bg-amber-500/15 px-4 py-2'>
                            <div className='h-9 w-9 shrink-0'>
                              <ExtractorArt />
                            </div>
                            <span className='text-sm font-bold text-amber-200'>
                              {t("trait_craft.bonus_extractor")}
                            </span>
                          </motion.div>
                        )}

                        {!component && (
                          // relative z-10: above the pool of light under the card.
                          <motion.div
                            {...arrive(linesAt, skipped)}
                            className='relative z-10 mt-2 flex flex-wrap justify-center gap-2'>
                            {mergeOffer ? (
                              <Button variant='ghost' size='sm' onClick={onClose} disabled={isBusy}>
                                {keepLabel}
                              </Button>
                            ) : guitar ? (
                              <Button
                                variant='ghost'
                                size='sm'
                                onClick={() =>
                                  equip(
                                    {
                                      guitarId: guitar.id,
                                      year: result.newItem?.year,
                                      country: result.newItem?.country,
                                    },
                                    { onSuccess: onClose },
                                  )
                                }
                                disabled={isBusy}>
                                {t("opening.equip_now")}
                              </Button>
                            ) : null}
                            <Button variant='ghost' size='sm' onClick={handleSell} disabled={isBusy}>
                              {isSelling ? (
                                t("common.selling")
                              ) : (
                                <>
                                  <span>{t("common.sell")}</span>
                                  <span className='flex items-center gap-1 text-amber-400'>
                                    <img src='/images/tokens/coin.png' alt='' className='h-4 w-4 object-contain' />
                                    {sellValue}
                                  </span>
                                </>
                              )}
                            </Button>
                          </motion.div>
                        )}
                      </div>
                    </div>

                    {/* The one thing to do, pinned where the thumb is. */}
                    <motion.div
                      {...arrive(linesAt + 0.08, skipped)}
                      className='relative z-10 mx-auto flex w-full max-w-md shrink-0 flex-col gap-2.5 px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-3'>
                      {component ? (
                        <>
                          <Button size='xl' className='w-full' onClick={openBuilder} disabled={isBusy}>
                            {t("opening.open_in_builder")}
                          </Button>
                          <Button variant='ghost' size='lg' className='w-full' onClick={onClose} disabled={isBusy}>
                            {t("opening.keep")}
                          </Button>
                        </>
                      ) : mergeOffer ? (
                        <Button size='xl' className='w-full' onClick={handleMerge} disabled={isBusy}>
                          {isMerging ? t("pack.merging") : t("stash.menu.merge", { gain: mergeOffer.gain })}
                        </Button>
                      ) : (
                        <Button size='xl' className='w-full' onClick={onClose} disabled={isBusy}>
                          {keepLabel}
                        </Button>
                      )}

                      {onOpenAgain && caseDef && (
                        <Button
                          variant='ghost'
                          size='lg'
                          className='w-full'
                          onClick={() => onOpenAgain(openAgainPayment?.kind === "token")}
                          disabled={isBusy || !openAgainPayment}>
                          {isOpeningAgain ? (
                            t("cases.opening")
                          ) : (
                            <>
                              <span className='truncate'>
                                {t("opening.open_another", { name: labels.caseName(caseDef) })}
                              </span>
                              {openAgainPayment?.kind === "fame" ? (
                                <span className='flex items-center gap-1.5 text-amber-400'>
                                  <img src='/images/tokens/coin.png' alt='' className='h-5 w-5 object-contain' />
                                  {openAgainPayment.cost}
                                </span>
                              ) : openAgainPayment?.kind === "token" ? (
                                <span className='flex items-center gap-1.5 text-emerald-400'>
                                  <FreeCaseIcon size={20} />
                                  {t("view.free_cases", { count: 1 })}
                                </span>
                              ) : (
                                <span className='flex items-center gap-1.5 text-zinc-500'>
                                  <img
                                    src='/images/tokens/coin.png'
                                    alt=''
                                    className='h-5 w-5 object-contain opacity-50'
                                  />
                                  {t("opening.cost_needed", { cost: caseDef.fameCost })}
                                </span>
                              )}
                            </>
                          )}
                        </Button>
                      )}
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      {merge.element}
    </>
  );
};
