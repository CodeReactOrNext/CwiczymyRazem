"use client";

import { cn } from "assets/lib/utils";
import { isAtLeast } from "feature/arsenal/utils/pity";
import { motion } from "framer-motion";
import { EASE } from "lib/motion/motion";

import type { GuitarRarity } from "../../types/arsenal.types";

/**
 * How strongly the rays shine behind a pull: barely there for the plainest,
 * full for an Epic and up — the light says how good the pull is.
 */
export const RAYS_STRENGTH: Record<GuitarRarity, number> = {
  Common: 0.18,
  Uncommon: 0.28,
  Rare: 0.45,
  Epic: 0.75,
  Legendary: 0.95,
  Mythic: 1,
  "Custom Shop": 1,
};

/** The full size of the rays, in px; the reel shows them at `REEL_RAYS_SCALE`. */
export const RAYS_SIZE = 1400;
export const REEL_RAYS_SCALE = 0.75;

/** The rarity colour lightened towards white: on black a darkened one turns to mud. */
const lit = (color: string, share: number, alpha: number) =>
  `color-mix(in srgb, color-mix(in srgb, ${color} ${share}%, #fff) ${alpha}%, transparent)`;

/**
 * Sixteen rays with soft edges (each fades out and back in over a few degrees,
 * so the conic gradient never shows a jagged edge), and a soft core behind the
 * item. Tuned on rendered frames: short enough to fade out well before the
 * screen's keys, and lightened so gold never goes olive.
 */
export const raysBackground = (color: string) =>
  [
    `radial-gradient(closest-side, ${lit(color, 50, 50)} 0%, transparent 20%)`,
    `repeating-conic-gradient(from 0deg, ${lit(color, 75, 58)} 0deg 8deg, transparent 11.5deg 19deg, ${lit(color, 75, 58)} 22.5deg)`,
  ].join(", ");

/** Fades the rays out from the centre: full near the item, gone at under half the size. */
const RAYS_MASK =
  "radial-gradient(closest-side, #000 5%, rgba(0, 0, 0, 0.55) 26%, transparent 47%)";

interface RewardRaysProps {
  color: string;
  rarity: GuitarRarity;
  /** Seconds before they come in. */
  delay?: number;
  /** Where the centre sits, vertically, in the positioned parent. */
  top?: string;
  /** Size in px (square). */
  size?: number;
  /** No turning: reduced motion, or the reel's short landing (so the reward's rays pick up at the same angle). */
  still?: boolean;
  /**
   * Already shining: carried over from the reel's landing, so they do not fade
   * in a second time. The `[data-rays-carrier]` element inside is what gets
   * moved from where the reel showed them.
   */
  carried?: boolean;
}

/**
 * The rays behind a pull, after Duolingo's "You earned Legendary": in the
 * pull's colour, turning slowly. They burst behind the tile when the reel
 * lands, and travel with the card onto the reward screen.
 */
export const RewardRays = ({
  color,
  rarity,
  delay = 0,
  top = "var(--rays-y, 42%)",
  size = RAYS_SIZE,
  still = false,
  carried = false,
}: RewardRaysProps) => (
  <motion.div
    aria-hidden
    className='pointer-events-none absolute left-1/2'
    style={{ top, width: size, height: size, x: "-50%", y: "-50%" }}
    initial={carried ? false : { opacity: 0, scale: 0.6 }}
    animate={{ opacity: RAYS_STRENGTH[rarity], scale: 1 }}
    transition={{ delay, duration: 0.8, ease: EASE.out }}>
    <div data-rays-carrier className='h-full w-full'>
      <div
        className={cn(
          "h-full w-full",
          !still && "animate-[spin_48s_linear_infinite]",
        )}
        style={{
          background: raysBackground(color),
          WebkitMaskImage: RAYS_MASK,
          maskImage: RAYS_MASK,
        }}
      />
    </div>
  </motion.div>
);

/** Where the sparkles sit round the card, and how big they are. */
const SPARKLES = [
  { className: "-right-3 -top-6", size: 20, delay: 0 },
  { className: "-left-4 top-[28%]", size: 12, delay: 0.5 },
  { className: "-right-6 top-[46%]", size: 10, delay: 0.9 },
];

/** A four-pointed sparkle. */
const Sparkle = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox='0 0 24 24' fill='#fff'>
    <path d='M12 0Q12 12 24 12Q12 12 12 24Q12 12 0 12Q12 12 12 0Z' />
  </svg>
);

interface RewardSparklesProps {
  rarity: GuitarRarity;
  /** Seconds before the first one shows: once the card has arrived. */
  delay: number;
  still?: boolean;
}

/** A few sparkles round the card of an Epic or better; nothing below that. */
export const RewardSparkles = ({
  rarity,
  delay,
  still = false,
}: RewardSparklesProps) => {
  if (!isAtLeast(rarity, "Epic")) return null;
  return (
    <>
      {SPARKLES.map((s) => (
        <motion.span
          key={s.className}
          aria-hidden
          className={cn("pointer-events-none absolute z-30", s.className)}
          initial={{ opacity: 0, scale: 0 }}
          animate={
            still
              ? { opacity: 1, scale: 1 }
              : { opacity: [0, 1, 0.55, 1], scale: [0, 1.15, 0.8, 1] }
          }
          transition={
            still
              ? { delay: delay + s.delay }
              : {
                  delay: delay + s.delay,
                  duration: 1.4,
                  ease: "easeInOut",
                  repeat: Infinity,
                  repeatType: "mirror",
                  repeatDelay: 1.2,
                }
          }>
          <Sparkle size={s.size} />
        </motion.span>
      ))}
    </>
  );
};
