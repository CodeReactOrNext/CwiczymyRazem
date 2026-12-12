/**
 * The feedback board: bug reports, questions and ideas, one thread each, the
 * way a GitHub issue tracker lays them out. Every thread is mirrored to a
 * Discord post (see lib/feedback/feedbackDiscord).
 */

/** The label a thread is filed under. The author picks it; the owner can change it. */
export type FeedbackKind = "bug" | "question" | "feedback";

export const FEEDBACK_KINDS: FeedbackKind[] = ["bug", "question", "feedback"];

export type FeedbackStatus = "open" | "closed";

/** Why a closed thread was closed, as GitHub tells "completed" from "not planned". */
export type FeedbackCloseReason = "completed" | "not_planned" | "duplicate";

export const FEEDBACK_CLOSE_REASONS: FeedbackCloseReason[] = [
  "completed",
  "not_planned",
  "duplicate",
];

export interface FeedbackAuthor {
  /** Null for somebody who wrote on Discord: they have no riff.quest profile to link. */
  uid: string | null;
  name: string;
  avatar: string | null;
  /** The project owner, flagged the way GitHub flags a maintainer. */
  isOwner: boolean;
}

/** One row of the list. */
export interface FeedbackThreadSummary {
  /** The thread's number — "#12" — and its document id. */
  number: number;
  title: string;
  kind: FeedbackKind;
  status: FeedbackStatus;
  closeReason: FeedbackCloseReason | null;
  author: FeedbackAuthor;
  createdAt: string;
  /** Last time anything happened in it: a comment, a close, a reopen. */
  updatedAt: string;
  commentCount: number;
  /** +1s on the site. */
  voteCount: number;
  /** People who reacted to the thread's post on Discord. */
  discordLikeCount: number;
  hasMyVote: boolean;
}

/** Somebody who liked a thread: a +1 on the site, or a reaction on Discord. */
export interface FeedbackLiker {
  /** Null for a Discord reaction: there is no riff.quest profile to link. */
  uid: string | null;
  name: string;
  avatar: string | null;
  source: "site" | "discord";
}

export interface FeedbackBoard {
  threads: FeedbackThreadSummary[];
  counts: Record<FeedbackStatus, number>;
}

/** What a timeline entry is: something somebody wrote, or a status change. */
export type FeedbackEntryType = "comment" | "closed" | "reopened" | "relabeled";

export interface FeedbackEntry {
  id: string;
  type: FeedbackEntryType;
  /** Empty for a status change. */
  body: string;
  author: FeedbackAuthor;
  /** Where it was written. A Discord reply carries no riff.quest profile. */
  source: "site" | "discord";
  createdAt: string;
  closeReason?: FeedbackCloseReason | null;
  /** For "relabeled": the label it moved to. */
  kind?: FeedbackKind;
  /** A comment its author changed after posting: when they last did. */
  editedAt?: string;
}

export interface FeedbackThread extends FeedbackThreadSummary {
  body: string;
  /** Where the app was when a bug was filed ("Desktop 0.2.17 · Windows"). */
  client: string | null;
  entries: FeedbackEntry[];
  /** When its author last changed the title or the text; null if never. */
  editedAt: string | null;
  /** The Discord post, once the bot has opened it. */
  discordUrl: string | null;
  /** Who liked it, site +1s first. */
  likers: FeedbackLiker[];
  /** The viewer may close and reopen it: its author, or the owner. */
  canClose: boolean;
  /** The viewer wrote it on the site, so may fix its title and text. */
  canEdit: boolean;
  /** The viewer is the owner: relabel and delete too. */
  canModerate: boolean;
}

export type FeedbackErrorCode =
  | "UNAUTHORIZED"
  | "BAD_INPUT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "LIMIT";
