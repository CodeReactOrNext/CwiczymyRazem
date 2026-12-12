import { useEffect, useId, useRef } from "react";

import {
  type StartNotePhase,
  topStartNoteKey,
  useStartByNoteLive,
} from "./startByNoteStore";

/** emerald-400: the key fills from the left while the string rings. */
const FILL = "#34d399";

const KEY_ATTRIBUTE = "data-start-note-key";

const paintFill = (node: HTMLElement, progress: number) => {
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10;
  node.style.backgroundImage = percent > 0
    ? `linear-gradient(90deg, ${FILL} ${percent}%, transparent ${percent}%)`
    : "";
};

interface StartByNoteKeyOptions {
  /** Off while the key isn't up or can't be pressed. */
  enabled?: boolean;
  /** Outranks keys with less (see topStartNoteKey). */
  priority?: number;
}

/**
 * Offers a key to the open A string. While it is the one the string would
 * press, `isLive` is true (show the cue) and the element given `keyProps`
 * fills green as the string rings.
 */
export function useStartByNoteKey(
  press: () => void,
  { enabled = true, priority = 0 }: StartByNoteKeyOptions = {},
) {
  const id = useId();
  const pressRef = useRef(press);
  useEffect(() => {
    pressRef.current = press;
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const live = useStartByNoteLive.getState();
    live.register({ id, priority, press: () => pressRef.current() });
    return () => useStartByNoteLive.getState().unregister(id);
  }, [id, enabled, priority]);

  const isLive = useStartByNoteLive(
    (s) => enabled && s.listening && topStartNoteKey(s.keys)?.id === id,
  );
  const phase: StartNotePhase = useStartByNoteLive((s) => (isLive ? s.phase : "idle"));

  // Painted straight from the store, many times a second, without a render.
  // Looked up on every paint: the key can be swapped for another (Again for Start).
  useEffect(() => {
    if (!isLive) return undefined;
    // useId never holds a quote or a backslash, the only two to escape in here.
    const selector = `[${KEY_ATTRIBUTE}="${id}"]`;
    const paint = (progress: number) =>
      document.querySelectorAll<HTMLElement>(selector).forEach((node) => paintFill(node, progress));
    paint(useStartByNoteLive.getState().progress);
    const unsubscribe = useStartByNoteLive.subscribe((s) => paint(s.progress));
    return () => {
      unsubscribe();
      paint(0);
    };
  }, [id, isLive]);

  return { isLive, phase, keyProps: { [KEY_ATTRIBUTE]: id } };
}
