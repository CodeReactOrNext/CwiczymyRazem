import { useCallback, useEffect, useRef } from "react";

/**
 * Moves a solved hunt round on once, however many callers ask. The panel that
 * moves a solved round on by itself can be mounted twice at a time — the desktop
 * view and the phone one — and each asking rolled a target of its own: the
 * second skipped a note the player never saw, banked it as missed (accuracy fell
 * in exams) and sounded its reference note over the next one.
 *
 * Asks made while the round isn't solved are ignored, and the guard opens again
 * once the board shows an unsolved round.
 */
export function useAdvanceOncePerSolve(solved: boolean, advance: () => void): () => void {
  const solvedRef = useRef(solved);
  const movedOnRef = useRef(false);
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  });
  useEffect(() => {
    solvedRef.current = solved;
    if (!solved) movedOnRef.current = false;
  }, [solved]);

  return useCallback(() => {
    if (!solvedRef.current || movedOnRef.current) return;
    movedOnRef.current = true;
    advanceRef.current();
  }, []);
}
