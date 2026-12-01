/**
 * The one curated roadmap anyone can walk — Rhythm Guitar Basics, the one most
 * players are on. The rest, like the players' roadmaps, are the supporters'.
 */
export const FREE_ROADMAP_ID = "d44c57a7-c2e4-4115-9abb-dde4d318e5f7";

/**
 * Whether a curated roadmap opens for this player: always with the badge,
 * always the free one, and any roadmap they started before the rest went
 * behind the badge — nobody loses a road they are already on.
 */
export const canOpenCuratedRoadmap = (
  roadmapId: string,
  { isSupporter, started }: { isSupporter: boolean; started: boolean },
): boolean => isSupporter || started || roadmapId === FREE_ROADMAP_ID;
