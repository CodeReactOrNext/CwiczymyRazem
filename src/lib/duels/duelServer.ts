import {
  normalizeDuelCategories,
  sharedDuelCategories,
} from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import {
  leagueForOnboardingLevel,
  normalizeDuelLeague,
} from "feature/duels/data/duelLeagues";
import { drawDuelExercise, getDuelExercise } from "feature/duels/data/duelPool";
import type {
  DuelDoc,
  DuelFeedEntry,
  DuelInvite,
  DuelInviteResult,
  DuelInviteView,
  DuelJoinResult,
  DuelOverview,
  DuelPlayer,
  DuelProfile,
  DuelRankingEntry,
  DuelReadyResult,
  DuelRunResult,
  DuelRunSubmission,
  DuelTicket,
  DuelView,
} from "feature/duels/types/duel.types";
import {
  canPlayerRun,
  decidedFeed,
  DUEL_DURATION_MS,
  DUEL_FEED_SIZE,
  DUEL_FIRST_REMIND_BEFORE_MS,
  DUEL_INVITE_TTL_MS,
  DUEL_RANKING_SIZE,
  DUEL_START_RATING,
  DUEL_SUBMIT_GRACE_MS,
  DUEL_TICKET_TTL_MS,
  duelFamePayout,
  inviteAcceptRefusal,
  isEveryoneReady,
  joinRefusal,
  liveTickets,
  nextRemindAt,
  pickOpponentTicket,
  readyRefusal,
  reminderHoursLeft,
  settledProfileUpdate,
  settleDuel,
  toDuelFeedEntry,
  toDuelInviteView,
  toDuelView,
} from "feature/duels/utils/duelRules";
import type {
  CollectionReference,
  DocumentReference,
  DocumentSnapshot,
  QueryDocumentSnapshot,
  Transaction,
} from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { emailDuelChallenge } from "lib/duels/duelChallengeEmail";
import { buildDuelResultLog, duelResultLogId } from "lib/duels/duelResultLog";
import {
  buildDuelWaitingLog,
  duelWaitingLogId,
} from "lib/duels/duelWaitingLog";
import { awardFame } from "lib/support/fameWallet";
import { firestore } from "utils/firebase/api/firebase.config";

const duels = (): CollectionReference => firestore.collection("duels");
const queue = (): CollectionReference => firestore.collection("duelQueue");
const profiles = (): CollectionReference =>
  firestore.collection("duelProfiles");
/** Challenges — server-only like the rest; the default-deny in firestore.rules covers them. */
const invites = (): CollectionReference => firestore.collection("duelInvites");

/** The feed's "someone is waiting" row for a ticket — lives exactly as long as the ticket. */
const waitingLog = (ticketId: string): DocumentReference =>
  firestore
    .collection("logs")
    .doc(duelWaitingLogId(ticketId)) as DocumentReference;

/** How far down the queue a join looks for somebody to pair with. */
const QUEUE_SCAN = 50;
/** How many due duels / tickets one cron run works through. */
const CRON_BATCH = 50;
/** Challenges by name the overview lists — more than the slots anyone can send. */
const INVITES_IN_SCAN = 20;

export type DuelErrorCode =
  | "LIMIT"
  | "UNPLAYED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CLOSED"
  | "NO_RUN";

export class DuelError extends Error {
  constructor(public readonly code: DuelErrorCode) {
    super(code);
  }
}

/** Who a player is, as a duel stores them — read fresh on every join. */
export interface DuelIdentity {
  userId: string;
  displayName: string;
  avatar: string;
  lvl: number;
}

export const readDuelIdentity = async (
  userId: string,
): Promise<DuelIdentity> => {
  const snap: DocumentSnapshot = await firestore
    .collection("users")
    .doc(userId)
    .get();
  const user = snap.data() ?? {};
  return {
    userId,
    displayName: user.displayName || "Anonymous",
    avatar: user.avatar || "",
    lvl: user.statistics?.lvl ?? 1,
  };
};

/** Copied field by field so nothing but these four ever reaches a stored duel. */
const pickIdentity = (player: DuelIdentity): DuelIdentity => ({
  userId: player.userId,
  displayName: player.displayName,
  avatar: player.avatar,
  lvl: player.lvl,
});

const emptyProfile = (identity: DuelIdentity, now: number): DuelProfile => ({
  ...identity,
  played: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  tickets: [],
  active: [],
  recentDuelIds: [],
  updatedAt: now,
});

const readProfile = (snap: DocumentSnapshot): DuelProfile | null =>
  snap.exists ? (snap.data() as DuelProfile) : null;

const newPlayer = (profile: DuelProfile): DuelPlayer => ({
  userId: profile.userId,
  displayName: profile.displayName,
  avatar: profile.avatar,
  lvl: profile.lvl,
  ratingBefore: profile.rating ?? DUEL_START_RATING,
  playedBefore: profile.played ?? 0,
  bestScore: 0,
  bestAccuracy: 0,
  bestBpm: null,
  attempts: 0,
  lastAttemptAt: null,
});

