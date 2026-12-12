/**
 * Where the small picture of a running take goes on screen.
 *
 * A video take films parts of the window (the tab, the score), so the picture
 * must stay off them or it would end up in its own recording. It also keeps
 * clear of the session's bottom bar. It starts in the bottom-right corner and
 * climbs above whatever is in the way, then tries the left side.
 */
import type { Box, Size } from "./takeFrame";

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** A spot of `size` inside `viewport` that touches none of `avoid`, or null when there is none. */
export function placeLivePreview(size: Size, viewport: Size, avoid: readonly Box[], margin = 16): Box | null {
  if (size.width + margin * 2 > viewport.width || size.height + margin * 2 > viewport.height) return null;
  for (const side of ["right", "left"] as const) {
    const x = side === "right" ? viewport.width - margin - size.width : margin;
    let y = viewport.height - margin - size.height;
    // Each step climbs over at least one box, so this ends.
    for (let step = 0; step <= avoid.length && y >= margin; step++) {
      const box = { x, y, ...size };
      const inTheWay = avoid.filter((other) => overlaps(box, other));
      if (inTheWay.length === 0) return box;
      y = Math.min(...inTheWay.map((other) => other.y)) - margin - size.height;
    }
  }
  return null;
}
