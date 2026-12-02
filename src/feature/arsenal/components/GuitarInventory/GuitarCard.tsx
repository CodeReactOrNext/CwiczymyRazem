import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { GUITARS_BY_ID } from "feature/arsenal/data/guitarDefinitions";
import {
  getEffectiveRarity,
  getItemCondition,
  getItemFeatures,
  getItemLevel,
} from "feature/arsenal/data/itemStats";
import {
  getSalvageableMod,
  getScrappedMods,
} from "feature/arsenal/data/salvage";
import { getItemTraits } from "feature/arsenal/data/traits";
import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { getRankBadgeSrc } from "feature/arsenal/utils/guitarImage";
import {
  countScrapParts,
  getGuitarScrapYield,
} from "feature/arsenal/utils/scrap";
import {
  lockedArtFilter,
  RarityLockNote,
  rarityLockReason,
} from "feature/progression/components/RarityLock";
import {
  rarityLockLvl,
  usePlayerLvl,
} from "feature/progression/hooks/usePlayerLvl";
import { readableText,useColorTheme } from "lib/colorTheme/colorTheme";
import { Boxes, Check, Lock, Merge, Store, Trash2, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { useMemo } from "react";

// SVG noise rasterized once by the browser and cached as a bitmap — no runtime GPU cost
const NOISE_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E")`;

import type { InventoryItem } from "../../types/arsenal.types";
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

export type EquipTarget = "profile" | 0 | 1 | 2;

interface GuitarCardProps {
  item: InventoryItem;
  isEquipped?: boolean;
  /** Opens the equip-target modal (Profile / Rig slot 1-3). */
  onEquipClick?: () => void;
  isEquipping?: boolean;
  onSellClick?: (inventoryItemId: string, guitarId: number | string) => void;
  isSelling?: boolean;
  onListClick?: (inventoryItemId: string, guitarId: number | string) => void;
  isListing?: boolean;
  onScrapClick?: (inventoryItemId: string, guitarId: number | string) => void;
  isScrapping?: boolean;
  /** Folds this copy into the best one the player owns. Passed only when there is one to fold into. */
  merge?: CardMergeAction;
  /** Leaves the guitar in the guild stash. Only passed for a guild member. */
  onStashClick?: (inventoryItemId: string) => void;
  isStashing?: boolean;
  /** Puts this copy on the Workshop bench. Absent where there is no bench (read-only, someone else's gear). */
  onWorkshopClick?: () => void;
  /** A bench job runs today — the Workshop key wears the green hammer mark. */
  workshopReady?: boolean;
  /** Rig slot index (0-2) this item occupies, or null/undefined if not in the rig. */
  rigSlot?: number | null;
  /** Hide the Equip/Sell footer — for tooltips, reveals and read-only previews. */
  readOnly?: boolean;
  /** Custom footer rendered inside the card frame in place of the Equip/Sell row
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

export const GuitarCard = ({
  item,
  isEquipped = false,
  onEquipClick,
  isEquipping,
  onSellClick,
  isSelling,
  onListClick,
  isListing,
  onScrapClick,
  isScrapping,
  merge,
  onStashClick,
  isStashing,
  onWorkshopClick,
  workshopReady = false,
  rigSlot,
  readOnly = false,
  footer,
  imageHeight,
  maxVisibleTraits,
  dark = false,
}: GuitarCardProps) => {
  // Resolved before the guard below because the state hook must run on every
  // render — a guitar whose definition has been retired still has to obey the
  // rules of hooks on its way to rendering nothing.
  const traits = useMemo(() => getItemTraits(item), [item]);
  const traitStates = useItemTraitStates(item.id, traits);
  // Read here, above the guard, for the same reason the trait hooks are.
  const playerLvl = usePlayerLvl();
  const labels = useArsenalLabels();
  // Light theme: a white card with a flat rarity tint — no fade, glow or shadow.
  const isLight = useColorTheme() === "light" && !dark;
  const { t } = labels;

  const guitar = GUITARS_BY_ID.get(item.guitarId);
  if (!guitar) return null;

  // What the guitar *is* now: the workshop can promote it past its mint rarity.
  const rarity = getEffectiveRarity(guitar.rarity, item.buildLevel);
  const rs = RARITY_STYLES[rarity];
  // Custom Shop is the only tier that cannot be dropped, so it is the only one
  // that gets a finish instead of a colour.
  const holo = rarity === "Custom Shop";

  const condition = getItemCondition(item);
  const level = getItemLevel(item, guitar);
  const features = getItemFeatures(item);

  // The equip cap, if it has anything to say about this copy. A guitar already
  // in a slot or on the profile is grandfathered in and never badged — see
  // `rarityLockLvl`.
  const lockedLvl = rarityLockLvl(
    rarity,
    playerLvl,
    isEquipped || rigSlot != null,
  );

  // Reasons the Market / Sell actions are blocked — surfaced in a tooltip.
  const slotVars = { slot: (rigSlot ?? 0) + 1 };
  const marketTooltip = isEquipped
    ? t("card.guitar.market_unequip")
    : rigSlot != null
      ? t("card.guitar.market_unrig", slotVars)
      : t("card.list_on_market");
  const sellTooltip = isEquipped
    ? t("card.guitar.sell_unequip")
    : t("card.sell_for_fame");
  const stashTooltip = isEquipped
    ? t("card.guitar.guild_unequip")
    : rigSlot != null
      ? t("card.guitar.guild_unrig", slotVars)
      : t("card.guild_hint");

  // Scrap potential is deterministic, so the exact payout can be shown up front.
  const scrapParts = getGuitarScrapYield(item, guitar);
  const scrapTotal = countScrapParts(scrapParts);
  const salvagedMod = getSalvageableMod(item, "guitar");
  const scrappedMods = getScrappedMods(item, "guitar");

  return (
    <div
      className={cn(
        "group relative flex h-full flex-col overflow-hidden",
        isEquipped && "ring-1 ring-amber-400/40",
      )}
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
      {/* Brand + Name + Rarity / Serial */}
      <div className='flex flex-shrink-0 items-start justify-between gap-2 px-3 pb-1.5 pt-3'>
        <div className='min-w-0'>
          <p
            className='text-[11px] font-semibold leading-none'
            style={{ color: readableText(rs.baseColor) }}>
            {guitar.brand}
          </p>
          <p className='mt-1 truncate text-[16px] font-extrabold leading-tight text-white'>
            {guitar.name}
          </p>
          <p
            className='mt-0.5 text-[11px] font-medium'
            style={{ color: readableText(rs.baseColor), opacity: 0.7 }}>
            {labels.rarity(rarity)}
          </p>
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

      {/* Guitar image */}
      <div
        className={cn(
          "relative flex items-center justify-center overflow-hidden py-4",
          imageHeight != null ? "flex-none" : "flex-1",
        )}
        style={imageHeight != null ? { height: imageHeight } : { minHeight: 200 }}>
        {/* Neutral spotlight so dark guitars separate from the background */}
        <div
          className='pointer-events-none absolute inset-0 z-0'
          style={{
            background: isLight
              ? "radial-gradient(65% 60% at 50% 48%, #ffffff 0%, #f1f1f3 80%)"
              : `radial-gradient(60% 55% at 50% 48%, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.04) 40%, transparent 72%)`,
          }}
        />

        {/* Rarity glow backdrop. Turned down on a locked guitar: the glow is
            the tier's light, and the whole point is that it is not on yet. */}
        <div
          className={cn(
            "light-hide pointer-events-none absolute inset-0 z-0 flex translate-y-[60px] items-center justify-center",
            lockedLvl != null ? "opacity-20" : "opacity-50",
          )}>
          <div
            className='absolute h-[170px] w-[170px] rounded-full blur-[34px]'
            style={{
              background: `radial-gradient(circle at center, ${rs.baseColor}66 0%, ${rs.baseColor}1f 45%, transparent 72%)`,
            }}
          />
        </div>

        {/* Level emblem (every guitar has a level) + New flag */}
        <div
          className={cn(
            "absolute left-2 top-2 z-20 flex flex-col items-start gap-1.5",
            isLight && "force-dark",
          )}>
          {level > 0 && (
            <LevelEmblem level={level} rarity={rarity} title={t("card.guitar.level")} />
          )}
          {item.isNew && (
            <div
              className='px-1.5 py-0.5 text-[8px] font-black tracking-widest text-black'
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
          src={getRankBadgeSrc(guitar.imageId, "medium")}
          alt={guitar.name}
          className='relative z-10 -rotate-90 object-contain'
          style={{
            height: 260,
            width: 260,
            filter: lockedArtFilter(
              "drop-shadow(0 4px 10px rgba(0,0,0,0.2))",
              lockedLvl != null,
            ),
          }}
        />

        {lockedLvl != null && (
          <RarityLockNote
            rarity={rarity}
            lvl={lockedLvl}
            color={rs.baseColor}
          />
        )}

        {(isEquipped || rigSlot != null) && (
          <div className='absolute bottom-2 left-3 z-20 flex items-center gap-3'>
            {isEquipped && (
              <div className='flex items-center gap-1.5'>
                <div
                  className='h-1.5 w-1.5 rounded-full bg-amber-400'
                  style={{ boxShadow: "0 0 8px rgba(251,191,36,1)" }}
                />
                <span className='text-[11px] font-medium text-amber-400/70'>
                  {t("card.guitar.equipped")}
                </span>
              </div>
            )}
            {rigSlot != null && (
              <div className='flex items-center gap-1.5'>
                <div
                  className='h-1.5 w-1.5 rounded-full bg-cyan-400'
                  style={{ boxShadow: "0 0 8px rgba(34,211,238,0.9)" }}
                />
                <span className='text-[11px] font-medium text-cyan-400/70'>
                  {t("card.guitar.rig_slot", { slot: rigSlot + 1 })}
                </span>
              </div>
            )}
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

      {/* Equip / Sell */}
      {!readOnly && !footer && (
        <TooltipProvider>
          <CardActionRow
            primary={
              // Locked, the key says so rather than offering an Equip that will
              // bounce. It keeps its full opacity — the row's disabled style
              // drops to 30%, which on a small label is a key the player cannot
              // read at all, and "unreadable" is not the same message as "off".
              <>
              {lockedLvl != null ? (
                <Tooltip delayDuration={150}>
                  <TooltipTrigger asChild>
                    {/* Wrapper span keeps the tooltip working while the button is disabled. */}
                    <span className='flex flex-1'>
                      <CardAction
                        tone='neutral'
                        icon={Lock}
                        disabled
                        className='text-zinc-500 disabled:opacity-100'>
                        {t("card.locked")}
                      </CardAction>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent
                    side='top'
                    className='max-w-[260px]'>
                    {rarityLockReason(rarity, lockedLvl, t, labels.rarity(rarity))}
                  </TooltipContent>
                </Tooltip>
              ) : (
                // White while it is an offer; amber once it is the state the
                // guitar is in, the way every "already done" key is.
                <CardAction
                  tone={isEquipped ? "active" : "primary"}
                  icon={isEquipped ? Check : undefined}
                  onClick={() => onEquipClick?.()}
                  disabled={isEquipping}>
                  {t("card.equip")}
                </CardAction>
              )}
              {onWorkshopClick && (
                <WorkshopCardAction
                  ready={workshopReady}
                  onClick={onWorkshopClick}
                />
              )}
              </>
            }>
            {onListClick && (
              <Tooltip delayDuration={150}>
                <TooltipTrigger asChild>
                  {/* Wrapper span keeps the tooltip working while the button is disabled. */}
                  <span className='flex flex-1'>
                    <CardAction
                      tone='market'
                      icon={Store}
                      onClick={() => onListClick(item.id, guitar.id)}
                      disabled={isListing || isEquipped || rigSlot != null}>
                      {t("stash.menu.market")}
                    </CardAction>
                  </span>
                </TooltipTrigger>
                <TooltipContent side='top'>
                  {marketTooltip}
                </TooltipContent>
              </Tooltip>
            )}

            {onStashClick && (
              <Tooltip delayDuration={150}>
                <TooltipTrigger asChild>
                  {/* Wrapper span keeps the tooltip working while the button is disabled. */}
                  <span className='flex flex-1'>
                    <CardAction
                      tone='guild'
                      icon={Boxes}
                      onClick={() => onStashClick(item.id)}
                      disabled={isStashing || isEquipped || rigSlot != null}>
                      {t("card.guild")}
                    </CardAction>
                  </span>
                </TooltipTrigger>
                <TooltipContent side='top'>
                  {stashTooltip}
                </TooltipContent>
              </Tooltip>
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
              <Tooltip delayDuration={150}>
                <TooltipTrigger asChild>
                  <span className='flex flex-1'>
                    <CardAction
                      tone='scrap'
                      icon={Wrench}
                      onClick={() => onScrapClick(item.id, guitar.id)}
                      disabled={isScrapping || isEquipped || rigSlot != null}>
                      {t("stash.menu.scrap")}
                    </CardAction>
                  </span>
                </TooltipTrigger>
                <TooltipContent
                  side='top'
                  className='tooltip-ink max-w-[260px]'>
                  {isEquipped ? (
                    <span className='text-xs'>
                      {t("card.guitar.scrap_unequip")}
                    </span>
                  ) : rigSlot != null ? (
                    <span className='text-xs'>
                      {t("card.guitar.scrap_unrig", { slot: rigSlot + 1 })}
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
                      {/* Named, this ran to eleven mods on a loaded guitar and
                          buried the yield above it. The plates say the same
                          thing at a glance; the names stay for screen readers,
                          which get nothing from `ModArt` — it is decorative. */}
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
            )}

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                {/* Wrapper span keeps the tooltip working while the button is disabled. */}
                <span className='flex flex-1'>
                  <CardAction
                    tone='sell'
                    icon={Trash2}
                    onClick={() => onSellClick?.(item.id, guitar.id)}
                    disabled={isSelling || isEquipped}>
                    {t("common.sell")}
                  </CardAction>
                </span>
              </TooltipTrigger>
              <TooltipContent side='top'>
                {sellTooltip}
              </TooltipContent>
            </Tooltip>
          </CardActionRow>
        </TooltipProvider>
      )}
    </div>
  );
};
