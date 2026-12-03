import type { DuelCategory } from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";

/**
 * Duels: two players, one exercise, 48 hours, best run wins, ELO moves.
 *
 * Everything here is written by the server only (firebase-admin) — the client
 * never reads these collections directly, it gets a masked view through
 * /api/duels/overview, so an opponent stays anonymous until the duel is settled.
 */

/** One side of a duel, as stored. */
export interface DuelPlayer {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  /** Rating going in — what the ELO change is computed from. */
  ratingBefore: number;
  /** Rated duels played before this one — picks the K-factor. */
  playedBefore: number;
  /** Best scored run so far; 0 until the first one lands. */
  bestScore: number;
  bestAccuracy: number;
  bestBpm: number | null;
  /** Every scored run sent from a duel session, best or not. */
  attempts: number;
  lastAttemptAt: number | null;
  /**
   * When the player pressed Ready: their best is final and no more runs land.
   * Once both have, the duel settles at once instead of waiting for the deadline.
   */
  readyAt?: number;
  /** Set on settlement. */
  ratingAfter?: number;
  /** Fame paid on settlement — 0 for a no-show or past the daily cap. */
  fameAwarded?: number;
}

export type DuelOutcomeKind =
  /** Both played, one scored higher. */
  | "win"
  /** Both played, same best score. */
  | "draw"
  /** Only one of them played at all. */
  | "walkover"
  /** Neither played — no rating moves. */
  | "void";

export interface DuelOutcome {
  kind: DuelOutcomeKind;
  /** Null on a draw and on a void duel. */
  winnerId: string | null;
  settledAt: number;
}

export interface DuelDoc {
  id: string;
  exerciseId: string;
  status: "active" | "finished";
  /** When the two were paired — the 48 hours start here. */
  createdAt: number;
  /** The deadline the players see. */
  endsAt: number;
  /**
   * When the cron may settle it: the deadline plus a grace for a run started
   * just before it — or the moment the second player pressed Ready. Present
   * only while the duel is active, so the cron finds open duels with a
   * single-field range query and no composite index.
   */
  settleAt?: number;
  /**
   * When the "you haven't played yet" reminder is due. Deleted once sent, for
   * the same index-free lookup as `settleAt`.
   */
  remindAt?: number;
  playerIds: [string, string];
  players: Record<string, DuelPlayer>;
  outcome?: DuelOutcome;
  /**
   * A duel started from a challenge between two players who chose each other:
   * not anonymous, and the rating never moves. Absent on a ranked duel.
   */
  friendly?: boolean;
  /** The league it was drawn in. Absent on duels from before the leagues. */
  league?: DuelLeague;
}

/** A player waiting in the queue for an opponent. */
export interface DuelTicket {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
  /** The groups the player will duel in. Absent on tickets from before the groups: every group. */
  categories?: DuelCategory[];
  /** The league the player duels in — met only by the same league. Absent on old tickets: medium. */
  league?: DuelLeague;
}

/**
 * A challenge one player sends: to a named player (from their profile), or to
 * whoever opens its link first. Holds one of the sender's slots until it is
 * accepted, declined, withdrawn or expires; accepted, it starts a friendly duel.
 */
export interface DuelInvite {
  id: string;
  fromUserId: string;
  fromName: string;
  fromAvatar: string;
  /** Null for a link anyone may accept. */
  toUserId: string | null;
  toName: string | null;
  categories: DuelCategory[];
  /** Which league's exercises the duel is drawn from. Absent on old challenges: medium. */
  league?: DuelLeague;
  createdAt: number;
  expiresAt: number;
}

export interface DuelProfileActive {
  duelId: string;
  opponentId: string;
  endsAt: number;
}

/** Per-player duel state: rating, record, and what they have open right now. */
export interface DuelProfile {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  /**
   * Absent until the first settled duel. Firestore leaves documents without the
   * ordered field out of an `orderBy`, which is what keeps unrated players off
   * the ranking without a second query condition.
   */
  rating?: number;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  /** Waiting tickets (may include expired ones the cron has not swept yet). */
  tickets: Omit<DuelTicket, "userId">[];
  /** Challenges sent and not yet answered — each holds a slot like a ticket. */
  invites?: Pick<DuelInvite, "id" | "createdAt" | "expiresAt">[];
  active: DuelProfileActive[];
  /** The groups picked last time — the join dialog starts from them. */
  categories?: DuelCategory[];
  /** The league picked last time. Absent before the first pick: the onboarding level decides. */
  league?: DuelLeague;
  /** Server day (YYYY-MM-DD) the Fame count below belongs to. */
  fameDay?: string;
  /** Duels that paid Fame on `fameDay` — capped, see DUEL_FAME_DAILY_DUELS. */
  fameDuels?: number;
  /** Settled duels, newest first, capped. */
  recentDuelIds: string[];
  updatedAt: number;
}

// ── What the client gets ─────────────────────────────────────────────────────

