import { useQuery } from "@tanstack/react-query";
import { fetchRoadmapBoard } from "feature/supporterPanel/services/supporterPanel.service";

export const SUPPORTER_ROADMAP_KEY = ["supporter-roadmap"] as const;

const STALE_TIME = 30 * 1000;

/**
 * The supporter's wallet, as /api/supporter/board reports it. Named for the
 * roadmap board it once came with. Skipped entirely for anyone without the
 * badge — the route would 403.
 */
export const useSupporterRoadmap = (enabled: boolean) =>
  useQuery({
    queryKey: SUPPORTER_ROADMAP_KEY,
    queryFn: fetchRoadmapBoard,
    enabled,
    staleTime: STALE_TIME,
  });