const notify = (tx: Transaction, payload: Record<string, unknown>) => {
  tx.set(firestore.collection("notifications").doc() as DocumentReference, {
    ...payload,
    isRead: false,
    timestamp: FieldValue.serverTimestamp(),
  });
};

/** The duels a profile has running, read inside the transaction — for the "play first" rule. */
const readRunningDuels = async (
  tx: Transaction,
  profile: Pick<DuelProfile, "active"> | null,
): Promise<DuelDoc[]> => {
  const refs = (profile?.active ?? []).map(
    (entry) => duels().doc(entry.duelId) as DocumentReference,
  );
  if (refs.length === 0) return [];
  const snaps: DocumentSnapshot[] = await tx.getAll(...refs);
  return snaps
    .filter((snap) => snap.exists)
    .map((snap) => snap.data() as DuelDoc);
};

/** A new duel between two profiles, its clock starting now. */
const newDuel = (
  id: string,
  exerciseId: string,
  first: DuelProfile,
  second: DuelProfile,
  now: number,
  friendly: boolean,
  league: DuelLeague,
): DuelDoc => {
  const endsAt = now + DUEL_DURATION_MS;
  return {
    id,
    exerciseId,
    status: "active",
    createdAt: now,
    endsAt,
    settleAt: endsAt + DUEL_SUBMIT_GRACE_MS,
    remindAt: endsAt - DUEL_FIRST_REMIND_BEFORE_MS,
    playerIds: [first.userId, second.userId],
    players: {
      [first.userId]: newPlayer(first),
      [second.userId]: newPlayer(second),
    },
    ...(friendly ? { friendly: true } : {}),
    league,
  };
};

// ── Joining ──────────────────────────────────────────────────────────────────

/** What a player picked in the join dialog — as sent, cleaned on the server. */
export interface DuelPick {
  categories?: unknown;
  league?: unknown;
}

/**
 * Puts the player in a duel: paired at once with the oldest ticket still
 * waiting in their league that shares a group with their pick, or queued as a
 * ticket of their own when there is nobody to pair with. One transaction, so two players
 * racing for the same ticket can't both get it — the loser of the race is
 * retried and finds the next one.
 */
export async function joinDuelQueue(
  player: DuelIdentity,
  pick: DuelPick = {},
  now: number = Date.now(),
): Promise<DuelJoinResult> {
  const identity = pickIdentity(player);
  const { userId } = identity;
  const profileRef = profiles().doc(userId) as DocumentReference;

  return firestore.runTransaction(
    async (tx: Transaction): Promise<DuelJoinResult> => {
      const profileSnap = await tx.get(profileRef);
      const stored = readProfile(profileSnap);
      const profile: DuelProfile = {
        ...(stored ?? emptyProfile(identity, now)),
        ...identity,
      };
      const refusal = joinRefusal(
        profile,
        await readRunningDuels(tx, stored),
        userId,
        now,
      );
      if (refusal) throw new DuelError(refusal);

      // No pick sent: the one saved last time (every group before the first).
      const categories = normalizeDuelCategories(
        pick.categories ?? profile.categories,
      );
      const league = normalizeDuelLeague(
        pick.league,
        normalizeDuelLeague(profile.league),
      );

      const waitingSnap = await tx.get(
        queue().orderBy("createdAt", "asc").limit(QUEUE_SCAN),
      );
      const waiting = waitingSnap.docs.map(
        (doc: QueryDocumentSnapshot) => doc.data() as DuelTicket,
      );
      const busyWith = new Set(
        (profile.active ?? []).map((entry) => entry.opponentId),
      );
      const ticket = pickOpponentTicket(
        waiting,
        userId,
        busyWith,
        now,
        categories,
        league,
      );

      const myTickets = liveTickets(profile.tickets ?? [], now);
      const identityFields = { ...identity, categories, league };

      if (!ticket) {
        const ticketRef = queue().doc() as DocumentReference;
        const newTicket: DuelTicket = {
          id: ticketRef.id,
          userId,
          createdAt: now,
          expiresAt: now + DUEL_TICKET_TTL_MS,
          categories,
          league,
        };
        tx.set(ticketRef, newTicket);
        tx.set(waitingLog(newTicket.id), buildDuelWaitingLog(newTicket));
        tx.set(
          profileRef,
          {
            ...(stored ? {} : emptyProfile(identity, now)),
            ...identityFields,
            tickets: [
              ...myTickets,
              {
                id: newTicket.id,
                createdAt: newTicket.createdAt,
                expiresAt: newTicket.expiresAt,
                categories,
                league,
              },
            ],
            updatedAt: now,
          },
          { merge: true },
        );
        return { kind: "queued", ticketId: newTicket.id };
      }

      const opponentRef = profiles().doc(ticket.userId) as DocumentReference;
      const opponentSnap = await tx.get(opponentRef);
      const opponent =
        readProfile(opponentSnap) ??
        emptyProfile(
          {
            userId: ticket.userId,
            displayName: "Anonymous",
            avatar: "",
            lvl: 1,
          },
          now,
        );

      const exercise = drawDuelExercise(
        sharedDuelCategories(ticket.categories, categories),
        league,
      );
      const duelRef = duels().doc() as DocumentReference;
      // The one who waited first.
      const duel = newDuel(
        duelRef.id,
        exercise.id,
        opponent,
        profile,
        now,
        false,
        league,
      );
      const { endsAt } = duel;

      tx.set(duelRef, duel);
      tx.delete(queue().doc(ticket.id) as DocumentReference);
      tx.delete(waitingLog(ticket.id));
      tx.set(
        opponentRef,
        {
          ...(opponentSnap.exists ? {} : opponent),
          tickets: (opponent.tickets ?? []).filter(
            (entry) => entry.id !== ticket.id,
          ),
          active: [
            ...(opponent.active ?? []),
            { duelId: duel.id, opponentId: userId, endsAt },
          ],
          updatedAt: now,
        },
        { merge: true },
      );
      tx.set(
        profileRef,
        {
          ...(stored ? {} : emptyProfile(identity, now)),
          ...identityFields,
          tickets: myTickets,
          active: [
            ...(profile.active ?? []),
            { duelId: duel.id, opponentId: ticket.userId, endsAt },
          ],
          updatedAt: now,
        },
        { merge: true },
      );
      // The one who joined is looking at the page; the one who waited is not.
      notify(tx, {
        userId: ticket.userId,
        type: "duel_matched",
        duelId: duel.id,
        exerciseTitle: exercise.title,
      });
      return { kind: "matched", duelId: duel.id };
    },
  );
}

