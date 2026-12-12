import { recordPlanView } from "lib/exercisePlans/planEngagement";
import { planEngagementRoute } from "lib/exercisePlans/planEngagementRoute";

/** A community plan's preview was opened: counts the view and says whether the player may rate it. */
export default planEngagementRoute("view", (uid, body) =>
  recordPlanView(uid, body.planId),
);
