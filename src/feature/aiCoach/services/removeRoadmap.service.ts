import axios from "axios";
import { auth } from "utils/firebase/client/firebase.utils";

/**
 * `delete`: a roadmap the player generated, gone for everyone along with every
 * run through it. `leave`: off the player's list, their progress reset.
 * Throws when it did not go through.
 */
export const removeRoadmap = async (
  roadmapId: string,
  action: "delete" | "leave",
): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const idToken = await user.getIdToken();
  await axios.post("/api/roadmaps/remove", { idToken, roadmapId, action });
};