/** Takes a waiting ticket back. False when it was paired (or swept) first. */
export async function cancelDuelTicket(
  userId: string,
  ticketId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const ticketRef = queue().doc(ticketId) as DocumentReference;
  const profileRef = profiles().doc(userId) as DocumentReference;
  return firestore.runTransaction(async (tx: Transaction) => {
    const [ticketSnap, profileSnap] = await Promise.all([
      tx.get(ticketRef),
      tx.get(profileRef),
    ]);
    const profile = readProfile(profileSnap);
    const ticket = ticketSnap.exists ? (ticketSnap.data() as DuelTicket) : null;
    if (ticket && ticket.userId !== userId) throw new DuelError("FORBIDDEN");
    if (ticket) {
      tx.delete(ticketRef);
      tx.delete(waitingLog(ticketId));
    }
    if (profile) {
      tx.update(profileRef, {
        tickets: liveTickets(profile.tickets ?? [], now).filter(
          (entry) => entry.id !== ticketId,
        ),
        updatedAt: now,
      });
    }
    return !!ticket;
  });
}

// ── Challenges ───────────────────────────────────────────────────────────────

/**
 * Sends a challenge: to one player by name (they get a notification), or —
 * with no `toUserId` — as a link anyone can accept. It holds one of the
 * sender's slots like a ticket, and the same "play your open duel first" rule
 * applies. Accepted, it starts a friendly duel: named, no rating change.
 */
export async function createDuelInvite(
  player: DuelIdentity,
  options: { toUserId?: string | null } & DuelPick,
  now: number = Date.now(),
): Promise<DuelInviteResult> {
  const identity = pickIdentity(player);
  const { userId } = identity;
  const toUserId = options.toUserId || null;
  if (toUserId === userId) throw new DuelError("FORBIDDEN");
  const profileRef = profiles().doc(userId) as DocumentReference;
  const targetRef = toUserId
    ? (firestore.collection("users").doc(toUserId) as DocumentReference)
    : null;

  const sent = await firestore.runTransaction(
    async (tx: Transaction): Promise<DuelInvite> => {
      const profileSnap = await tx.get(profileRef);
      const stored = readProfile(profileSnap);
      const profile: DuelProfile = {
        ...(stored ?? emptyProfile(identity, now)),
        ...identity,
      };
      const targetSnap = targetRef ? await tx.get(targetRef) : null;
      if (targetSnap && !targetSnap.exists) throw new DuelError("NOT_FOUND");
      const refusal = joinRefusal(
        profile,
        await readRunningDuels(tx, stored),
        userId,
        now,
      );
      if (refusal) throw new DuelError(refusal);

      const categories = normalizeDuelCategories(
        options.categories ?? profile.categories,
      );
      const league = normalizeDuelLeague(
        options.league,
        normalizeDuelLeague(profile.league),
      );
      const inviteRef = invites().doc() as DocumentReference;
      const invite: DuelInvite = {
        id: inviteRef.id,
        fromUserId: userId,
        fromName: identity.displayName,
        fromAvatar: identity.avatar,
        toUserId,
        toName:
          targetSnap?.data()?.displayName || (toUserId ? "Anonymous" : null),
        categories,
        league,
        createdAt: now,
        expiresAt: now + DUEL_INVITE_TTL_MS,
      };
      tx.set(inviteRef, invite);
      tx.set(
        profileRef,
        {
          ...(stored ? {} : emptyProfile(identity, now)),
          ...identity,
          categories,
          league,
          invites: [
            ...liveTickets(profile.invites ?? [], now),
            {
              id: invite.id,
              createdAt: invite.createdAt,
              expiresAt: invite.expiresAt,
            },
          ],
          updatedAt: now,
        },
        { merge: true },
      );
      if (toUserId) {
        notify(tx, {
          userId: toUserId,
          type: "duel_challenge",
          inviteId: invite.id,
          senderId: userId,
          senderName: identity.displayName,
          senderAvatarUrl: identity.avatar || null,
        });
      }
      return invite;
    },
  );

  // After the commit, so a retried transaction cannot send it twice. Awaited:
  // a serverless function may be frozen once the response is out.
  if (sent.toUserId) await emailDuelChallenge(sent, now);
  return { inviteId: sent.id };
}

