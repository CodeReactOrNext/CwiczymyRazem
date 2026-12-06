import { feedbackRoute } from "lib/feedback/feedbackApi";
import {
  deleteFeedbackThread,
  FeedbackError,
  relabelFeedbackThread,
  toThreadNumber,
} from "lib/feedback/feedbackBoard";

/** Owner only: a new label for a thread, or the thread gone. */
export default feedbackRoute("moderate", async (session, body) => {
  const number = toThreadNumber(body.number);
  if (body.action === "relabel") {
    return relabelFeedbackThread(session, number, body.kind);
  }
  if (body.action === "delete") return deleteFeedbackThread(session, number);
  throw new FeedbackError("BAD_INPUT");
});
