import { SEASON_REWARD_PLACES } from "constants/seasonRewards";
import type { DailyBoardPlace } from "feature/dailyExercise/types/dailyExercise.types";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

type NotificationType =
  | "like"
  | "comment"
  | "reaction"
  | "live_motivate"
  | "pick"
  | "season_reward"
  | "season_start"
  | "marketplace_sold"
  | "marketplace_request_filled"
  | "playlist_saved"
  | "playlist_liked"
  | "exercise_thanked"
  | "exercise_completed"
  | "roadmap_ready"
  | "chat_mention"
  | "chat_reply"
  | "daily_exercise_win"
  | "daily_exercise_place"
  | "duel_matched"
  | "duel_reminder"
  | "duel_opponent_played"
  | "duel_challenge"
  | "duel_result"
  | "feedback_reply"
  | "feedback_closed";

export interface AppNotification {
  id: string;
  userId: string; // Recipient
  type: NotificationType;
  senderId?: string;
  senderName?: string;
  senderAvatarUrl?: string | null;
  senderFrame?: number;
  recordingId?: string;
  recordingTitle?: string;
  // Season reward fields
  fameAwarded?: number;
  place?: number;
  seasonId?: string;
  // Marketplace sale fields
  itemName?: string;
  itemImageId?: number | string;
  itemType?: "guitar" | "effect";
  itemRarity?: string;
  // Playlist save/like fields
  playlistId?: string;
  playlistName?: string;
  // Community exercise thank/completion fields
  exerciseId?: string;
  exerciseTitle?: string;
  // A roadmap generated in the background
  roadmapId?: string;
  roadmapGoal?: string;
  // A chat message that tagged or answered the recipient
  chatPath?: string;
  chatMessageId?: string;
  messageSnippet?: string;
  // A feedback thread closed as done: the support tokens it paid its author.
  tokensAwarded?: number;
  // Exercise of the day: the board's day, and for a win the prize in words.
  // Every result reuses `place` and `exerciseTitle`, plus the recipient's
  // score, how many played, and the top five (older ones have none of these).
  dayKey?: string;
  prizeName?: string;
  score?: number;
  players?: number;
  board?: DailyBoardPlace[];
  // Duels: which one, and once settled how it went for the recipient. The
  // opponent is only named on the result — before that the duel is anonymous.
  duelId?: string;
  duelResult?: "won" | "lost" | "draw" | "void";
  ratingDelta?: number;
  opponentName?: string;
  /** A reminder: hours left on the duel's clock. */
  hoursLeft?: number;
  /** A challenge sent to the recipient by name — opens /duels?invite=. */
  inviteId?: string;
  // A feedback-board thread: a reply in it (the snippet rides in
  // `messageSnippet`), or it was closed, and why.
  feedbackNumber?: number;
  feedbackTitle?: string;
  closeReason?: "completed" | "not_planned" | "duplicate";
  // A live motivation: whether it completed a Hype, and how many players made it.
  hype?: boolean;
  hypeCount?: number;
  timestamp: any;
  isRead: boolean;
}

const addNotification = async (
  notification: Omit<AppNotification, "id" | "timestamp" | "isRead">,
) => {
  // Basic avoid self-notification
  if (notification.userId === notification.senderId) return;

  await addDoc(collection(db, "notifications"), {
    ...notification,
    isRead: false,
    timestamp: serverTimestamp(),
  });
};

export const placeSuffix = (place: number) => {
  if (place === 1) return "st";
  if (place === 2) return "nd";
  if (place === 3) return "rd";
  return "th";
};