/**
 * Accepts a challenge: the friendly duel starts at once, on an exercise from
 * the groups the sender picked. The sender is told — they may not be looking.
 */
export async function acceptDuelInvite(
  player: DuelIdentity,
  inviteId: string,
  now: number = Date.now(),
): Promise<DuelJoinResult> {
  const identity = pickIdentity(player);
  const { userId } = identity;
  const inviteRef = invites().doc(inviteId) as DocumentReference;
  const profileRef = profiles().doc(userId) as DocumentReference;

  return firestore.runTransaction(
    async (tx: Transaction): Promise<DuelJoinResult> => {
      const inviteSnap = await tx.get(inviteRef);
      if (!inviteSnap.exists) throw new DuelError("CLOSED");
      const invite = inviteSnap.data() as DuelInvite;
      const inviteRefusal = inviteAcceptRefusal(invite, userId, now);
      if (inviteRefusal) throw new DuelError(inviteRefusal);

      const senderRef = profiles().doc(invite.fromUserId) as DocumentReference;
      const [profileSnap, senderSnap] = await Promise.all([
        tx.get(profileRef),
        tx.get(senderRef),
      ]);
      const stored = readProfile(profileSnap);
      const profile: DuelProfile = {
        ...(stored ?? emptyProfile(identity, now)),
        ...identity,
      };
      const refusal = joinRefusal(
        profile,
        await readRunningDuels(tx, stored),
        userId,
        now,
      );
      if (refusal) throw new DuelError(refusal);

      const sender =
        readProfile(senderSnap) ??
        emptyProfile(
          {
            userId: invite.fromUserId,
            displayName: invite.fromName,
            avatar: invite.fromAvatar,
            lvl: 1,
          },
          now,
        );

      const league = normalizeDuelLeague(invite.league);
      const exercise = drawDuelExercise(invite.categories, league);
      const duelRef = duels().doc() as DocumentReference;
      const duel = newDuel(
        duelRef.id,
        exercise.id,
        sender,
        profile,
        now,
        true,
        league,
      );
      const { endsAt } = duel;

      tx.set(duelRef, duel);
      tx.delete(inviteRef);
      tx.set(
        senderRef,
        {
          ...(senderSnap.exists ? {} : sender),
          invites: (sender.invites ?? []).filter(
            (entry) => entry.id !== inviteId,
          ),
          active: [
            ...(sender.active ?? []),
            { duelId: duel.id, opponentId: userId, endsAt },
          ],
          updatedAt: now,
        },
        { merge: true },
      );
      tx.set(
        profileRef,
        {
          ...(stored ? {} : emptyProfile(identity, now)),
          ...identity,
          active: [
            ...(profile.active ?? []),
            { duelId: duel.id, opponentId: invite.fromUserId, endsAt },
          ],
          updatedAt: now,
        },
        { merge: true },
      );
      notify(tx, {
        userId: invite.fromUserId,
        type: "duel_matched",
        duelId: duel.id,
        exerciseTitle: exercise.title,
        // A challenge: they know who they asked, so the bell can say who said yes.
        opponentName: identity.displayName,
      });
      return { kind: "matched", duelId: duel.id };
    },
  );
}

/**
 * Takes a challenge off the table: the sender withdrawing it, or the player
 * it names declining it. A link challenge can only be withdrawn — anyone
 * else simply doesn't accept it. False when it was already gone.
 */
export async function withdrawDuelInvite(
  userId: string,
  inviteId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const inviteRef = invites().doc(inviteId) as DocumentReference;
  return firestore.runTransaction(async (tx: Transaction) => {
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) return false;
    const invite = inviteSnap.data() as DuelInvite;
    if (invite.fromUserId !== userId && invite.toUserId !== userId) {
      throw new DuelError("FORBIDDEN");
    }
    const senderRef = profiles().doc(invite.fromUserId) as DocumentReference;
    const sender = readProfile(await tx.get(senderRef));
    tx.delete(inviteRef);
    if (sender) {
      tx.update(senderRef, {
        invites: liveTickets(sender.invites ?? [], now).filter(
          (entry) => entry.id !== inviteId,
        ),
        updatedAt: now,
      });
    }
    return true;
  });
}

/**
 * A challenge as a link's visitor sees it. One sent to somebody else by name
 * is not shown to anyone but its two players.
 */
