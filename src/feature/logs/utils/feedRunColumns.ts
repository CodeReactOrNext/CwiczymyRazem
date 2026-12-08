import type { ReactNode } from "react";

/** What a feed number measures — decides the width of its column in a phone's run table. */
export type FeedStatKind =
  | "points"
  | "time"
  | "score"
  | "accuracy"
  | "tempo"
  | "place";

export interface FeedStatItem {
  label: string;
  value: ReactNode;
  kind?: FeedStatKind;
}

/** A number a feed row reports, under the name of what it measures. Falsy entries are skipped. */
export type FeedStat = FeedStatItem | false | null | undefined;

export interface FeedRunColumn {
  slot: number;
  label: string;
  kind?: FeedStatKind;
}

/** Columns a phone's run table still fits side by side with Points among them. */
const MAX_COLUMNS_WITH_POINTS = 4;

/**
 * The columns of a table of runs: one for every slot at least one run has a number in, in slot
 * order. `foldsPoints` says the table is too wide for a phone — six columns got 44px each, and
 * the score ran into the accuracy — so there the points leave the table and are summed up beside
 * the exercise's name instead.
 */
export const getFeedRunColumns = (
  runs: FeedStat[][],
): { columns: FeedRunColumn[]; foldsPoints: boolean } => {
  const slotCount = Math.max(0, ...runs.map((run) => run.length));
  const columns: FeedRunColumn[] = [];

  for (let slot = 0; slot < slotCount; slot += 1) {
    const named = runs
      .map((run) => run[slot])
      .find((stat): stat is FeedStatItem => Boolean(stat));
    if (named) columns.push({ slot, label: named.label, kind: named.kind });
  }

  return {
    columns,
    foldsPoints:
      columns.length > MAX_COLUMNS_WITH_POINTS &&
      columns.some((column) => column.kind === "points"),
  };
};
