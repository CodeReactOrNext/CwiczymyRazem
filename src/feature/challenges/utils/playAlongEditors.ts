/**
 * Accounts that fix play-along syncs from the board and from inside a run,
 * besides any account with the admin role — the owner's, by his call
 * (2026-12-07). A uid is no secret (profile links carry it); the server
 * checks the same list before it writes anything.
 */
export const PLAY_ALONG_EDITOR_UIDS: readonly string[] = ["0YXcik777nMYX6pfpzQgygkDikh2"];

export const canEditPlayAlong = (userId: string | null | undefined, role?: string | null): boolean =>
  role === "admin" || (!!userId && PLAY_ALONG_EDITOR_UIDS.includes(userId));