export async function getDuelInviteForViewer(
  userId: string,
  inviteId: string,
  now: number = Date.now(),
): Promise<DuelInviteView> {
  const snap: DocumentSnapshot = await (
    invites().doc(inviteId) as DocumentReference
  ).get();
  if (!snap.exists) throw new DuelError("CLOSED");
  const invite = snap.data() as DuelInvite;
  if (invite.expiresAt <= now) throw new DuelError("CLOSED");
  if (
    invite.toUserId !== null &&
    invite.toUserId !== userId &&
    invite.fromUserId !== userId
  ) {
    throw new DuelError("FORBIDDEN");
  }
  return toDuelInviteView(invite);
}

// ── Runs ─────────────────────────────────────────────────────────────────────

/**
 * Books one scored run of a duel session: always an attempt, and the new best
 * when it beats the old one. A player who pressed Ready sends no more.
 *
 * The first run of a duel also nudges an opponent who hasn't played yet —
 * "your move" brings back the half of the walkovers that are just forgetting.
 */
export async function submitDuelRun(
  userId: string,
  run: DuelRunSubmission,
  now: number = Date.now(),
): Promise<DuelRunResult> {
  const duelRef = duels().doc(run.duelId) as DocumentReference;
  return firestore.runTransaction(
    async (tx: Transaction): Promise<DuelRunResult> => {
      const snap = await tx.get(duelRef);
      if (!snap.exists) throw new DuelError("NOT_FOUND");
      const duel = snap.data() as DuelDoc;
      const me = duel.players[userId];
      if (!me || !duel.playerIds.includes(userId))
        throw new DuelError("FORBIDDEN");
      if (!canPlayerRun(duel, userId, now)) throw new DuelError("CLOSED");

      const score = Math.max(0, Math.round(run.score));
      const isNewBest = score > me.bestScore;
      const attempts = me.attempts + 1;
      const key = `players.${userId}`;
      tx.update(duelRef, {
        [`${key}.attempts`]: attempts,
        [`${key}.lastAttemptAt`]: now,
        ...(isNewBest
          ? {
              [`${key}.bestScore`]: score,
              [`${key}.bestAccuracy`]: Math.max(
                0,
                Math.min(100, Math.round(run.accuracy)),
              ),
              [`${key}.bestBpm`]: Number.isFinite(run.bpm)
                ? Math.round(run.bpm!)
                : null,
            }
          : {}),
      });

      const opponentId = duel.playerIds.find((id) => id !== userId);
      const opponent = opponentId ? duel.players[opponentId] : undefined;
      if (me.attempts === 0 && opponentId && opponent?.attempts === 0) {
        const exerciseTitle = getDuelExercise(duel.exerciseId)?.title;
        notify(tx, {
          userId: opponentId,
          type: "duel_opponent_played",
          duelId: duel.id,
          ...(exerciseTitle ? { exerciseTitle } : {}),
          // A ranked opponent stays anonymous until the end.
          ...(duel.friendly ? { opponentName: me.displayName } : {}),
        });
      }

      return {
        attempts,
        bestScore: isNewBest ? score : me.bestScore,
        isNewBest,
      };
    },
  );
}

// ── Cron: expiry, reminders, settlement ──────────────────────────────────────

/** Drops one expired ticket from the queue and from its owner's profile. */
async function expireTicket(ticketId: string, now: number): Promise<void> {
  const ticketRef = queue().doc(ticketId) as DocumentReference;
  await firestore.runTransaction(async (tx: Transaction) => {
    const ticketSnap = await tx.get(ticketRef);
    if (!ticketSnap.exists) return;
    const ticket = ticketSnap.data() as DuelTicket;
    if (ticket.expiresAt > now) return;
    const profileRef = profiles().doc(ticket.userId) as DocumentReference;
    const profile = readProfile(await tx.get(profileRef));
    tx.delete(ticketRef);
    tx.delete(waitingLog(ticketId));
    if (profile) {
      tx.update(profileRef, {
        tickets: liveTickets(profile.tickets ?? [], now).filter(
          (entry) => entry.id !== ticketId,
        ),
        updatedAt: now,
      });
    }
  });
}

/** Drops one challenge nobody answered, freeing the sender's slot. */
async function expireInvite(inviteId: string, now: number): Promise<void> {
  const inviteRef = invites().doc(inviteId) as DocumentReference;
  await firestore.runTransaction(async (tx: Transaction) => {
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) return;
    const invite = inviteSnap.data() as DuelInvite;
    if (invite.expiresAt > now) return;
    const senderRef = profiles().doc(invite.fromUserId) as DocumentReference;
    const sender = readProfile(await tx.get(senderRef));
    tx.delete(inviteRef);
    if (sender) {
      tx.update(senderRef, {
        invites: liveTickets(sender.invites ?? [], now).filter(
          (entry) => entry.id !== inviteId,
        ),
        updatedAt: now,
      });
    }
  });
}

/**
 * Nudges whoever has not played yet: with a day left, then with a few hours
 * left. Each due reminder moves `remindAt` on to the next one, or clears it.
 */
