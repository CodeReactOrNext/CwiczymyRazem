import { feedbackRoute } from "lib/feedback/feedbackApi";
import {
  editFeedbackComment,
  editFeedbackThread,
  toThreadNumber,
} from "lib/feedback/feedbackBoard";

/** Its author fixes what they wrote: a comment when `entryId` names one, the thread's title and text otherwise. */
export default feedbackRoute("edit", (session, body) => {
  const number = toThreadNumber(body.number);
  return body.entryId === undefined
    ? editFeedbackThread(session, number, body)
    : editFeedbackComment(session, number, body.entryId, body.body);
});
