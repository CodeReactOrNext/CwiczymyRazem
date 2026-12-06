import { feedbackRoute } from "lib/feedback/feedbackApi";
import { toggleFeedbackVote, toThreadNumber } from "lib/feedback/feedbackBoard";

/** Thumbs-up on a thread, or off again. */
export default feedbackRoute("vote", (session, body) =>
  toggleFeedbackVote(session.uid, toThreadNumber(body.number)),
);
