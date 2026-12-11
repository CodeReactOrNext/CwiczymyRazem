/**
 * Draws the fretboard of a camera take onto its canvas: the neck once, into a
 * picture of its own, and the notes on top of it every frame.
 *
 * Colours follow the session's dark neck (ClickableFretboard): a hit is
 * emerald, a miss amber, a note nobody has judged (no mic) plain white.
 */
import type { FretMark, NeckRange } from "./fretboardMarks";
import type { Box } from "./takeFrame";

const NECK_FILL = "#1a181c";
const NECK_FILL_OVERLAY = "rgba(26, 24, 28, 0.72)";
const PANEL_OVERLAY = "rgba(9, 9, 11, 0.55)";
const FRET = "#52525b";
const NUT = "#d4d4d8";
const STRING = "#9ca3af";
const INLAY = "rgba(161, 161, 170, 0.35)";
const LABEL = "#a1a1aa";
const HIT = "#34d399";
const MISS = "#fbbf24";
const OPEN = "#f4f4f5";
const INK = "#09090b";

const SINGLE_INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];
const DOUBLE_INLAYS = [12, 24];

export interface NeckGeometry {
  /** The fingerboard itself, inside the strip. */
  board: Box;
  range: NeckRange;
  /** x of the middle of fret `fret`'s space (fret 0 = just behind the nut). */
  fretCenter: (fret: number) => number;
  /** x of the wire that closes fret `fret`. */
  fretWire: (fret: number) => number;
  /** y of string `string` (1 = high e, at the top as in the tab). */
  stringY: (string: number) => number;
  /** A note's radius. */
  noteRadius: number;
}

/** Where everything goes in a strip: frets evenly spaced, so a fast run reads as easily at the twelfth as at the third. */
export function neckGeometry(strip: Box, range: NeckRange): NeckGeometry {
  const padX = Math.round(strip.width * 0.03);
  const padTop = Math.round(strip.height * 0.08);
  const labelSpace = Math.round(strip.height * 0.14);
  const board: Box = {
    x: strip.x + padX,
    y: strip.y + padTop,
    width: strip.width - padX * 2,
    height: strip.height - padTop - labelSpace - Math.round(strip.height * 0.04),
  };
  // An open string sits in a slot of its own left of the nut; from a higher
  // position the first space is the fret below the lowest note.
  const slots = range.hi - range.lo + (range.lo === 0 ? 1 : 0);
  const slot = board.width / slots;
  const first = range.lo === 0 ? 0 : range.lo;
  const fretWire = (fret: number) => board.x + (fret - first + (range.lo === 0 ? 1 : 0)) * slot;
  const fretCenter = (fret: number) => (fret === 0 && range.lo === 0 ? board.x + slot / 2 : fretWire(fret) - slot / 2);
  const stringGap = board.height / 6;
  const stringY = (string: number) => board.y + stringGap * (string - 0.5);
  return {
    board,
    range,
    fretCenter,
    fretWire,
    stringY,
    // Chords on neighbouring strings must not run into one another.
    noteRadius: Math.min(slot * 0.36, stringGap * 0.48),
  };
}

function roundedRect(ctx: CanvasRenderingContext2D, box: Box, radius: number) {
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, radius);
}

/** The neck without notes: drawn once per take, then copied under every frame. */
export function drawNeck(ctx: CanvasRenderingContext2D, strip: Box, geo: NeckGeometry, overlay: boolean): void {
  const { board, range } = geo;
  if (overlay) {
    ctx.fillStyle = PANEL_OVERLAY;
    roundedRect(ctx, strip, 18);
    ctx.fill();
  }
  ctx.fillStyle = overlay ? NECK_FILL_OVERLAY : NECK_FILL;
  roundedRect(ctx, board, 8);
  ctx.fill();

  const top = board.y + board.height * 0.04;
  const height = board.height * 0.92;
  for (let fret = Math.max(1, range.lo); fret <= range.hi; fret++) {
    ctx.fillStyle = FRET;
    ctx.fillRect(Math.round(geo.fretWire(fret)) - 1, top, 3, height);
  }
  if (range.lo === 0) {
    ctx.fillStyle = NUT;
    ctx.fillRect(Math.round(geo.fretWire(0)) - 3, board.y, 7, board.height);
  }

  const dot = Math.max(4, geo.noteRadius * 0.32);
  ctx.fillStyle = INLAY;
  for (let fret = Math.max(1, range.lo); fret <= range.hi; fret++) {
    const x = geo.fretCenter(fret);
    const ys = SINGLE_INLAYS.includes(fret)
      ? [board.y + board.height / 2]
      : DOUBLE_INLAYS.includes(fret)
        ? [geo.stringY(2), geo.stringY(5)].map((y) => y + board.height / 12)
        : [];
    for (const y of ys) {
      ctx.beginPath();
      ctx.arc(x, y, dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let string = 1; string <= 6; string++) {
    ctx.fillStyle = STRING;
    ctx.globalAlpha = 0.8;
    const thickness = 1 + (string - 1) * 0.45;
    ctx.fillRect(board.x, Math.round(geo.stringY(string) - thickness / 2), board.width, thickness);
  }
  ctx.globalAlpha = 1;

  // Position markers under the neck, so a viewer can tell the fifth fret from the seventh.
  ctx.fillStyle = LABEL;
  ctx.font = `600 ${Math.round(geo.noteRadius * 0.8)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const labelY = board.y + board.height + strip.height * 0.035;
  for (let fret = Math.max(1, range.lo); fret <= range.hi; fret++) {
    if (SINGLE_INLAYS.includes(fret) || DOUBLE_INLAYS.includes(fret)) ctx.fillText(String(fret), geo.fretCenter(fret), labelY);
  }
}

const FILL: Record<FretMark["state"], string> = { hit: HIT, miss: MISS, open: OPEN };

/** The notes, over a neck already drawn. */
export function drawMarks(ctx: CanvasRenderingContext2D, geo: NeckGeometry, marks: readonly FretMark[]): void {
  const r = geo.noteRadius;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round(r * 0.95)}px Inter, system-ui, sans-serif`;
  // From a higher position the first space on the neck is the fret above `lo`.
  const lowest = geo.range.lo === 0 ? 0 : geo.range.lo + 1;
  for (const mark of marks) {
    if (mark.fret < lowest || mark.fret > geo.range.hi) continue;
    const x = geo.fretCenter(mark.fret);
    const y = geo.stringY(mark.string);
    const color = FILL[mark.state];
    ctx.beginPath();
    ctx.arc(x, y, mark.phase === "now" ? r : r * 0.9, 0, Math.PI * 2);
    if (mark.phase === "next") {
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.strokeStyle = OPEN;
      ctx.stroke();
      ctx.fillStyle = OPEN;
    } else {
      ctx.globalAlpha = mark.phase === "now" ? 1 : 0.85 * mark.alpha;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = INK;
    }
    ctx.fillText(String(mark.fret), x, y + r * 0.04);
  }
  ctx.globalAlpha = 1;
}
