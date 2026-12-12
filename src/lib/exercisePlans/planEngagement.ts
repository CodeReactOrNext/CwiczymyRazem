import { EXERCISE_PLANS_COLLECTION } from "feature/exercisePlan/services/constants";
import type {
  CommunityPlanPrompt,
  PlanStats,
  PlanViewerState,
  PlanVote,
  PlanVoteResult,
} from "feature/exercisePlan/types/planStats.types";
import {
  applyVote,
  isPlanVote,
  isStoredPlanId,
  planStatsDayKey,
  readPlanStats,
  voteDelta,
} from "feature/exercisePlan/utils/planStats";
import type { DocumentData, DocumentReference, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * Plays, views and ratings of community plans. Admin SDK only: the counters
 * live on the plan document under `stats`, which the rules keep out of the
 * owner's reach, and each player's part lives in
 * `exercisePlans/{planId}/players/{uid}`, which no client can read or write.
 *
 * A player counts once per server day for views and once per day for plays,
 * and the author never counts at all — the numbers say how many other people
 * use the plan, not how often its author opens it.
 */

export type PlanEngagementErrorCode = "BAD_INPUT" | "NOT_FOUND" | "FORBIDDEN";

export class PlanEngagementError extends Error {
  constructor(public readonly code: PlanEngagementErrorCode) {
    super(code);
  }
}

/** One player's history with one plan. */
interface PlanPlayerRecord {
  played?: boolean;
  lastPlayDay?: string;
  lastViewDay?: string;
  vote?: PlanVote | null;
}

const planRef = (planId: string) =>
  firestore.collection(EXERCISE_PLANS_COLLECTION).doc(planId) as DocumentReference;

const playerRef = (planId: string, uid: string) =>
  planRef(planId).collection("players").doc(uid) as DocumentReference;

const readPlayer = (data: DocumentData | undefined): PlanPlayerRecord => ({
  played: data?.played === true,
  lastPlayDay: typeof data?.lastPlayDay === "string" ? data.lastPlayDay : undefined,
  lastViewDay: typeof data?.lastViewDay === "string" ? data.lastViewDay : undefined,
  vote: isPlanVote(data?.vote) ? data.vote : null,
});

const planTitleOf = (title: unknown): string => {
  if (typeof title === "string") return title;
  if (title && typeof title === "object") {
    const localized = title as { en?: unknown; pl?: unknown };
    if (typeof localized.en === "string") return localized.en;
    if (typeof localized.pl === "string") return localized.pl;
  }
  return "";
};

const requirePlanId = (planId: unknown): string => {
  if (!isStoredPlanId(planId)) throw new PlanEngagementError("BAD_INPUT");
  return planId;
};

/** The published plan behind an id, read inside the transaction; anything else is "not found". */
const readPublishedPlan = async (t: Transaction, planId: string) => {
  const snapshot = await t.get(planRef(planId));
  const data = snapshot.data();
  if (!snapshot.exists || !data || data.isPublic !== true) {
    throw new PlanEngagementError("NOT_FOUND");
  }
  return data;
};

/**
 * The player opened a community plan's preview: one view a day, unless it is
 * their own plan. Answers with what the preview shows — the counters and
 * whether this player may rate it.
 */
export async function recordPlanView(
  uid: string,
  rawPlanId: unknown,
  now: Date = new Date(),
): Promise<PlanViewerState> {
  const planId = requirePlanId(rawPlanId);
  const today = planStatsDayKey(now);

  return firestore.runTransaction(async (t: Transaction) => {
    const plan = await readPublishedPlan(t, planId);
    const isOwn = plan.userId === uid;
    const stats: PlanStats = readPlanStats(plan.stats);
    if (isOwn) return { stats, isOwn, canRate: false, myVote: null };

    const player = readPlayer((await t.get(playerRef(planId, uid))).data());
    if (player.lastViewDay !== today) {
      t.update(planRef(planId), { "stats.views": FieldValue.increment(1) });
      t.set(playerRef(planId, uid), { lastViewDay: today }, { merge: true });
      stats.views += 1;
    }

    return { stats, isOwn, canRate: !!player.played, myVote: player.vote ?? null };
  });
}

/**
 * A scored session of the plan was filed. Counts one play a day for a player
 * who is not the plan's author, marks them as having played it (which is what
 * lets them rate it), and answers with the prompt the session summary shows.
 * Null for anything that is not someone else's published plan.
 */
export async function recordPlanPlay(
  uid: string,
  rawPlanId: unknown,
  now: Date = new Date(),
): Promise<CommunityPlanPrompt | null> {
  // Built-in plans, auto plans and single exercises never reach Firestore.
  if (!isStoredPlanId(rawPlanId)) return null;
  const planId = rawPlanId;
  const today = planStatsDayKey(now);

  try {
    return await firestore.runTransaction(async (t: Transaction) => {
      const plan = await readPublishedPlan(t, planId);
      if (plan.userId === uid) return null;

      const player = readPlayer((await t.get(playerRef(planId, uid))).data());
      const stats = readPlanStats(plan.stats);
      if (player.lastPlayDay !== today) {
        t.update(planRef(planId), { "stats.plays": FieldValue.increment(1) });
        stats.plays += 1;
      }
      t.set(
        playerRef(planId, uid),
        { played: true, lastPlayDay: today },
        { merge: true },
      );

      return {
        planId,
        title: planTitleOf(plan.title),
        authorName:
          typeof plan.authorUsername === "string" ? plan.authorUsername : null,
        myVote: player.vote ?? null,
        stats,
      };
    });
  } catch (error) {
    // A private plan of someone else's, or one deleted meanwhile.
    if (error instanceof PlanEngagementError) return null;
    throw error;
  }
}

/** Thumbs up, thumbs down, or `null` to take the vote back. Only for players who played the plan. */
export async function ratePlan(
  uid: string,
  rawPlanId: unknown,
  rawVote: unknown,
): Promise<PlanVoteResult> {
  const planId = requirePlanId(rawPlanId);
  let vote: PlanVote | null = null;
  if (rawVote !== null) {
    if (!isPlanVote(rawVote)) throw new PlanEngagementError("BAD_INPUT");
    vote = rawVote;
  }

  return firestore.runTransaction(async (t: Transaction) => {
    const plan = await readPublishedPlan(t, planId);
    if (plan.userId === uid) throw new PlanEngagementError("FORBIDDEN");

    const player = readPlayer((await t.get(playerRef(planId, uid))).data());
    if (!player.played) throw new PlanEngagementError("FORBIDDEN");

    const previous = player.vote ?? null;
    const stats = readPlanStats(plan.stats);
    if (previous === vote) return { stats, myVote: vote };

    const delta = voteDelta(previous, vote);
    t.update(planRef(planId), {
      "stats.up": FieldValue.increment(delta.up),
      "stats.down": FieldValue.increment(delta.down),
    });
    t.set(playerRef(planId, uid), { vote }, { merge: true });

    return { stats: applyVote(stats, previous, vote), myVote: vote };
  });
}
