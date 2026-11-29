/**
 * One scale for the landing's section headings and their neighbours. Each
 * section used to carry its own copy of these classes and they had drifted
 * (three heading sizes, two leadings, eyebrows in different weights).
 * Colour is left to the section: white on the dark ones, ink on the ivory one.
 */
export const LANDING_H2 =
  "font-landingHeading text-4xl font-extrabold leading-[1.05] tracking-[-0.03em] [text-wrap:balance] sm:text-5xl lg:text-[3.5rem]";

/** The quieter second clause of a two-part heading. */
export const LANDING_H2_MUTED = "text-zinc-500";

export const LANDING_EYEBROW = "mb-5 text-sm font-bold text-cyan-400";

export const LANDING_LEAD =
  "text-lg leading-relaxed text-zinc-400 [text-wrap:pretty]";
