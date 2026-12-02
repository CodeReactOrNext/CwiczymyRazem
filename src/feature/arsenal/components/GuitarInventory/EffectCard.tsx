import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { EFFECTS_BY_ID } from "feature/arsenal/data/effectDefinitions";
import {
  getEffectFeatures,
  getEffectLevel,
} from "feature/arsenal/data/effectStats";
import {
  getEffectiveRarity,
  getItemCondition,
} from "feature/arsenal/data/itemStats";
import {
  getSalvageableMod,
  getScrappedMods,
} from "feature/arsenal/data/salvage";
import { getItemTraits } from "feature/arsenal/data/traits";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { getEffectImageSrc } from "feature/arsenal/utils/effectImage";
import {
  countScrapParts,
  getEffectScrapYield,
} from "feature/arsenal/utils/scrap";
import {
  lockedArtFilter,
  RarityLockNote,
} from "feature/progression/components/RarityLock";
import {
  rarityLockLvl,
  usePlayerLvl,
} from "feature/progression/hooks/usePlayerLvl";
import { readableText,useColorTheme } from "lib/colorTheme/colorTheme";
import { Boxes, Merge, Store, Trash2, Unplug, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { useMemo } from "react";

const NOISE_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E")`;

import type { EffectInventoryItem } from "../../types/arsenal.types";
import type { CardMergeAction } from "../CardActions";
import { CardAction, CardActionRow } from "../CardActions";
import { CardAffixes } from "../CardAffixes";
import { CardTraits, useItemTraitStates } from "../CardTraits";
import { ConditionMeter } from "../ConditionMeter";
import { HoloFoil, HoloStripe } from "../HoloFoil";
import { LevelEmblem } from "../LevelEmblem";
import { ScrapYieldList } from "../Parts/ScrapYieldList";
import { RARITY_STYLES } from "../RarityBadge";
import { SpecTags } from "../SpecTags";
import { ModArt } from "../Workshop/ModArt";
import { WorkshopCardAction } from "../Workshop/WorkshopCardAction";

interface EffectCardProps {
  item: EffectInventoryItem;
  isOnPedalboard?: boolean;
  onSellClick?: (inventoryItemId: string, effectId: number | string) => void;
  isSelling?: boolean;
  onListClick?: (inventoryItemId: string, effectId: number | string) => void;
  isListing?: boolean;
  onScrapClick?: (inventoryItemId: string, effectId: number | string) => void;
  isScrapping?: boolean;
  /** Folds this copy into the best one the player owns. Passed only when there is one to fold into. */
  merge?: CardMergeAction;
  /** Leaves the pedal in the guild stash. Only passed for a guild member. */
  onStashClick?: (inventoryItemId: string) => void;
  isStashing?: boolean;
  /** Takes the pedal off the pedalboard straight from the collection tab. */
  /** Puts this copy on the Workshop bench. Absent where there is no bench. */
  onWorkshopClick?: () => void;
  /** A bench job runs today — the Workshop key wears the green hammer mark. */
  workshopReady?: boolean;
  onRemoveFromBoard?: (inventoryItemId: string) => void;
  isRemovingFromBoard?: boolean;
  /** Hide the Sell footer — for tooltips, reveals and read-only previews. */
  readOnly?: boolean;
  /** Custom footer rendered inside the card frame in place of the Sell row
      (e.g. the marketplace seller/price/buy panel). Takes precedence over readOnly. */
  footer?: ReactNode;
  /** Fixes the image band to this height instead of it growing to fill the
      card (flex-1) — the marketplace grid uses this so every card's art sits
      at the same height regardless of how many mods/traits sit below it. */
  imageHeight?: number;
  /** Caps the trait rows before collapsing the rest into "+N more" — see
      `CardTraits`. */
  maxVisibleTraits?: number;
  /** The dark card in either theme — for a stage that stays dark in both (the
      case opening). Pair it with a `force-dark` ancestor. */
  dark?: boolean;
}

export const EffectCard = ({
  item,
  isOnPedalboard = false,
  onSellClick,
  isSelling,
  onListClick,
  isListing,
  onScrapClick,
  isScrapping,
  merge,
  onStashClick,
  isStashing,
  onRemoveFromBoard,
  isRemovingFromBoard,
  onWorkshopClick,
  workshopReady = false,
  readOnly = false,
  footer,
  imageHeight,
  maxVisibleTraits,
  dark = false,
}: EffectCardProps) => {
  // Resolved before the guard below because the state hook must run on every
  // render — a pedal whose definition has been retired still has to obey the
  // rules of hooks on its way to rendering nothing.
  const traits = useMemo(() => getItemTraits(item), [item]);
  const traitStates = useItemTraitStates(item.id, traits);
  // Read here, above the guard, for the same reason the trait hooks are.
  const playerLvl = usePlayerLvl();
  const labels = useArsenalLabels();
  // Light theme: a white card with a flat rarity tint — no fade, glow or shadow.
  const isLight = useColorTheme() === "light" && !dark;
  const { t } = labels;
  // A pedal has no Equip, so the bench key is the row's main action — above
  // the keys that send the pedal away, the way Equip sits on a guitar card.
  const workshopKey = onWorkshopClick ? (
    <WorkshopCardAction ready={workshopReady} onClick={onWorkshopClick} />
  ) : undefined;

  const effect = EFFECTS_BY_ID.get(item.effectId);
  if (!effect) return null;

  // What the pedal *is* now: the workshop can promote it past its mint rarity.
  const rarity = getEffectiveRarity(effect.rarity, item.buildLevel);
  const rs = RARITY_STYLES[rarity];
  // Custom Shop is the only tier that cannot be dropped, so it is the only one
  // that gets a finish instead of a colour.
  const holo = rarity === "Custom Shop";

  const condition = getItemCondition(item);
  const level = getEffectLevel(item, effect);
  const features = getEffectFeatures(item);

  // The equip cap. A pedal already on the board is grandfathered in and never
  // badged — see `rarityLockLvl`.
  const lockedLvl = rarityLockLvl(rarity, playerLvl, isOnPedalboard);

  // Scrap potential is deterministic, so the exact payout can be shown up front.
  const scrapParts = getEffectScrapYield(item, effect);
  const scrapTotal = countScrapParts(scrapParts);
  const salvagedMod = getSalvageableMod(item, "effect");
  const scrappedMods = getScrappedMods(item, "effect");

  return (
    <div
      className='group relative flex h-full flex-col overflow-hidden'
      style={{
        borderRadius: 10,
        backgroundColor: isLight ? "#ffffff" : "#111116",
        backgroundImage: isLight
          ? "none"
          : `linear-gradient(160deg, ${rs.baseColor}${holo ? "14" : "35"} 0%, #111116 55%)`,
        border: `1px solid ${rs.baseColor}28`,
        boxShadow: isLight ? undefined : "0 4px 20px rgba(0,0,0,0.6)",
        contain: "layout style paint",
      }}>
      {/* Grain overlay */}
      <div
        className='light-hide pointer-events-none absolute inset-0 z-0'
        style={{
          backgroundImage: NOISE_BG,
          backgroundSize: "180px 180px",
          opacity: 0.035,
          mixBlendMode: "overlay",
        }}
      />

      {/* Subtle structural grid across the whole card */}
      <div
        className='light-hide pointer-events-none absolute inset-0 z-0'
        style={{
          backgroundImage: [
            `linear-gradient(${rs.baseColor} 1px, transparent 1px)`,
            `linear-gradient(90deg, ${rs.baseColor} 1px, transparent 1px)`,
          ].join(","),
          backgroundSize: "22px 22px",
          opacity: 0.04,
        }}
      />

      {holo && <HoloFoil />}

      {/* Rarity top stripe */}
      {holo ? (
        <HoloStripe />
      ) : (
        <div
          className='h-[2px] w-full flex-shrink-0'
          style={{
            background: `linear-gradient(90deg, transparent, ${rs.baseColor}, transparent)`,
          }}
        />
      )}

      {/* Light theme, "ink header" (owner's pick): name and condition sit on
          an ink band drawn in the dark theme's own colours, over a white body. */}
      <div className={cn("flex-shrink-0", isLight && "force-dark bg-[#18181b]")}>
      {/* Brand + Name + Rarity·Type / Serial */}
      <div className='flex flex-shrink-0 items-start justify-between gap-2 px-3 pb-1.5 pt-3'>
        <div className='min-w-0'>
          <p
            className='text-xs font-semibold leading-none'
            style={{ color: readableText(rs.baseColor) }}>
            {effect.brand}
          </p>
          <p className='mt-1 truncate text-[16px] font-extrabold leading-tight text-white'>
            {effect.name}
          </p>
          <p
            className='mt-0.5 text-[11px] font-medium'
            style={{ color: readableText(rs.baseColor), opacity: 0.7 }}>
            {labels.rarity(rarity)} · {labels.effectType(effect.type)}
          </p>
          {effect.description && (
            <p className='mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-400'>
              {effect.description}
            </p>
          )}
        </div>

        {item.serial != null && (
          <span className='font-mono flex-shrink-0 text-[11px] text-zinc-500'>
            #{String(item.serial).padStart(4, "0")}
          </span>
        )}
      </div>

      {/* Condition — labelled segmented bar */}
      <div className='flex-shrink-0 px-3 pb-2.5'>
        <ConditionMeter condition={condition} restored={item.restored} />
      </div>
      </div>

      {/* Effect image */}
      <div
        className={cn(
          "relative flex items-center justify-center overflow-hidden py-4",
          imageHeight != null ? "flex-none" : "flex-1",
        )}
        style={imageHeight != null ? { height: imageHeight } : { minHeight: 200 }}>
        {/* Neutral spotlight so dark effects separate from the background */}
        <div
          className='pointer-events-none absolute inset-0 z-0'
          style={{
            background: isLight
              ? "radial-gradient(65% 60% at 50% 48%, #ffffff 0%, #f1f1f3 80%)"
              : `radial-gradient(60% 55% at 50% 48%, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.04) 40%, transparent 72%)`,
          }}
        />

        {/* Rarity glow backdrop. Turned down on a locked pedal: the glow is the
            tier's light, and the whole point is that it is not on yet. */}
        <div
          className='light-hide pointer-events-none absolute inset-0 z-0 flex translate-y-[60px] items-center justify-center'
          style={{ opacity: lockedLvl != null ? 0.2 : 0.5 }}>
          <div
            className='absolute h-[170px] w-[170px] rounded-full blur-[34px]'
            style={{
              background: `radial-gradient(circle at center, ${rs.baseColor}66 0%, ${rs.baseColor}1f 45%, transparent 72%)`,
            }}
          />
        </div>

        {/* Level emblem + New flag */}
        <div
          className={cn(
            "absolute left-2 top-2 z-20 flex flex-col items-start gap-1.5",
            isLight && "force-dark",
          )}>
          {level > 0 && (
            <LevelEmblem level={level} rarity={rarity} title={t("card.effect.level")} />
          )}
          {item.isNew && (
            <div
              className='px-1.5 py-0.5 text-xs font-black text-black'
              style={{ backgroundColor: rs.baseColor, borderRadius: 3 }}>
              {t("card.new")}
            </div>
          )}
        </div>

        {/* Year / country tags on the right */}
        <SpecTags
          tags={[item.year, item.country]}
          className={cn("absolute right-2 top-3 z-20", isLight && "force-dark")}
        />

        <img
          src={getEffectImageSrc(effect.imageId, "medium")}
          alt={effect.name}
          className='relative z-10 object-contain'
          style={{
            height: 160,
            width: 160,
            filter: lockedArtFilter(
              "drop-shadow(0 4px 10px rgba(0,0,0,0.2))",
              lockedLvl != null,
            ),
          }}
        />

        {/* LED. Out on a locked pedal — a stompbox that is not in the chain has
            no light on it, and this card already taught the player that. */}
        <div
          className='absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full'
          style={{
            width: 6,
            height: 6,
            backgroundColor: lockedLvl != null ? "#27272a" : rs.baseColor,
            boxShadow:
              lockedLvl != null
                ? "inset 0 0 2px rgba(0,0,0,0.9)"
                : `0 0 8px 2px ${rs.baseColor}80`,
          }}
        />

        {lockedLvl != null && (
          <RarityLockNote
            rarity={rarity}
            lvl={lockedLvl}
            color={rs.baseColor}
            className='bottom-7'
          />
        )}

        {isOnPedalboard && (
          <div className='absolute bottom-2 left-3 z-20 flex items-center gap-1.5'>
            <div
              className='h-1.5 w-1.5 rounded-full'
              style={{
                backgroundColor: rs.baseColor,
                boxShadow: `0 0 8px ${rs.baseColor}`,
              }}
            />
            <span
              className='text-[11px] font-medium'
              style={{ color: `${rs.baseColor}B3` }}>
              {t("card.effect.on_board")}
            </span>
          </div>
        )}
      </div>

      <CardAffixes features={features} />
      <CardTraits traits={traits} states={traitStates} maxVisible={maxVisibleTraits} />

      {/* Custom footer (e.g. marketplace panel) — part of the card frame */}
      {footer ? (
        <div
          className='relative z-10 flex-shrink-0 border-t'
          style={{
            borderColor: `${rs.baseColor}20`,
            background: "var(--card-footer, rgba(0,0,0,0.35))",
          }}>
          {footer}
        </div>
      ) : null}

      {/* On the board every other action is blocked, so the whole row becomes
          the one action that is available: taking the pedal off. */}
      {!readOnly && !footer && isOnPedalboard && onRemoveFromBoard && (
        <CardActionRow primary={workshopKey}>
          <CardAction
            icon={Unplug}
            onClick={() => onRemoveFromBoard(item.id)}
            disabled={isRemovingFromBoard}
            title={t("card.effect.remove_hint")}>
            {t("stash.menu.remove_from_board")}
          </CardAction>
        </CardActionRow>
      )}

      {/* Sell — keys, like the guitar card's lower row: a pedal has no Equip,
          so the actions that send it away are the whole band. */}
      {!readOnly && !footer && !(isOnPedalboard && onRemoveFromBoard) && (
        <CardActionRow keys primary={workshopKey}>
          {onListClick && (
            <CardAction
              tone='market'
              icon={Store}
              onClick={() => onListClick(item.id, item.effectId)}
              disabled={isListing || isOnPedalboard}
              title={
                isOnPedalboard
                  ? t("card.effect.market_unboard")
                  : t("card.list_on_market")
              }>
              {t("stash.menu.market")}
            </CardAction>
          )}

          {onStashClick && (
            <CardAction
              tone='guild'
              icon={Boxes}
              onClick={() => onStashClick(item.id)}
              disabled={isStashing || isOnPedalboard}
              title={
                isOnPedalboard
                  ? t("card.effect.guild_unboard")
                  : t("card.guild_hint")
              }>
              {t("card.guild")}
            </CardAction>
          )}

          {merge && (
            <CardAction
              tone='merge'
              icon={Merge}
              onClick={merge.onClick}
              disabled={merge.disabled}
              title={merge.reason ?? t("card.merge_hint", { gain: merge.gain })}>
              {merge.gain > 0
                      ? t("card.merge", { gain: merge.gain })
                      : t("card.merge_plain")}
            </CardAction>
          )}

          {onScrapClick && (
            <TooltipProvider>
              <Tooltip delayDuration={150}>
                <TooltipTrigger asChild>
                  {/* Wrapper span keeps the tooltip working while the button is disabled. */}
                  <span className='flex flex-1'>
                    <CardAction
                      tone='scrap'
                      icon={Wrench}
                      onClick={() => onScrapClick(item.id, item.effectId)}
                      disabled={isScrapping || isOnPedalboard}>
                      {t("stash.menu.scrap")}
                    </CardAction>
                  </span>
                </TooltipTrigger>
                <TooltipContent
                  side='top'
                  className='tooltip-ink max-w-[260px]'>
                  {isOnPedalboard ? (
                    <span className='text-xs'>
                      {t("card.effect.scrap_unboard")}
                    </span>
                  ) : (
                    <div className='flex flex-col gap-1.5'>
                      <span className='text-xs font-medium text-black/60'>
                        {t("card.scraps_into", { count: scrapTotal })}
                      </span>
                      <ScrapYieldList parts={scrapParts} compact />
                      {salvagedMod && (
                        <span className='text-[11px] text-purple-700'>
                          {t("card.mod_comes_off", {
                            name: labels.mod(salvagedMod.featureId, salvagedMod.label),
                            points: salvagedMod.points,
                          })}
                        </span>
                      )}
                      {/* Plates, not names — see `GuitarCard`. The list runs
                          long on a loaded pedal and the yield is what the
                          tooltip is for. */}
                      {scrappedMods.length > 0 && (
                        <div className='flex flex-wrap items-center gap-1.5'>
                          <span className='sr-only'>
                            {t("card.mods_go_with_it", {
                              count: scrappedMods.length,
                              names: scrappedMods
                                .map((m) => labels.mod(m.featureId, m.label))
                                .join(", "),
                            })}
                          </span>
                          {scrappedMods.map((mod) => (
                            <ModArt
                              key={mod.featureId}
                              modId={mod.featureId}
                              size={24}
                              dimmed
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          <CardAction
            tone='sell'
            icon={Trash2}
            onClick={() => onSellClick?.(item.id, item.effectId)}
            disabled={isSelling || isOnPedalboard}
            title={
              isOnPedalboard ? t("card.effect.sell_unboard") : undefined
            }>
            {t("common.sell")}
          </CardAction>
        </CardActionRow>
      )}
    </div>
  );
};
