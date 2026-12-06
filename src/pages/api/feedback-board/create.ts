import { feedbackRoute } from "lib/feedback/feedbackApi";
import { createFeedbackThread } from "lib/feedback/feedbackBoard";

/** Files a new thread; the bot opens its Discord post. */
export default feedbackRoute("create", (session, body) =>
  createFeedbackThread(session, body),
);
