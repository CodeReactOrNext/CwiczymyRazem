/**
 * Frames held back until their moment: each is copied into a canvas of the
 * ring as it arrives, stamped, and handed out once the time it was stamped
 * with has come round on the take's schedule. The ring reuses its canvases,
 * so it has to be long enough for the longest hold.
 */

export interface FrameRing {
  /** Copies a frame in — `draw` paints it onto the ring's next canvas. */
  push(draw: (ctx: CanvasRenderingContext2D) => void, stampMs: number): void;
  /** The newest frame stamped at or before `wallMs`, or null when none is that old yet. */
  dueAt(wallMs: number): HTMLCanvasElement | null;
}

/** Index of the newest stamp at or before `wallMs`; -1 when none. Empty slots are NaN. */
export function newestDue(stamps: readonly number[], wallMs: number): number {
  let best = -1;
  for (let i = 0; i < stamps.length; i++) {
    const stamp = stamps[i];
    if (stamp <= wallMs && (best < 0 || stamp > stamps[best])) best = i;
  }
  return best;
}

/** Slots enough to hold frames `holdMs` at `fps`, with room for jitter. */
export function ringSlotsFor(holdMs: number, fps: number): number {
  return Math.min(48, Math.ceil(((holdMs + 120) / 1000) * fps) + 2);
}

export function createFrameRing(width: number, height: number, slots: number): FrameRing {
  const canvases: (HTMLCanvasElement | undefined)[] = [];
  const stamps: number[] = new Array(slots).fill(Number.NaN);
  let next = 0;

  return {
    push(draw, stampMs) {
      let canvas = canvases[next];
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvases[next] = canvas;
      }
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      draw(ctx);
      stamps[next] = stampMs;
      next = (next + 1) % slots;
    },
    dueAt(wallMs) {
      const index = newestDue(stamps, wallMs);
      return index < 0 ? null : canvases[index] ?? null;
    },
  };
}