async function remindDuel(duelId: string, now: number): Promise<void> {
  const duelRef = duels().doc(duelId) as DocumentReference;
  await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(duelRef);
    if (!snap.exists) return;
    const duel = snap.data() as DuelDoc;
    if (duel.remindAt === undefined || duel.remindAt > now) return;
    // A cron run that came late may already be past the next one: this one is the last then.
    const next = nextRemindAt(duel, duel.remindAt);
    const isNextAhead = duel.status === "active" && next !== null && next > now;
    tx.update(duelRef, {
      remindAt: isNextAhead ? next : FieldValue.delete(),
    });
    if (duel.status !== "active") return;
    const exerciseTitle = getDuelExercise(duel.exerciseId)?.title;
    const hoursLeft = reminderHoursLeft(duel, now);
    for (const playerId of duel.playerIds) {
      if ((duel.players[playerId]?.attempts ?? 0) > 0) continue;
      notify(tx, {
        userId: playerId,
        type: "duel_reminder",
        duelId,
        hoursLeft,
        ...(exerciseTitle ? { exerciseTitle } : {}),
      });
    }
  });
}

/**
 * Closes one duel: picks the winner, moves both ratings (not on a friendly
 * duel), pays the Fame for taking part, files the duel under both players'
 * recent duels and tells them how it went. Idempotent — the status is checked
 * and flipped in the same transaction.
 */
export async function settleDuelById(
  duelId: string,
  now: number = Date.now(),
): Promise<void> {
  const duelRef = duels().doc(duelId) as DocumentReference;
  await firestore.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(duelRef);
    if (!snap.exists) return;
    const duel = snap.data() as DuelDoc;
    if (
      duel.status !== "active" ||
      duel.settleAt === undefined ||
      duel.settleAt > now
    )
      return;

    const [aId, bId] = duel.playerIds;
    const refs = {
      [aId]: profiles().doc(aId) as DocumentReference,
      [bId]: profiles().doc(bId) as DocumentReference,
    };
    const userRefs = {
      [aId]: firestore.collection("users").doc(aId) as DocumentReference,
      [bId]: firestore.collection("users").doc(bId) as DocumentReference,
    };
    const [aSnap, bSnap, aUserSnap, bUserSnap] = await Promise.all([
      tx.get(refs[aId]),
      tx.get(refs[bId]),
      tx.get(userRefs[aId]),
      tx.get(userRefs[bId]),
    ]);
    const stored: Record<string, DuelProfile | null> = {
      [aId]: readProfile(aSnap),
      [bId]: readProfile(bSnap),
    };
    const users: Record<string, DocumentSnapshot> = {
      [aId]: aUserSnap,
      [bId]: bUserSnap,
    };

    const settlement = settleDuel(duel, {
      [aId]: {
        rating: stored[aId]?.rating ?? DUEL_START_RATING,
        played: stored[aId]?.played ?? 0,
      },
      [bId]: {
        rating: stored[bId]?.rating ?? DUEL_START_RATING,
        played: stored[bId]?.played ?? 0,
      },
    });
    const fame = Object.fromEntries(
      duel.playerIds.map((id) => [
        id,
        duelFamePayout(
          settlement.players[id].result,
          duel.players[id]?.attempts ?? 0,
          stored[id],
          now,
        ),
      ]),
    );
    const exerciseTitle = getDuelExercise(duel.exerciseId)?.title;

    tx.update(duelRef, {
      status: "finished",
      outcome: { ...settlement.outcome, settledAt: now },
      settleAt: FieldValue.delete(),
      remindAt: FieldValue.delete(),
      ...Object.fromEntries(
        duel.playerIds.flatMap((id) => [
          [`players.${id}.ratingBefore`, settlement.players[id].ratingBefore],
          [`players.${id}.ratingAfter`, settlement.players[id].ratingAfter],
          [`players.${id}.fameAwarded`, fame[id].fame],
        ]),
      ),
    });

    // The public row — names, scores, who won. Same transaction as the status
    // flip, so a duel is settled and announced together or not at all. `set`, not
    // `create`: the id is the duel's, and a rewrite is harmless where an
    // ALREADY_EXISTS would abort the settlement.
    const resultRow = buildDuelResultLog({
      ...duel,
      status: "finished",
      outcome: { ...settlement.outcome, settledAt: now },
      players: Object.fromEntries(
        duel.playerIds.map((id) => [
          id,
          {
            ...duel.players[id],
            ratingBefore: settlement.players[id].ratingBefore,
            ratingAfter: settlement.players[id].ratingAfter,
          },
        ]),
      ),
    });
    if (resultRow) {
      tx.set(
        firestore.collection("logs").doc(duelResultLogId(duelId)),
        resultRow,
      );
    }

    for (const id of duel.playerIds) {
      const opponentId = id === aId ? bId : aId;
      const side = settlement.players[id];
      const profile =
        stored[id] ??
        emptyProfile(
          {
            userId: id,
            displayName: duel.players[id].displayName,
            avatar: duel.players[id].avatar,
            lvl: duel.players[id].lvl,
          },
          now,
        );
      tx.set(
        refs[id],
        {
          ...(stored[id] ? {} : profile),
          ...settledProfileUpdate(profile, duelId, side, now, {
            friendly: !!duel.friendly,
            fame: fame[id],
          }),
        },
        { merge: true },
      );
      // An increment, never `balance + fame`: a session filed meanwhile keeps its Fame.
      // A deleted account just isn't paid.
      if (users[id].exists) awardFame(tx, users[id], fame[id].fame);
      notify(tx, {
        userId: id,
        type: "duel_result",
        duelId,
        duelResult: side.result,
        ratingDelta: side.ratingAfter - side.ratingBefore,
        ...(fame[id].fame > 0 ? { fameAwarded: fame[id].fame } : {}),
        // Settled, so the opponent is no longer a secret.
        opponentName: duel.players[opponentId]?.displayName ?? "Anonymous",
        ...(exerciseTitle ? { exerciseTitle } : {}),
      });
    }
  });
}

