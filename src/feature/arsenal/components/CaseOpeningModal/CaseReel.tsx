"use client";

import { useArsenalLabels } from "feature/arsenal/hooks/useArsenalLabels";
import { caseSounds } from "feature/arsenal/utils/caseSounds";
import { getEffectImageSrc } from "feature/arsenal/utils/effectImage";
import { getRankBadgeSrc } from "feature/arsenal/utils/guitarImage";
import { isAtLeast } from "feature/arsenal/utils/pity";
import { ComponentThumb } from "feature/guitarBuilder/components/ComponentThumb";
import { AnimatePresence, motion } from "framer-motion";
import { readableText } from "lib/colorTheme/colorTheme";
import { EASE } from "lib/motion/motion";
import { type RefObject, useEffect, useRef, useState } from "react";

import { RARITY_STYLES } from "../RarityBadge";
import {
  BRAKE_MS,
  BURST_AT_MS,
  easeInOutQuad,
  easeOutQuart,
  flapAngle,
  FLY_HOLD_MS,
  FLY_OUT_MS,
  KNOCK_COUNT,
  KNOCK_GAP_MS,
  OVERSHOOT,
  PRELOAD_CAP_MS,
  reelHoldMs,
  reelIndexAt,
  reelSpeed,
  reelTarget,
  reelTileLook,
  reelTileWidth,
  SETTLE_MS,
  SPIN_MS,
  type StripItem,
  UNROLL_DELAY_MS,
} from "./reelMath";
import { RAYS_SIZE, REEL_RAYS_SCALE, RewardRays } from "./RewardRays";
import { STAGE_POOL_ASPECT, STAGE_POOL_STYLE, whiteStage } from "./stageLight";

/** The art a reel tile shows, when it is an image the reel can fetch ahead. */
export const reelImageSrc = (item: StripItem): string | null =>
  item.kind === "guitar"
    ? getRankBadgeSrc(item.def.imageId, "small")
    : item.kind === "effect"
      ? getEffectImageSrc(item.def.imageId, "medium")
      : null;

/** Fetches and decodes every image, or gives up after `cap` ms. */
const preloadImages = (urls: string[], cap: number) =>
  Promise.race([
    Promise.all(
      urls.map((src) => {
        const img = new Image();
        img.src = src;
        return img.decode().catch(() => undefined);
      }),
    ),
    new Promise((resolve) => setTimeout(resolve, cap)),
  ]);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A tile on the drum: the item in a small card of its rarity — the same frame
 * as the card in the Collection — so the rarity reads off the tiles mid-spin,
 * and the tile that wins is already the card the reward screen opens on.
 */
const ReelCard = ({ item }: { item: StripItem }) => {
  const color = RARITY_STYLES[item.def.rarity].baseColor;
  return (
    <div
      className='relative flex h-32 w-[98px] items-center justify-center overflow-hidden rounded-[9px] sm:h-[172px] sm:w-[134px]'
      style={{
        backgroundColor: "#111116",
        backgroundImage: `linear-gradient(160deg, ${color}40 0%, #111116 62%)`,
        border: `1px solid ${color}30`,
      }}>
      <span
        aria-hidden
        className='absolute inset-x-0 top-0 h-[2px]'
        style={{
          background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
        }}
      />
      <span
        aria-hidden
        className='absolute left-2 top-2 h-[7px] w-[7px] rounded-full'
        style={{ background: color }}
      />
      {item.kind === "component" ? (
        <ComponentThumb def={item.def} className='h-16 w-[86%] sm:h-20' />
      ) : (
        <img
          src={reelImageSrc(item) ?? ""}
          alt=''
          draggable={false}
          className={
            item.kind === "guitar"
              ? "max-h-[82%] max-w-[88%] object-contain"
              : "max-h-[70%] max-w-[74%] object-contain"
          }
        />
      )}
    </div>
  );
};

/** A reel card's size at each tile width (see the classes on `ReelCard`). */
const reelCardSize = (tileWidth: number) =>
  tileWidth < 150 ? { width: 98, height: 128 } : { width: 134, height: 172 };
/** How big the winning card stands once landed: the centre tile's scale times the landing pop. */
const LANDED_SCALE = 1.32 * 1.14;

