import { useQuery } from "@tanstack/react-query";

import { fetchCourseSessions } from "../services/coursesApi";

export const courseSessionsQueryKey = ["course-sessions"] as const;

/**
 * The player's own course sessions, keyed by report id. The practice log uses
 * it to turn a session filed as "Course" back into the course and lessons it
 * covered. `enabled` keeps the request off for players who never logged one.
 */
export const useCourseSessions = (enabled: boolean) =>
  useQuery({
    queryKey: courseSessionsQueryKey,
    queryFn: fetchCourseSessions,
    enabled,
    staleTime: 10 * 60 * 1000,
  });