/** Where (if anywhere) a notification deep-links to when opened. */
export const notificationHref = (n: AppNotification): string | null => {
  if ((n.type === "like" || n.type === "comment") && n.recordingId)
    return `/recordings?recordingId=${n.recordingId}`;
  // Reactions and picks stay unlinked: they store the practice-log id in `recordingId`, not a
  // recording, so they must never be routed like one.
  if (n.type === "marketplace_sold") return "/arsenal?tab=market";
  if (n.type === "marketplace_request_filled")
    return "/arsenal?tab=market&market=requests";
  if (
    (n.type === "playlist_saved" || n.type === "playlist_liked") &&
    n.playlistId
  )
    return `/songs?view=playlists&playlistId=${n.playlistId}`;
  if (n.type === "exercise_thanked" || n.type === "exercise_completed")
    return "/profile/skills?tab=community";
  if (n.type === "roadmap_ready" && n.roadmapId)
    return `/ai-coach?roadmap=${n.roadmapId}`;
  if (n.type === "daily_exercise_win") return "/arsenal";
  // The board it reports on is closed — send them to today's, on the dashboard.
  if (n.type === "daily_exercise_place") return "/dashboard";
  if (
    n.type === "duel_matched" ||
    n.type === "duel_reminder" ||
    n.type === "duel_opponent_played" ||
    n.type === "duel_result"
  )
    return n.duelId ? `/duels?duel=${n.duelId}` : "/duels";
  if (
    (n.type === "feedback_reply" || n.type === "feedback_closed") &&
    n.feedbackNumber
  )
    return `/feedback/${n.feedbackNumber}`;
  if (n.type === "duel_challenge")
    return n.inviteId ? `/duels?invite=${n.inviteId}` : "/duels";
  return null;
};

/**
 * The community-drawer tab a chat notification opens, or `null` for everything
 * else. A chat has no page of its own to link to — it lives in the drawer.
 */
export const notificationChatTab = (
  n: Pick<AppNotification, "type" | "chatPath">,
): "chat" | "guild" | null => {
  if (n.type !== "chat_mention" && n.type !== "chat_reply") return null;
  return n.chatPath?.startsWith("guilds/") ? "guild" : "chat";
};

