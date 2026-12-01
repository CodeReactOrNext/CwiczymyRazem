import axios from "axios";
import type { RoadmapVisibility } from "feature/aiCoach/types/roadmap.types";
import { auth } from "utils/firebase/client/firebase.utils";

/**
 * Switches the player's roadmap between public and private; going public
 * publishes their exercises on it too. Returns how many went public and the
 * titles of the ones that could not yet. Throws when it did not go through.
 */
export const setRoadmapVisibility = async (
  roadmapId: string,
  visibility: RoadmapVisibility,
): Promise<{ published: number; notReady: string[] }> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const idToken = await user.getIdToken();
  const { data } = await axios.post<{ published: number; notReady: string[] }>(
    "/api/roadmaps/visibility",
    { idToken, roadmapId, visibility },
  );
  return data;
};