/**
 * The cron's whole job: sweep expired tickets and challenges, send due
 * reminders, settle finished duels. Each item fails on its own — the next run
 * tries it again.
 */
export async function runDuelCron(now: number = Date.now()) {
  const [expiredSnap, expiredInvitesSnap, remindSnap, dueSnap] =
    await Promise.all([
      queue().where("expiresAt", "<=", now).limit(CRON_BATCH).get(),
      invites().where("expiresAt", "<=", now).limit(CRON_BATCH).get(),
      duels().where("remindAt", "<=", now).limit(CRON_BATCH).get(),
      duels().where("settleAt", "<=", now).limit(CRON_BATCH).get(),
    ]);
  const ids = (snap: { docs: QueryDocumentSnapshot[] }) =>
    snap.docs.map((doc) => doc.id);

  const run = async (
    label: string,
    list: string[],
    job: (id: string) => Promise<void>,
  ) => {
    let done = 0;
    for (const id of list) {
      try {
        await job(id);
        done++;
      } catch (error) {
        console.error(`[duels] ${label} ${id} failed`, error);
      }
    }
    return done;
  };

  return {
    expired: await run("expiring ticket", ids(expiredSnap), (id) =>
      expireTicket(id, now),
    ),
    expiredInvites: await run(
      "expiring challenge",
      ids(expiredInvitesSnap),
      (id) => expireInvite(id, now),
    ),
    reminded: await run("reminding", ids(remindSnap), (id) =>
      remindDuel(id, now),
    ),
    settled: await run("settling", ids(dueSnap), (id) =>
      settleDuelById(id, now),
    ),
  };
}

// ── Ready ────────────────────────────────────────────────────────────────────

/**
 * Ready: the player's best is final and no more runs land from them. The
 * second Ready moves `settleAt` to now and settles the duel on the spot — no
 * run can be in flight, since neither side takes runs any more. Should that
 * settlement fail, the cron finds the due `settleAt` on its next pass.
 */
export async function markDuelReady(
  userId: string,
  duelId: string,
  now: number = Date.now(),
): Promise<DuelReadyResult> {
  const duelRef = duels().doc(duelId) as DocumentReference;
  const isSettleDue = await firestore.runTransaction(
    async (tx: Transaction): Promise<boolean> => {
      const snap = await tx.get(duelRef);
      if (!snap.exists) throw new DuelError("NOT_FOUND");
      const duel = snap.data() as DuelDoc;
      const me = duel.players[userId];
      if (!me || !duel.playerIds.includes(userId))
        throw new DuelError("FORBIDDEN");
      if (me.readyAt) return duel.status === "active" && isEveryoneReady(duel);
      const refusal = readyRefusal(duel, userId, now);
      if (refusal) throw new DuelError(refusal);

      const isLast = isEveryoneReady({
        playerIds: duel.playerIds,
        players: { ...duel.players, [userId]: { ...me, readyAt: now } },
      });
      tx.update(duelRef, {
        [`players.${userId}.readyAt`]: now,
        ...(isLast ? { settleAt: now } : {}),
      });
      return isLast;
    },
  );
  if (!isSettleDue) return { isSettled: false };
  try {
    await settleDuelById(duelId, now);
    return { isSettled: true };
  } catch (error) {
    console.error(`[duels] settling ${duelId} on ready failed`, error);
    return { isSettled: false };
  }
}

// ── Overview ─────────────────────────────────────────────────────────────────

const toRankingEntry = (profile: DuelProfile): DuelRankingEntry => ({
  userId: profile.userId,
  displayName: profile.displayName,
  avatar: profile.avatar,
  lvl: profile.lvl,
  rating: profile.rating ?? DUEL_START_RATING,
  wins: profile.wins ?? 0,
  losses: profile.losses ?? 0,
  draws: profile.draws ?? 0,
});

