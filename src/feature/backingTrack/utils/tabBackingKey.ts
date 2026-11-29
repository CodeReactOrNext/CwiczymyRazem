/**
 * Where the desktop keeps the recording of a tab practised on its own, from
 * My Tabs rather than from a song: the same per-machine store a song's
 * recording uses (electron/backingTrackStore.js), under the file instead of
 * the song. Prefixed, so it can never be taken for a song id.
 */
export const tabBackingKey = (fileId: string): string => `tab_${fileId.replace(/[^A-Za-z0-9_-]/g, "_")}`;
