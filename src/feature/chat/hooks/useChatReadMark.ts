import {
  type ChatReadMarks,
  saveChatReads,
  subscribeChatReads,
} from "feature/chat/services/chatReadService";
import {
  chatReadKey,
  readChatLastRead,
  writeChatLastRead,
} from "feature/chat/utils/chatReadMark";
import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";

/** Read marks go up in one write a moment after the last move, and at once when the page hides. */
const SAVE_DELAY_MS = 2_000;
/** How long a room waits for the profile before it opens on what this browser remembers. */
const READY_TIMEOUT_MS = 2_000;

interface ChatReadState {
  uid: string | null;
  /** The profile has answered (or given up): rooms may now decide where they open. */
  ready: boolean;
  marks: ChatReadMarks;
}

/**
 * Every view of every room reads the same marks — the drawer, the Home feed, the guild page,
 * the unread dots — so reading in one is reading in all of them. The profile doc keeps them
 * in step across devices.
 */
export const useChatReadStore = create<ChatReadState>()(() => ({
  uid: null,
  ready: false,
  marks: {},
}));

/** Marks only ever move forward: a stale device can't send a room back to unread. */
const latest = (base: ChatReadMarks, next: ChatReadMarks): ChatReadMarks => {
  const merged = { ...base };
  for (const [key, time] of Object.entries(next)) {
    if (!(merged[key] >= time)) merged[key] = time;
  }
  return merged;
};

let unsubscribe: (() => void) | null = null;
let readyTimer: ReturnType<typeof setTimeout> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pending: ChatReadMarks = {};

const flush = () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const { uid } = useChatReadStore.getState();
  if (!uid || Object.keys(pending).length === 0) return;
  const batch = pending;
  pending = {};
  saveChatReads(uid, batch).catch(() => {
    // Offline or refused: keep it for the next move to carry up.
    pending = latest(batch, pending);
  });
};

const flushWhenHidden = () => {
  if (document.visibilityState === "hidden") flush();
};

/** Drops the listener and the marks: a sign-out, a different player, a fresh test. */
export const stopChatReads = () => {
  flush();
  unsubscribe?.();
  unsubscribe = null;
  if (readyTimer) clearTimeout(readyTimer);
  readyTimer = null;
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", flushWhenHidden);
    window.removeEventListener("pagehide", flush);
  }
  useChatReadStore.setState({ uid: null, ready: false, marks: {} });
};

export const startChatReads = (uid: string) => {
  if (useChatReadStore.getState().uid === uid) return;
  stopChatReads();
  useChatReadStore.setState({ uid, ready: false, marks: {} });
  const giveUp = () => useChatReadStore.setState({ ready: true });
  readyTimer = setTimeout(giveUp, READY_TIMEOUT_MS);
  unsubscribe = subscribeChatReads(
    uid,
    (remote) => {
      if (readyTimer) clearTimeout(readyTimer);
      readyTimer = null;
      useChatReadStore.setState((state) => ({
        ready: true,
        marks: latest(state.marks, remote),
      }));
    },
    giveUp,
  );
  document.addEventListener("visibilitychange", flushWhenHidden);
  window.addEventListener("pagehide", flush);
};

export const markChatRead = (chatPath: string, uid: string, time: number) => {
  const key = chatReadKey(chatPath);
  const state = useChatReadStore.getState();
  if (state.uid !== uid) return;
  if (state.marks[key] >= time) return;
  useChatReadStore.setState({ marks: { ...state.marks, [key]: time } });
  writeChatLastRead(chatPath, uid, time);
  pending = latest(pending, { [key]: time });
  if (!saveTimer) saveTimer = setTimeout(flush, SAVE_DELAY_MS);
};

/**
 * How far the player has read a room, live. `ready` turns true once the profile has answered,
 * so a room can wait for it before choosing where to open; with nobody signed in there is
 * nothing to wait for.
 */
export const useChatReadMark = (
  chatPath: string | null,
  uid: string | null,
) => {
  useEffect(() => {
    if (uid) startChatReads(uid);
  }, [uid]);

  const key = chatPath ? chatReadKey(chatPath) : null;
  const stored = useChatReadStore((state) =>
    key && uid && state.uid === uid ? state.marks[key] : undefined,
  );
  const ready = useChatReadStore(
    (state) => !uid || (state.uid === uid && state.ready),
  );
  // What this browser remembered from before the marks moved to the profile — and the
  // newest it knows if the profile can't be reached.
  const local = useMemo(
    () => (chatPath ? readChatLastRead(chatPath, uid) : null),
    [chatPath, uid],
  );

  const mark =
    stored === undefined
      ? local
      : local === null
        ? stored
        : Math.max(stored, local);

  const markRead = useCallback(
    (time: number) => {
      if (chatPath && uid) markChatRead(chatPath, uid, time);
    },
    [chatPath, uid],
  );

  return { mark, ready, markRead };
};