/** Everything the duels page shows the player, opponents masked while duels run. */
export async function getDuelOverview(
  userId: string,
  now: number = Date.now(),
): Promise<DuelOverview> {
  const profile = readProfile(
    await (profiles().doc(userId) as DocumentReference).get(),
  );
  const activeIds = (profile?.active ?? []).map((entry) => entry.duelId);
  const recentIds = (profile?.recentDuelIds ?? []).filter(
    (id) => !activeIds.includes(id),
  );
  const duelRefs = [...activeIds, ...recentIds].map(
    (id) => duels().doc(id) as DocumentReference,
  );
  const sentInviteRefs = liveTickets(profile?.invites ?? [], now).map(
    (entry) => invites().doc(entry.id) as DocumentReference,
  );

  const [
    duelSnaps,
    sentInviteSnaps,
    receivedInvitesSnap,
    rankingSnap,
    rankedCount,
    waitingSnap,
    liveCount,
    aboveCount,
    feedSnap,
    userSnap,
  ] = await Promise.all([
    duelRefs.length
      ? (firestore.getAll(...duelRefs) as Promise<DocumentSnapshot[]>)
      : Promise.resolve([]),
    sentInviteRefs.length
      ? (firestore.getAll(...sentInviteRefs) as Promise<DocumentSnapshot[]>)
      : Promise.resolve([]),
    invites().where("toUserId", "==", userId).limit(INVITES_IN_SCAN).get(),
    profiles().orderBy("rating", "desc").limit(DUEL_RANKING_SIZE).get(),
    profiles().where("rating", ">=", 0).count().get(),
    // The queue is a handful of tickets at most — read them, so the join
    // dialog can tell whose ticket a pick would meet.
    queue().where("expiresAt", ">", now).limit(QUEUE_SCAN).get(),
    duels().where("status", "==", "active").count().get(),
    profile?.rating !== undefined
      ? profiles().where("rating", ">", profile.rating).count().get()
      : Promise.resolve(null),
    // Only settled duels carry `outcome`, so ordering by it leaves the running
    // ones out — no status filter, no composite index.
    duels().orderBy("outcome.settledAt", "desc").limit(DUEL_FEED_SIZE).get(),
    // Never picked a league: start where the onboarding answer points. One
    // read, and only until the first join saves a pick on the profile.
    profile?.league === undefined
      ? (firestore.collection("users").doc(userId) as DocumentReference).get()
      : Promise.resolve(null),
  ]);
  const league: DuelLeague = userSnap
    ? leagueForOnboardingLevel(userSnap.data()?.onboarding?.level)
    : normalizeDuelLeague(profile?.league);

  const views = new Map<string, DuelView>();
  for (const snap of duelSnaps) {
    if (!snap.exists) continue;
    const view = toDuelView(snap.data() as DuelDoc, userId);
    if (view) views.set(view.id, view);
  }
  const pick = (ids: string[]) =>
    ids.map((id) => views.get(id)).filter((view): view is DuelView => !!view);
  const myLiveTickets = liveTickets(profile?.tickets ?? [], now);
  const liveInvite = (invite: DuelInvite) => invite.expiresAt > now;
  const othersWaiting = waitingSnap.docs
    .map((doc: QueryDocumentSnapshot) => doc.data() as DuelTicket)
    .filter((ticket) => ticket.userId !== userId);

  return {
    rating: profile?.rating ?? DUEL_START_RATING,
    isRated: profile?.rating !== undefined,
    rank: aboveCount ? aboveCount.data().count + 1 : null,
    played: profile?.played ?? 0,
    wins: profile?.wins ?? 0,
    losses: profile?.losses ?? 0,
    draws: profile?.draws ?? 0,
    tickets: myLiveTickets.sort((a, b) => a.createdAt - b.createdAt),
    invitesOut: sentInviteSnaps
      .filter((snap) => snap.exists)
      .map((snap) => snap.data() as DuelInvite)
      .filter(liveInvite)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map(toDuelInviteView),
    invitesIn: receivedInvitesSnap.docs
      .map((doc: QueryDocumentSnapshot) => doc.data() as DuelInvite)
      .filter(liveInvite)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map(toDuelInviteView),
    categories: normalizeDuelCategories(profile?.categories),
    league,
    active: pick(activeIds).sort((a, b) => a.endsAt - b.endsAt),
    recent: pick(recentIds).filter((view) => view.status === "finished"),
    ranking: rankingSnap.docs.map((doc: QueryDocumentSnapshot) =>
      toRankingEntry(doc.data() as DuelProfile),
    ),
    rankedPlayers: rankedCount.data().count,
    feed: decidedFeed(
      feedSnap.docs
        .map((doc: QueryDocumentSnapshot) =>
          toDuelFeedEntry(doc.data() as DuelDoc),
        )
        .filter((entry): entry is DuelFeedEntry => !!entry),
    ),
    waitingOthers: othersWaiting.length,
    waiting: othersWaiting.map((ticket) => ({
      league: normalizeDuelLeague(ticket.league),
      categories: normalizeDuelCategories(ticket.categories),
    })),
    liveDuels: liveCount.data().count,
  };
}

/** The duel a practice session is about to play — only for one of its players. */
export async function getDuelForPlayer(
  userId: string,
  duelId: string,
): Promise<DuelView> {
  const snap: DocumentSnapshot = await (
    duels().doc(duelId) as DocumentReference
  ).get();
  if (!snap.exists) throw new DuelError("NOT_FOUND");
  const view = toDuelView(snap.data() as DuelDoc, userId);
  if (!view) throw new DuelError("FORBIDDEN");
  return view;
}
