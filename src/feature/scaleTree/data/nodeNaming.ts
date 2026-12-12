import type { Translate } from "lib/i18n/translate";

import type { NodeStatus, RequiredExercise } from "../types/scaleTree.types";
import { transposeFret } from "./scaleTreeKeys";

/** The parts of a node's data its name and its lock are worked out from. */
export interface NodeFacts {
  id: string;
  scaleType: string;
  status?: NodeStatus;
  prerequisites?: string[];
  requiredExercises?: RequiredExercise[];
}

export type NodeLookup = (id: string) => NodeFacts | undefined;

export const isGateNode = (id: string): boolean => id.includes("single_string");

/** The row a shape sits on, as the board labels it: "Box 1" or "Fret 5". */
export function shapeName(
  t: Translate,
  req: RequiredExercise | undefined,
  rootNote: string,
): string {
  return req?.boxNumber != null
    ? t("shape.box", { n: req.boxNumber })
    : t("shape.fret", { n: transposeFret(req?.position ?? 0, rootNote) });
}

/**
 * A node's name as the player knows it: the gate is "Single string" (with its
 * scale in front when it belongs to another tree), every other node its row
 * and its pattern — "Box 1 · Ascending".
 */
export function nodeName(
  t: Translate,
  node: NodeFacts,
  opts: { rootNote: string; scaleType: string; short?: boolean },
): string {
  if (isGateNode(node.id)) {
    return node.scaleType === opts.scaleType
      ? t("node.single_string")
      : `${t(`scales.${node.scaleType}`, node.scaleType)} · ${t("node.single_string")}`;
  }
  const req = node.requiredExercises?.[0];
  const pattern = req?.patternType ?? "";
  const patternName = opts.short
    ? t(`patterns_short.${pattern}`, pattern)
    : t(`patterns.${pattern}`, pattern);
  return `${shapeName(t, req, opts.rootNote)} · ${patternName}`;
}

/**
 * How a node names one of its own prerequisites: the step before it in the
 * same row by its pattern alone ("Ascending + Descending"), anything further
 * away in full ("Box 1 · Ascending").
 */
export function prerequisiteName(
  t: Translate,
  node: NodeFacts,
  prerequisite: NodeFacts,
  opts: { rootNote: string; scaleType: string },
): string {
  const sameRow =
    !isGateNode(prerequisite.id) &&
    !isGateNode(node.id) &&
    prerequisite.requiredExercises?.[0]?.position === node.requiredExercises?.[0]?.position;
  if (sameRow) {
    const pattern = prerequisite.requiredExercises?.[0]?.patternType ?? "";
    return t(`patterns.${pattern}`, pattern);
  }
  return nodeName(t, prerequisite, opts);
}

/** The first prerequisite of `node` the player has not passed yet. */
export function findBlocker(node: NodeFacts, lookup: NodeLookup): NodeFacts | undefined {
  return (node.prerequisites ?? [])
    .map(lookup)
    .find((prereq): prereq is NodeFacts => !!prereq && prereq.status !== "completed");
}

/**
 * Walks back from a locked node, blocker by blocker, to the nearest one the
 * player can play right now — where "go there" should lead, so a locked sheet
 * never sends them to another locked sheet.
 */
export function findPlayableBlocker(node: NodeFacts, lookup: NodeLookup): NodeFacts | undefined {
  let current = findBlocker(node, lookup);
  const seen = new Set<string>([node.id]);
  while (current && current.status === "locked" && !seen.has(current.id)) {
    seen.add(current.id);
    const next = findBlocker(current, lookup);
    if (!next) break;
    current = next;
  }
  return current && current.status !== "locked" ? current : undefined;
}
