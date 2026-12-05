/**
 * The return path with a note that a practice session started from a roadmap
 * step was finished — so the step ticks its exercise or song off by itself
 * and counts the session, instead of waiting for a tap. Any other return path
 * comes back unchanged.
 */
export const markStepPracticed = (
  returnTo: string | undefined,
  kind: "exercise" | "song",
): string | undefined => {
  if (!returnTo) return returnTo;
  if (!/[?&]roadmapId=/.test(returnTo) || !/[?&]step=/.test(returnTo)) {
    return returnTo;
  }
  if (/[?&]practiced=/.test(returnTo)) return returnTo;
  return `${returnTo}&practiced=${kind}`;
};
