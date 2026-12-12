import { SCALE_TREE_POSITIONS } from "./scaleTreeNodes";

/** Node id prefix of every scale, in the order the scale list shows them. */
export const SCALE_PREFIX: Record<string, string> = {
  minor_pentatonic: "min_pent",
  major_pentatonic: "maj_pent",
  minor: "nat_minor",
  major: "major",
  dorian: "dorian",
  phrygian: "phrygian",
  mixolydian: "mixolydian",
  lydian: "lydian",
  locrian: "locrian",
};

/** The patterns of every box, left to right: the spine first, then its branch. */
export const PATTERN_ORDER = [
  "asc",
  "desc",
  "asc_desc",
  "thirds",
  "fourths",
  "seq3",
  "seq4",
] as const;

export interface BoardNode {
  id: string;
  data?: { status?: string };
}

/**
 * A scale's nodes in the order the board reads: the single-string gate, then
 * box by box, each one left to right. Nodes of other scales are ignored.
 */
export function boardOrder<T extends BoardNode>(scaleType: string, nodes: T[]): T[] {
  const prefix = SCALE_PREFIX[scaleType] ?? scaleType;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ids = [
    `${prefix}_single_string`,
    ...(SCALE_TREE_POSITIONS[scaleType] ?? []).flatMap((pos) =>
      PATTERN_ORDER.map((pattern) => `${prefix}_pos${pos}_${pattern}`),
    ),
  ];
  return ids.flatMap((id) => {
    const node = byId.get(id);
    return node ? [node] : [];
  });
}

const isPlayable = (node: BoardNode) => {
  const status = node.data?.status ?? "locked";
  return status !== "locked" && status !== "completed";
};

/** The first node of a scale the player can take now, read like the board. */
export function findNextNode<T extends BoardNode>(
  scaleType: string,
  nodes: T[],
): T | undefined {
  return boardOrder(scaleType, nodes).find(isPlayable);
}

/**
 * Where a finished tree leads: the first other scale, in list order, that has
 * a node to play now — and that node.
 */
export function findNextScale<T extends BoardNode>(
  currentScaleType: string,
  nodes: T[],
): { scaleType: string; node: T } | undefined {
  for (const scaleType of Object.keys(SCALE_PREFIX)) {
    if (scaleType === currentScaleType) continue;
    const node = findNextNode(scaleType, nodes);
    if (node) return { scaleType, node };
  }
  return undefined;
}