/** Who a friendly duel is against — known from the start, since they chose each other. */
export interface DuelKnownOpponent {
  userId: string;
  displayName: string;
  avatar: string;
}

/** The other side of an active duel: how hard they are trying, nothing more. */
export interface DuelOpponentHidden {
  revealed: false;
  attempts: number;
  /** They locked in their best — Ready on your side ends the duel. */
  isReady: boolean;
  /** A friendly duel's opponent by name; absent on a ranked duel, which stays anonymous. */
  known?: DuelKnownOpponent;
}

/** The other side once the duel is settled. */
export interface DuelOpponentRevealed {
  revealed: true;
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  attempts: number;
  bestScore: number;
  bestAccuracy: number;
  bestBpm: number | null;
  ratingBefore: number;
  ratingAfter: number | null;
}

export interface DuelSelfView {
  attempts: number;
  /** Locked in: no more runs from this side. */
  isReady: boolean;
  bestScore: number;
  bestAccuracy: number;
  bestBpm: number | null;
  ratingBefore: number;
  ratingAfter: number | null;
  /** Fame this duel paid the viewer; absent while it runs. */
  fameAwarded?: number;
}

/** One duel as its participant sees it. */
export interface DuelView {
  id: string;
  exerciseId: string;
  status: "active" | "finished";
  createdAt: number;
  endsAt: number;
  /** When it was settled — before `endsAt` when both pressed Ready. Null while active. */
  settledAt: number | null;
  me: DuelSelfView;
  opponent: DuelOpponentHidden | DuelOpponentRevealed;
  /** From the viewer's side; null while active. */
  result: "won" | "lost" | "draw" | "void" | null;
  /** Rating change for the viewer; null while active. */
  ratingDelta: number | null;
  /** Started from a challenge: named opponent, no rating change. */
  isFriendly?: boolean;
  /** The league it was drawn in; absent on duels from before the leagues. */
  league?: DuelLeague;
}

export interface DuelRankingEntry {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
}

// ── What everyone may see ────────────────────────────────────────────────────

/** One side of a settled duel, as the whole app sees it. */
export interface DuelFeedPlayer {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
  attempts: number;
  bestScore: number;
  ratingBefore: number;
  ratingAfter: number;
}

/**
 * A settled duel in the public feed: both names, both scores, who won. Only
 * settled duels get here — a running one stays between its two players.
 */
export interface DuelFeedEntry {
  id: string;
  exerciseId: string;
  settledAt: number;
  kind: DuelOutcomeKind;
  /** The winner first; on a draw or a void duel, in the order they were paired. */
  players: [DuelFeedPlayer, DuelFeedPlayer];
  isFriendly?: boolean;
}

/** A challenge as either of its two sides — or a link's visitor — sees it. */
export interface DuelInviteView {
  id: string;
  from: DuelKnownOpponent;
  /** Null for a link challenge. */
  to: { userId: string; displayName: string } | null;
  categories: DuelCategory[];
  league: DuelLeague;
  createdAt: number;
  expiresAt: number;
}

export interface DuelOverview {
  /** The viewer's rating — the starting one until a duel has been settled. */
  rating: number;
  /** Whether the rating is real (a duel has been settled) or just the start. */
  isRated: boolean;
  rank: number | null;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  tickets: Omit<DuelTicket, "userId">[];
  /** Challenges the viewer sent that nobody has answered yet. */
  invitesOut: DuelInviteView[];
  /** Challenges sent to the viewer by name. */
  invitesIn: DuelInviteView[];
  /** The groups the viewer picked last time (every group before the first pick). */
  categories: DuelCategory[];
  /** The league the viewer picked last time — before the first pick, the one their onboarding level points to. */
  league: DuelLeague;
  active: DuelView[];
  recent: DuelView[];
  ranking: DuelRankingEntry[];
  rankedPlayers: number;
  /** The latest decided duels across the app, newest first — the viewer's own included, void ones left out. */
  feed: DuelFeedEntry[];
  /** Players waiting in the queue right now, the viewer's own tickets excluded. */
  waitingOthers: number;
  /** What each of those players will duel in — the join dialog says whose ticket a pick would meet. */
  waiting: DuelWaitingPick[];
  /** Duels running across the whole app right now, the viewer's own included. */
  liveDuels: number;
}

/** What one waiting ticket would meet: its league and its groups. */
export interface DuelWaitingPick {
  league: DuelLeague;
  categories: DuelCategory[];
}

export type DuelJoinResult =
  | { kind: "matched"; duelId: string }
  | { kind: "queued"; ticketId: string };

export interface DuelInviteResult {
  inviteId: string;
}

export interface DuelRunSubmission {
  duelId: string;
  score: number;
  accuracy: number;
  bpm?: number;
}

export interface DuelReadyResult {
  /** Both sides are ready — the duel was settled on the spot. */
  isSettled: boolean;
}

export interface DuelRunResult {
  attempts: number;
  bestScore: number;
  isNewBest: boolean;
}
