import { ratePlan } from "lib/exercisePlans/planEngagement";
import { planEngagementRoute } from "lib/exercisePlans/planEngagementRoute";

/** Thumbs up or down on a community plan the player has played, or `vote: null` to take it back. */
export default planEngagementRoute("rate", (uid, body) =>
  ratePlan(uid, body.planId, body.vote ?? null),
);
