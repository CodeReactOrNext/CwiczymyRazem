import { feedbackRoute } from "lib/feedback/feedbackApi";
import { readFeedbackThread, toThreadNumber } from "lib/feedback/feedbackBoard";

/** One thread with its timeline; pulls in the replies written on Discord since the last read. */
export default feedbackRoute("thread", (session, body) =>
  readFeedbackThread(session, toThreadNumber(body.number)),
);
