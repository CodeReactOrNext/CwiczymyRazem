import { feedbackRoute } from "lib/feedback/feedbackApi";
import {
  deleteFeedbackComment,
  toThreadNumber,
} from "lib/feedback/feedbackBoard";

/** Its author or the owner takes a comment down. */
export default feedbackRoute("delete-comment", (session, body) =>
  deleteFeedbackComment(session, toThreadNumber(body.number), body.entryId),
);
