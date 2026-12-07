import { useSyncExternalStore } from "react";

/**
 * The accent-grid entry sounding now. Kept out of React state on purpose: the
 * metronome lives at the top of a practice session, so a state update on every
 * click re-rendered the whole session — both of its views — at the click's
 * rate. Only the few things that ring the current entry subscribe to it.
 */
export interface MetronomeBeat {
  get(): number;
  subscribe(onChange: () => void): () => void;
}

export interface MetronomeBeatSource extends MetronomeBeat {
  set(beat: number): void;
}

export function createMetronomeBeat(): MetronomeBeatSource {
  let beat = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => beat,
    set(next) {
      if (next === beat) return;
      beat = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}

const noBeat: MetronomeBeat = { get: () => 0, subscribe: () => () => undefined };

/** The entry sounding now; re-renders only the component that asks. */
export function useMetronomeBeat(beat: MetronomeBeat | undefined): number {
  const source = beat ?? noBeat;
  return useSyncExternalStore(source.subscribe, source.get, source.get);
}
