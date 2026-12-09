import type { ChatAttachment } from "feature/chat/types/chat.types";
import { create } from "zustand";

export type CommunityTab = "logs" | "chat" | "guild" | "changelog";

interface CommunityDrawerState {
  isOpen: boolean;
  /** The drawer's tab. Kept here rather than in the panel, so it survives closing and reopening. */
  tab: CommunityTab;
  /**
   * A card handed over from elsewhere in the app ("Share to chat" on a feedback thread). The
   * drawer's global chat picks it up into its composer and clears it.
   */
  pendingAttachment: ChatAttachment | null;
  setOpen: (isOpen: boolean) => void;
  setTab: (tab: CommunityTab) => void;
  /** Opens straight on a tab — a chat notification lands in the room it came from. */
  openTab: (tab: CommunityTab) => void;
  /** Opens the global chat with the card already waiting in the composer. */
  shareToChat: (attachment: ChatAttachment) => void;
  clearPendingAttachment: () => void;
}

/**
 * One drawer for the whole app, opened from wherever its buttons sit — the top bar on desktop, the
 * bottom nav on phones — so the feed is never mounted twice.
 */
export const useCommunityDrawer = create<CommunityDrawerState>()((set) => ({
  isOpen: false,
  tab: "logs",
  pendingAttachment: null,
  setOpen: (isOpen) => set({ isOpen }),
  setTab: (tab) => set({ tab }),
  openTab: (tab) => set({ isOpen: true, tab }),
  shareToChat: (attachment) =>
    set({ isOpen: true, tab: "chat", pendingAttachment: attachment }),
  clearPendingAttachment: () => set({ pendingAttachment: null }),
}));