/** Plain-text title/body for surfaces that can't render the bell's JSX labels (OS notifications, emails). */
export const notificationText = (
  n: AppNotification,
): { title: string; body: string } => {
  const sender = n.senderName ? `${n.senderName} ` : "";
  switch (n.type) {
    case "like":
      return {
        title: "New like",
        body: `${sender}liked your recording${n.recordingTitle ? ` "${n.recordingTitle}"` : ""}`,
      };
    case "comment":
      return {
        title: "New comment",
        body: `${sender}commented on your recording${n.recordingTitle ? ` "${n.recordingTitle}"` : ""}`,
      };
    case "reaction":
      return {
        title: "You got motivated!",
        // Reactions recorded before the amount was stored can't report one, so they stay silent
        // about it rather than quoting a number that was never actually awarded.
        body: `${sender}motivated you${n.fameAwarded ? ` and gave you +${n.fameAwarded}` : ""}`,
      };
    case "pick":
      return {
        title: "You caught a pick!",
        body: `${sender}tossed you a pick and gave you +${n.fameAwarded ?? 0}`,
      };
    case "live_motivate":
      return {
        title: n.hype ? "Hype!" : "You got motivated!",
        body: `${sender}motivated you while you played and gave you +${n.fameAwarded ?? 0}`,
      };
    case "season_reward":
      return {
        title: "Season reward",
        body: `You earned ${n.fameAwarded} fame for ${n.place}${placeSuffix(n.place ?? 0)} place!`,
      };
    case "season_start":
      return {
        title: "New season!",
        body: `A new season has started! Start practicing and fight for the top ${SEASON_REWARD_PLACES}.`,
      };
    case "marketplace_sold":
      return {
        title: "Item sold",
        body: `${sender}bought your ${n.itemName ?? "item"} for +${n.fameAwarded}`,
      };
    case "marketplace_request_filled":
      return {
        title: "Parts delivered",
        body: `${sender}sold you ${n.itemName ?? "parts"} for ${n.fameAwarded}`,
      };
    case "playlist_saved":
      return {
        title: "Playlist saved",
        body: `${sender}saved your playlist${n.playlistName ? ` "${n.playlistName}"` : ""} — you got +${n.fameAwarded}`,
      };
    case "playlist_liked":
      return {
        title: "Playlist liked",
        body: `${sender}liked your playlist${n.playlistName ? ` "${n.playlistName}"` : ""} — you got +${n.fameAwarded}`,
      };
    case "exercise_thanked":
      return {
        title: "Thanks!",
        body: `${sender}thanked you for ${n.exerciseTitle ?? "your exercise"} — you got +${n.fameAwarded}`,
      };
    case "exercise_completed":
      return {
        title: "Exercise practiced",
        body: `${sender}practiced your exercise${n.exerciseTitle ? ` "${n.exerciseTitle}"` : ""} — you got +${n.fameAwarded}`,
      };
    case "roadmap_ready":
      return {
        title: "Your roadmap is ready",
        body: `The coach finished writing${n.roadmapGoal ? ` "${n.roadmapGoal}"` : " your roadmap"} — open it to start.`,
      };
    case "feedback_reply":
      return {
        title: `New reply in #${n.feedbackNumber ?? ""}`,
        body: `${sender}replied${n.feedbackTitle ? ` in "${n.feedbackTitle}"` : " in your thread"}${n.messageSnippet ? `: "${n.messageSnippet}"` : ""}`,
      };
    case "feedback_closed":
      return {
        title: `Thread #${n.feedbackNumber ?? ""} closed`,
        body: `${sender}closed${n.feedbackTitle ? ` "${n.feedbackTitle}"` : " your thread"}${n.closeReason === "completed" ? " as completed" : n.closeReason === "duplicate" ? " as a duplicate" : n.closeReason === "not_planned" ? " as not planned" : ""}.${n.tokensAwarded ? ` +${n.tokensAwarded} tokens for your report.` : ""}`,
      };
    case "chat_mention":
      return {
        title: "You were mentioned",
        body: `${sender}mentioned you in chat${n.messageSnippet ? `: "${n.messageSnippet}"` : ""}`,
      };
    case "chat_reply":
      return {
        title: "New reply",
        body: `${sender}replied to you in chat${n.messageSnippet ? `: "${n.messageSnippet}"` : ""}`,
      };
    case "daily_exercise_win":
      return {
        title: "You won the exercise of the day!",
        body: `#1 on the board — ${n.prizeName ?? "your prize"} is in your Arsenal.`,
      };
    case "daily_exercise_place":
      return {
        title: "Exercise of the day results",
        body: `You finished ${n.place}${placeSuffix(n.place ?? 0)}${n.players ? ` of ${n.players}` : ""}${n.exerciseTitle ? ` on ${n.exerciseTitle}` : ""}.`,
      };
    case "duel_matched":
      return {
        title: n.opponentName
          ? `${n.opponentName} accepted your challenge!`
          : "Opponent found!",
        body: `Your duel is on${n.exerciseTitle ? ` — ${n.exerciseTitle}` : ""}. You have 48 hours to set your best run.`,
      };
    case "duel_reminder":
      return {
        title: "Your duel is ending",
        body: `You haven't played your duel${n.exerciseTitle ? ` on ${n.exerciseTitle}` : ""} yet — ${n.hoursLeft ? `${n.hoursLeft} h left` : "a few hours left"}.`,
      };
    case "duel_opponent_played":
      return {
        title: "Your move",
        body: `${n.opponentName ?? "Your opponent"} has played your duel${n.exerciseTitle ? ` on ${n.exerciseTitle}` : ""}. Now it's your turn.`,
      };
    case "duel_challenge":
      return {
        title: "You've been challenged!",
        body: `${sender}challenges you to a duel.`,
      };
    case "duel_result": {
      const delta = n.ratingDelta
        ? ` (${n.ratingDelta > 0 ? "+" : ""}${n.ratingDelta} ELO)`
        : "";
      const against = n.opponentName ? ` against ${n.opponentName}` : "";
      const title =
        n.duelResult === "won"
          ? "You won the duel!"
          : n.duelResult === "lost"
            ? "You lost the duel"
            : n.duelResult === "draw"
              ? "Your duel ended in a draw"
              : "Your duel expired";
      return {
        title,
        body:
          n.duelResult === "void"
            ? "Nobody played it — no rating changed."
            : `Duel${against}${delta}${n.fameAwarded ? `, +${n.fameAwarded} Fame` : ""}.`,
      };
    }
    default:
      return {
        title: "Riff Quest",
        body: "You have new activity on Riff Quest.",
      };
  }
};

export const markNotificationAsRead = async (notificationId: string) => {
  const notificationRef = doc(db, "notifications", notificationId);
  await updateDoc(notificationRef, { isRead: true });
};

export const markAllNotificationsAsRead = async (userId: string) => {
  const q = query(
    collection(db, "notifications"),
    where("userId", "==", userId),
    where("isRead", "==", false),
  );
  const snapshot = await getDocs(q);

  const batch = writeBatch(db);
  snapshot.docs.forEach((doc) => {
    batch.update(doc.ref, { isRead: true });
  });

  await batch.commit();
};
