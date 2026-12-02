import type { CSSProperties } from "react";

/**
 * The quiet light under the knocked case and the spinning drum: a bright,
 * plain-white pool on the floor, and nothing else — the drum spins on black.
 * The colour comes only when the pull lands, as rays (`RewardRays`).
 *
 * The pool reads its colour and strength from CSS variables on the opening's
 * root, set by `whiteStage`, so it needs no React state.
 */

const WHITE = "#f4f4f5";
/** How bright the white pool is. */
export const WHITE_LIGHT = 0.5;

/** Lights the floor in plain white: the colour waits for the pull. */
export const whiteStage = (stage: HTMLElement | null) => {
  if (!stage) return;
  stage.style.setProperty("--stage-c", WHITE);
  stage.style.setProperty("--stage-k", String(WHITE_LIGHT));
};

const fade = (colour: string, alpha: number) =>
  `color-mix(in srgb, ${colour} ${alpha}%, transparent)`;
const tint = `color-mix(in srgb, var(--stage-c, ${WHITE}) 55%, #fff)`;

/**
 * The pool of light on the floor: a bright, defined ellipse, white at its core.
 * Give it `STAGE_POOL_ASPECT` and a width.
 */
export const STAGE_POOL_STYLE: CSSProperties = {
  background: `radial-gradient(closest-side, ${fade("#fff", 90)} 0%, ${fade(tint, 62)} 55%, transparent 100%)`,
  filter: "blur(3px)",
  opacity: "var(--stage-k, 0)",
};
export const STAGE_POOL_ASPECT = "6 / 1";
