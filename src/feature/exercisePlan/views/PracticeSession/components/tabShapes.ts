// The tab's note keys, as bitmaps painted once.
//
// A canvas drawn by the GPU smooths a shape's edge in three steps of cover (25,
// 50 and 75%), which shows as a faint saw on a corner of a few pixels. Painted
// on the CPU the same corner gets its full range, so a key is painted there,
// kept, and blitted, for about what filling its outlines every frame cost.

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Sprite = ImageBitmap | OffscreenCanvas;

const CACHE_MAX = 512;
/** A shape wider than this (device px) is drawn straight: too many widths, too big to keep. */
const SPRITE_MAX_PX = 320;

// Keyed by fill, then edge, then size: no key string to build for every note.
const sprites = new Map<string, Map<string, Map<number, Sprite>>>();
let spriteCount = 0;

export function clearShapes() {
  sprites.clear();
  spriteCount = 0;
}

/** `v` moved to a whole device pixel, on a board drawn at `scale`. */
export const snapToPixel = (v: number, scale: number) => Math.round(v * scale) / scale;

/** Appends a rounded rectangle to the current path. */
export function roundedPath(c: Context, x: number, y: number, w: number, h: number, r: number) {
  if (w <= 0 || h <= 0) return;
  const cr = Math.max(0, Math.min(r, h / 2, w / 2));
  c.moveTo(x + cr, y);
  c.lineTo(x + w - cr, y);
  c.arcTo(x + w, y, x + w, y + cr, cr);
  c.lineTo(x + w, y + h - cr);
  c.arcTo(x + w, y + h, x + w - cr, y + h, cr);
  c.lineTo(x + cr, y + h);
  c.arcTo(x, y + h, x, y + h - cr, cr);
  c.lineTo(x, y + cr);
  c.arcTo(x, y, x + cr, y, cr);
  c.closePath();
}

/**
 * The edge is what shows of a larger shape behind the face, not a stroke: the
 * two corners share a centre, so no face colour gets out past the edge.
 */
function paintShape(c: Context, x: number, y: number, w: number, h: number, r: number, fill: string, edge: string, edgeW: number) {
  c.beginPath();
  roundedPath(c, x, y, w, h, r);
  if (!edge) {
    c.fillStyle = fill;
    c.fill();
    return;
  }
  const inner = () => roundedPath(c, x + edgeW, y + edgeW, w - edgeW * 2, h - edgeW * 2, r - edgeW);
  c.fillStyle = edge;
  if (!fill) {
    inner();
    c.fill("evenodd");
    return;
  }
  c.fill();
  c.beginPath();
  inner();
  c.fillStyle = fill;
  c.fill();
}

/** The shape as a bitmap, all sizes in device pixels; null where it has to be drawn straight. */
function shapeSprite(w: number, h: number, r: number, fill: string, edge: string, edgeW: number): Sprite | null {
  if (w > SPRITE_MAX_PX || h > SPRITE_MAX_PX || typeof OffscreenCanvas === "undefined") return null;
  // Quarter pixels are fine enough to tell two corners apart.
  const r4 = Math.round(r * 4);
  const size = ((w * 512 + h) * 1024 + r4) * 32 + edgeW;
  const cached = sprites.get(fill)?.get(edge)?.get(size);
  if (cached) return cached;

  const canvas = new OffscreenCanvas(w, h);
  // Read often: what keeps the canvas, and so its edges, off the GPU.
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  paintShape(c, 0, 0, w, h, r4 / 4, fill, edge, edgeW);
  // A bitmap never changes, so it is sent to the GPU once.
  const sprite = typeof canvas.transferToImageBitmap === "function" ? canvas.transferToImageBitmap() : canvas;

  if (spriteCount >= CACHE_MAX) clearShapes();
  let byEdge = sprites.get(fill);
  if (!byEdge) sprites.set(fill, (byEdge = new Map()));
  let bySize = byEdge.get(edge);
  if (!bySize) byEdge.set(edge, (bySize = new Map()));
  bySize.set(size, sprite);
  spriteCount++;
  return sprite;
}

/**
 * Draws a rounded rectangle whose corner (x, y) stands on a whole device pixel
 * of a board drawn at `scale`; its size is rounded to whole pixels here. With an
 * `edge`, its outer `edgeW` is in that colour; with no `fill`, it is the edge alone.
 */
export function drawShape(
  c: Context, scale: number,
  x: number, y: number, w: number, h: number, r: number,
  fill: string, edge = "", edgeW = 0,
) {
  if (w <= 0 || h <= 0) return;
  const wPx = Math.max(1, Math.round(w * scale));
  const hPx = Math.max(1, Math.round(h * scale));
  const edgePx = edge ? Math.max(1, Math.round(edgeW * scale)) : 0;
  const sprite = shapeSprite(wPx, hPx, r * scale, fill, edge, edgePx);
  if (sprite) c.drawImage(sprite, x, y, wPx / scale, hPx / scale);
  else paintShape(c, x, y, wPx / scale, hPx / scale, r, fill, edge, edgePx / scale);
}

/**
 * Draws a bar from x0 to x1 with a round right end, as a note's tail: the end
 * alone is a bitmap, so a bar costs the same whatever its length. x1 and y stand
 * on whole device pixels.
 */
export function drawBar(c: Context, scale: number, x0: number, x1: number, y: number, h: number, fill: string) {
  const hPx = Math.max(1, Math.round(h * scale));
  const capPx = Math.ceil(hPx / 2);
  const capX = x1 - capPx / scale;
  if (capX <= x0) return;
  const barH = hPx / scale;
  const sprite = shapeSprite(hPx, hPx, hPx / 2, fill, "", 0);
  c.fillStyle = fill;
  c.fillRect(x0, y, capX - x0, barH);
  if (sprite) {
    c.drawImage(sprite, hPx - capPx, 0, capPx, hPx, capX, y, capPx / scale, barH);
  } else {
    c.beginPath();
    c.ellipse(capX, y + barH / 2, capPx / scale, barH / 2, 0, -Math.PI / 2, Math.PI / 2);
    c.fill();
  }
}
