import { planStatsDayKey } from "feature/exercisePlan/utils/planStats";

/** The parts of a session log the play count reads. */
export interface PlanPlayLog {
  uid?: unknown;
  timestamp?: unknown;
  points?: unknown;
}

export interface PlanPlaysCount {
  plays: number;
  /** Each player who played the plan, with the last day they did. */
  players: Record<string, string>;
}

const dayOf = (timestamp: unknown): string | null => {
  if (typeof timestamp !== "string" && typeof timestamp !== "number") return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : planStatsDayKey(date);
};

/**
 * A plan's plays recounted from its session logs, by the same rules the report
 * route counts them live (lib/exercisePlans/planEngagement): scored sessions
 * only, never the author's, one per player per day. The logs hold every
 * session that was counted live, so the recount can run again at any time.
 */
export const countPlanPlays = (
  logs: readonly PlanPlayLog[],
  authorId: string,
): PlanPlaysCount => {
  const playerDays = new Set<string>();
  const players: Record<string, string> = {};

  for (const log of logs) {
    const uid = typeof log.uid === "string" ? log.uid : null;
    const day = dayOf(log.timestamp);
    const points = typeof log.points === "number" ? log.points : 0;
    if (!uid || uid === authorId || !day || points <= 0) continue;

    playerDays.add(`${uid}|${day}`);
    if (!players[uid] || players[uid] < day) players[uid] = day;
  }

  return { plays: playerDays.size, players };
};
