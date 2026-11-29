// Light falling from the ceiling, even across the whole width (no corner, so
// ultrawide looks the same), fading out by under half the area. Cyan because
// these pages are about "next", but the muted 800 shade, not the neon one; the
// light theme turns it into pale gold (cyan-800 → amber-200 in the palette).
// Alpha eases out over many stops: a two-stop fade on near-black shows bands.
// Its own file so the public footer can use it without CorridorBackdrop's icons.
const WASH_STOPS: [number, number][] = [
  [0, 0.28],
  [6, 0.23],
  [13, 0.16],
  [21, 0.1],
  [30, 0.05],
  [38, 0.02],
  [46, 0],
];

export const CORRIDOR_WASH = `linear-gradient(180deg, ${WASH_STOPS.map(
  ([at, alpha]) => `rgb(var(--c-cyan-800) / ${alpha}) ${at}%`
).join(", ")})`;

/**
 * The practice wall's doodle tile (800×800, white lines), rendered once from
 * CorridorBackdrop so public pages can tile it as a cached image instead of
 * shipping ~200 KB of inline SVG in every page's HTML. Regenerate it with
 * renderToStaticMarkup(<CorridorBackdrop page='practice' />) if the wall changes.
 */
export const CORRIDOR_DOODLES_TILE = "/images/corridor-doodles.svg";
