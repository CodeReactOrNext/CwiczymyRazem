import { feedbackRoute } from "lib/feedback/feedbackApi";
import { setFeedbackStatus, toThreadNumber } from "lib/feedback/feedbackBoard";

/** Closes (with a reason) or reopens a thread — its author or the owner. */
export default feedbackRoute("status", (session, body) =>
  setFeedbackStatus(
    session,
    toThreadNumber(body.number),
    body.status,
    body.reason,
  ),
);
