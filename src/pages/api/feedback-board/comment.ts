import { feedbackRoute } from "lib/feedback/feedbackApi";
import { addFeedbackComment, toThreadNumber } from "lib/feedback/feedbackBoard";

/** Adds a comment, mirrored into the thread's Discord post. */
export default feedbackRoute("comment", (session, body) =>
  addFeedbackComment(session, toThreadNumber(body.number), body.body),
);