interface CaseReelProps {
  strip: StripItem[];
  winIndex: number;
  /** The case's art, knocked while the reel's images load. */
  caseImage?: string;
  /** The image the reward screen opens on, fetched during the knocks as well. */
  rewardImage?: string | null;
  /** The opening's root, which carries the stage light (see `stageLight`). */
  stageRef?: RefObject<HTMLElement | null>;
  /**
   * The pull has a card on the reward screen: instead of a long hold, its tile
   * leaves the drum and the card grows out of where it was.
   */
  flyOut?: boolean;
  /**
   * The drum has stopped and held the pull long enough: show the reward. With
   * `flyOut`, `from` is where the winning tile was on screen.
   */
  onFinished: (from?: DOMRect) => void;
}

/**
 * The opening itself.
 *
 * The case is knocked three times, each harder, with white light leaking out of
 * it (white: the colour would give the pull away), while every image on the
 * reel is fetched and decoded. Then it bursts and the drum unrolls out of its
 * middle and spins past a pointer onto the pull.
 *
 * The spin runs outside React. One animation frame loop writes the strip's
 * offset and each visible tile's turn straight onto the DOM, and the target is
 * fixed when the spin starts, so nothing the page re-renders meanwhile can
 * restart or jolt it. Images are decoded before the first frame, so none of
 * them decodes mid-spin.
 *
 * What it shows means something: the tiles are cards in their rarity's colour,
 * the drum spins on black over a plain white pool of light (the colour waits
 * for the pull), the flapper ticks for every item —
 * higher and lighter at speed, lower and heavier as the drum slows — the name
 * under the drum becomes readable as it slows down, and an Epic or better pull
 * lands with a flash, a ring and (Legendary up) a jolt. Every pull lands with
 * rays in its colour bursting behind it, as strong as it is rare. A tap brakes
 * the spin.
 */
