import axios from "axios";
import type {
  PlanViewerState,
  PlanVote,
  PlanVoteResult,
} from "feature/exercisePlan/types/planStats.types";
import { auth } from "utils/firebase/client/firebase.utils";

const post = async <T>(url: string, body: Record<string, unknown>): Promise<T> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const idToken = await user.getIdToken();
  const { data } = await axios.post<T>(url, { idToken, ...body });
  return data;
};

/** Counts a view of a community plan (once a day, never the author's) and reads the viewer's standing. */
export const recordPlanView = (planId: string) =>
  post<PlanViewerState>("/api/exercise-plans/view", { planId });

/** Thumbs up / down on a played community plan; `null` takes the vote back. */
export const ratePlan = (planId: string, vote: PlanVote | null) =>
  post<PlanVoteResult>("/api/exercise-plans/rate", { planId, vote });
