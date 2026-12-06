import { feedbackRoute } from "lib/feedback/feedbackApi";
import { readFeedbackBoard } from "lib/feedback/feedbackBoard";

/** The board: one status's threads, newest first, and how many each status holds. */
export default feedbackRoute("list", (session, body) =>
  readFeedbackBoard(session.uid, body.status === "closed" ? "closed" : "open"),
);