export const CaseReel = ({
  strip,
  winIndex,
  caseImage,
  rewardImage,
  stageRef,
  flyOut = false,
  onFinished,
}: CaseReelProps) => {
  const labels = useArsenalLabels();
  const { t } = labels;
  const [spinning, setSpinning] = useState(false);
  // The pull has landed: the rays burst behind its tile.
  const [landed, setLanded] = useState(false);
  const [tileWidth] = useState(() =>
    reelTileWidth(typeof window === "undefined" ? 1024 : window.innerWidth),
  );

  const caseRef = useRef<HTMLImageElement>(null);
  const leakRef = useRef<HTMLDivElement>(null);
  const reelRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const flapRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const rarityRef = useRef<HTMLSpanElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const brakeRef = useRef<(() => void) | null>(null);
  const finishedRef = useRef(onFinished);
  const labelsRef = useRef(labels);

  useEffect(() => {
    finishedRef.current = onFinished;
    labelsRef.current = labels;
  });

  const winRarity = strip[winIndex].def.rarity;
  const winColor = RARITY_STYLES[winRarity].baseColor;

  // 1. The knocks, while the art loads, and the burst.
  useEffect(() => {
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // The shut case stands in plain white light: the colour comes with the pull.
    whiteStage(stageRef?.current ?? null);

    const urls = [
      ...new Set(
        [...strip.map(reelImageSrc), rewardImage].filter((src): src is string =>
          Boolean(src),
        ),
      ),
    ];

    // Each knock shakes the case further and lets a little more light out.
    for (let n = 0; n < KNOCK_COUNT; n++) {
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          caseSounds.knock(n);
          const a = 4 + n * 4;
          const r = 2 + n * 2.2;
          caseRef.current?.animate?.(
            [
              { transform: "none" },
              {
                transform: `translate(${-a}px, ${-a * 0.4}px) rotate(${-r}deg) scale(${1 + n * 0.02})`,
              },
              {
                transform: `translate(${a}px, ${-a * 0.7}px) rotate(${r}deg) scale(${1 + n * 0.03})`,
              },
              {
                transform: `translate(${-a * 0.5}px, 0) rotate(${-r * 0.5}deg) scale(${1 + n * 0.02})`,
              },
              { transform: "none" },
            ],
            { duration: 260, easing: "ease-out" },
          );
          leakRef.current?.animate?.(
            [
              {
                opacity: [0, 0.25, 0.45][n],
                transform: `scale(${0.7 + n * 0.12})`,
              },
              {
                opacity: [0.08, 0.16, 0.28][n],
                transform: `scale(${0.75 + n * 0.12})`,
              },
            ],
            { duration: 300, easing: "ease-out", fill: "forwards" },
          );
        }, n * KNOCK_GAP_MS),
      );
    }

    void Promise.all([
      preloadImages(urls, PRELOAD_CAP_MS),
      wait(BURST_AT_MS),
    ]).then(() => {
      if (cancelled) return;
      // The burst: a white flash out of the case's middle, and the case is gone.
      caseSounds.burst();
      leakRef.current?.animate?.(
        [
          { opacity: 0.9, transform: "scale(1.1)" },
          { opacity: 0, transform: "scale(2.2)" },
        ],
        { duration: 420, easing: "ease-out", fill: "forwards" },
      );
      caseRef.current?.animate?.(
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(1.16)" },
        ],
        { duration: 240, easing: "ease-out", fill: "forwards" },
      );
      timers.push(
        setTimeout(() => {
          if (!cancelled) setSpinning(true);
        }, UNROLL_DELAY_MS),
      );
    });

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [strip, rewardImage, stageRef]);

  // 2. The spin, the ratchet back onto the pull, and the landing.
  useEffect(() => {
    if (!spinning) return undefined;
    const reel = reelRef.current;
    const stripEl = stripRef.current;
    const readout = readoutRef.current;
    if (!reel || !stripEl || !readout) return undefined;

    const tiles = Array.from(stripEl.children) as HTMLElement[];
    const viewport = reel.offsetWidth;
    const w = tileWidth;
    const target = reelTarget(winIndex, viewport, w, Math.random() * 2 - 1);
    const over = w * OVERSHOOT;
    const looks: string[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    let x = 0;
    let prevX = 0;
    let prevNow = performance.now();
    let lastIndex = -1;
    let from = 0;
    let total = SPIN_MS;
    let start = performance.now();
    let settling = false;
    let frameId = 0;

    const layout = (now: number) => {
      const first = Math.max(0, Math.floor(x / w) - 1);
      const last = Math.min(tiles.length - 1, Math.ceil((x + viewport) / w));
      for (let i = first; i <= last; i++) {
        const look = reelTileLook((i * w + w / 2 - (x + viewport / 2)) / w);
        const transform = `translateY(${look.y}px) perspective(700px) rotateY(${look.rotateY}deg) scale(${look.scale})`;
        looks[i] = transform;
        tiles[i].style.transform = transform;
        tiles[i].style.opacity = String(look.opacity);
      }
      stripEl.style.transform = `translate3d(${-x}px, 0, 0)`;

      const speed = reelSpeed(x - prevX, now - prevNow);
      prevX = x;
      prevNow = now;

      const index = reelIndexAt(x, viewport, w);
      if (index !== lastIndex) {
        if (lastIndex !== -1) {
          caseSounds.tick(speed);
          flapRef.current?.animate?.(
            [
              { transform: `rotate(${flapAngle(speed)}deg)` },
              { transform: "rotate(0deg)" },
            ],
            { duration: 110 + (1 - speed) * 120, easing: "ease-out" },
          );
        }
        lastIndex = index;
        const item = strip[index];
        if (item) {
          const color = RARITY_STYLES[item.def.rarity].baseColor;
          if (rarityRef.current) {
            rarityRef.current.textContent = labelsRef.current.rarity(
              item.def.rarity,
            );
            rarityRef.current.style.color = readableText(color) ?? color;
          }
          if (nameRef.current) nameRef.current.textContent = item.def.name;
        }
      }

      // The name only becomes readable as the drum slows down.
      readout.style.opacity = String(
        Math.max(0.25, Math.min(1, 1.2 - speed * 1.33)),
      );
    };

    // The drum clears away around the pull's tile, which stays put until the
    // reward screen's card takes its place — same spot, same size — and grows.
    const flyAway = () => {
      const fade = (el: Element | null) =>
        el?.animate?.(
          [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }],
          {
            duration: FLY_OUT_MS,
            fill: "forwards",
          },
        );
      tiles.forEach((tile, i) => i !== winIndex && fade(tile));
      fade(readout);
      fade(ringRef.current);
      timers.push(
        setTimeout(
          () =>
            finishedRef.current(
              tiles[winIndex]?.firstElementChild?.getBoundingClientRect(),
            ),
          FLY_OUT_MS,
        ),
      );
    };

    const land = () => {
      brakeRef.current = null;
      if (hintRef.current) hintRef.current.style.visibility = "hidden";
      readout.style.opacity = "1";
      // The colour arrives with the pull: rays burst behind its tile.
      setLanded(true);
      caseSounds.reveal(winRarity);

      tiles.forEach((tile, i) => {
        if (!looks[i] || i === winIndex) return;
        const away = i < winIndex ? -34 : 34;
        tile.animate?.(
          [
            { opacity: tile.style.opacity, transform: looks[i] },
            { opacity: 0.1, transform: `translateX(${away}px) ${looks[i]}` },
          ],
          {
            duration: 420,
            easing: "cubic-bezier(.16,1,.3,1)",
            fill: "forwards",
          },
        );
      });
      tiles[winIndex]?.animate?.(
        [
          { transform: looks[winIndex] },
          { transform: `${looks[winIndex]} scale(1.22)` },
          { transform: `${looks[winIndex]} scale(1.14)` },
        ],
        {
          duration: 420,
          easing: "cubic-bezier(.34,1.56,.64,1)",
          fill: "forwards",
        },
      );
      // The winning card's edge lights up in its rarity.
      tiles[winIndex]?.firstElementChild?.animate?.(
        [
          { boxShadow: `0 0 0 0 ${winColor}00` },
          { boxShadow: `0 0 0 2px ${winColor}` },
        ],
        { duration: 260, easing: "ease-out", fill: "forwards" },
      );
      readout.animate?.(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.12)" },
          { transform: "scale(1)" },
        ],
        { duration: 360, easing: "ease-out" },
      );

      if (isAtLeast(winRarity, "Epic")) {
        const legendary = isAtLeast(winRarity, "Legendary");
        flashRef.current?.animate?.(
          [{ opacity: legendary ? 0.4 : 0.25 }, { opacity: 0 }],
          { duration: 650, easing: "ease-out" },
        );
        ringRef.current?.animate?.(
          [
            { opacity: 0.9, transform: "translate(-50%, -50%) scale(0.92)" },
            { opacity: 0, transform: "translate(-50%, -50%) scale(1.35)" },
          ],
          { duration: 750, easing: "ease-out", fill: "forwards" },
        );
        if (legendary) {
          reel.animate?.(
            [
              { transform: "none" },
              { transform: "translate(-7px, 3px)" },
              { transform: "translate(6px, -3px)" },
              { transform: "translate(-4px, 2px)" },
              { transform: "none" },
            ],
            { duration: 320 },
          );
        }
      }

      // The hold before the reward; a tap cuts it short.
      const next = flyOut ? flyAway : () => finishedRef.current();
      const hold = setTimeout(
        () => {
          brakeRef.current = null;
          next();
        },
        flyOut ? FLY_HOLD_MS : reelHoldMs(winRarity),
      );
      timers.push(hold);
      brakeRef.current = () => {
        brakeRef.current = null;
        clearTimeout(hold);
        next();
      };
    };

    const frame = (now: number) => {
      if (!settling) {
        const p = Math.min(1, (now - start) / total);
        x = from + (target + over - from) * easeOutQuart(p);
        layout(now);
        if (p >= 1) {
          settling = true;
          start = now;
          caseSounds.land();
        }
        frameId = requestAnimationFrame(frame);
        return;
      }
      const p = Math.min(1, (now - start) / SETTLE_MS);
      x = target + over * (1 - easeInOutQuad(p));
      layout(now);
      if (p < 1) frameId = requestAnimationFrame(frame);
      else land();
    };

    // A tap cuts what is left of the spin down to a short stop — never longer.
    brakeRef.current = () => {
      const elapsed = performance.now() - start;
      if (settling || total - elapsed <= BRAKE_MS) return;
      from = x;
      start = performance.now();
      total = BRAKE_MS;
      brakeRef.current = null;
      // Taken up: the hint has done its job.
      hintRef.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], {
        duration: 200,
        fill: "forwards",
      });
    };

    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      timers.forEach(clearTimeout);
      brakeRef.current = null;
    };
  }, [spinning, strip, winIndex, tileWidth, winRarity, winColor, flyOut]);

  return (
    <div
      className='relative flex h-full w-full select-none flex-col items-center justify-center gap-6 overflow-hidden'
      onPointerDown={() => brakeRef.current?.()}>
      <div
        ref={flashRef}
        className='pointer-events-none absolute inset-0 z-20 opacity-0'
        style={{ background: winColor }}
      />

      <AnimatePresence>
        {!spinning && caseImage && (
          <motion.div
            key='case'
            className='absolute inset-0 flex items-center justify-center'
            // Kept on screen while the burst plays out, then gone.
            exit={{ opacity: 0, transition: { delay: 0.3, duration: 0.12 } }}>
            {/* White light leaking out of the case — never the pull's colour,
                which would give it away. */}
            <div
              ref={leakRef}
              aria-hidden
              className='pointer-events-none absolute h-[360px] w-[360px] rounded-full opacity-0'
              style={{
                background:
                  "radial-gradient(closest-side, rgba(255,255,255,0.55), rgba(255,255,255,0.12) 55%, transparent)",
              }}
            />
            <div className='relative flex w-[min(340px,74%)] justify-center'>
              {/* The white light pooling on the floor under the case. */}
              <div
                aria-hidden
                className='pointer-events-none absolute -bottom-6 left-1/2 w-[120%] -translate-x-1/2'
                style={{ ...STAGE_POOL_STYLE, aspectRatio: STAGE_POOL_ASPECT }}
              />
              <img
                ref={caseRef}
                src={caseImage}
                alt=''
                draggable={false}
                className='relative w-full object-contain'
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {spinning && (
        <>
          <div className='relative w-full shrink-0'>
            {/* The rays bursting behind the pull as it lands. Still: the reward
                screen's rays take over at the same angle and keep turning. */}
            {landed && (
              <RewardRays
                color={winColor}
                rarity={winRarity}
                top='50%'
                size={RAYS_SIZE * REEL_RAYS_SCALE}
                still
              />
            )}
            {/* The stage light pooling on the floor under the pointer — outside
              the drum, whose edge mask would cut it off flat. */}
            <motion.div
              aria-hidden
              className='pointer-events-none absolute left-1/2 top-[calc(50%+64px)] w-[340px] -translate-x-1/2 sm:top-[calc(50%+86px)] sm:w-[420px]'
              style={{ aspectRatio: STAGE_POOL_ASPECT }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.48, ease: EASE.out }}>
              <div className='h-full w-full' style={STAGE_POOL_STYLE} />
            </motion.div>
            <motion.div
              ref={reelRef}
              className='relative h-[220px] w-full [mask-image:linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)] sm:h-[250px]'
              // The drum unrolls out of the burst case's middle.
              initial={{ clipPath: "inset(0% 50% 0% 50%)" }}
              animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
              transition={{ duration: 0.48, ease: EASE.out }}>
              {/* The shock of an Epic or better landing, in the shape of its card. */}
              <div
                ref={ringRef}
                className='pointer-events-none absolute left-1/2 top-1/2 z-10 rounded-[14px] border-[3px] opacity-0'
                style={{
                  borderColor: winColor,
                  width: reelCardSize(tileWidth).width * LANDED_SCALE,
                  height: reelCardSize(tileWidth).height * LANDED_SCALE,
                  transform: "translate(-50%, -50%)",
                }}
              />
              <div
                ref={stripRef}
                className='absolute inset-y-0 left-0 z-[5] flex will-change-transform'>
                {strip.map((item, i) => (
                  <div
                    key={i}
                    className='flex h-full shrink-0 items-center justify-center will-change-transform'
                    style={{ width: tileWidth }}>
                    <ReelCard item={item} />
                  </div>
                ))}
              </div>
              <div
                ref={flapRef}
                className='absolute left-1/2 top-0 z-30 -ml-[11px] h-[26px] w-[22px] origin-top bg-white [clip-path:polygon(0_0,100%_0,50%_100%)]'
              />
            </motion.div>
          </div>

          <div
            ref={readoutRef}
            className='flex min-h-[52px] flex-col items-center gap-0.5 px-4 text-center'>
            <span ref={rarityRef} className='text-sm font-bold' />
            <span
              ref={nameRef}
              className='font-display text-2xl font-extrabold text-zinc-50'
            />
          </div>

          <span
            ref={hintRef}
            className='absolute bottom-8 text-xs text-zinc-500'>
            {t("opening.tap_to_stop")}
          </span>
        </>
      )}
    </div>
  );
};
