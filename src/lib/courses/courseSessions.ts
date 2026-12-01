import type { CourseSessionPayload } from "feature/courses/utils/courseSession";
import { sanitizeCourseSession } from "feature/courses/utils/courseSession";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * `users/{uid}/courseSessions/{reportId}` — which course a practice report
 * belonged to and which lessons it covered.
 *
 * Server only. The session history (`exerciseData`) and the feed (`logs`) are
 * read by other players, so a course's name can't live there; this collection
 * has no client rule at all, which leaves it to the Admin SDK. The owner reads
 * it back through `/api/courses/sessions`. The document id is the report's own
 * id (its date as ISO), so the practice log can pair the two.
 */
const sessionsOf = (uid: string) =>
  firestore.collection("users").doc(uid).collection("courseSessions");

// The practice log draws at most this many; older ones simply show as "Course".
const MAX_LISTED_SESSIONS = 1000;

export const saveCourseSession = (
  uid: string,
  reportId: string,
  course: CourseSessionPayload,
) => sessionsOf(uid).doc(reportId).set(course);

export const deleteCourseSession = (uid: string, reportId: string) =>
  sessionsOf(uid).doc(reportId).delete();

/** Every course session of a player, keyed by report id. */
export const listCourseSessions = async (
  uid: string,
): Promise<Record<string, CourseSessionPayload>> => {
  const snapshot = await sessionsOf(uid).limit(MAX_LISTED_SESSIONS).get();
  const sessions: Record<string, CourseSessionPayload> = {};
  snapshot.forEach((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    const course = sanitizeCourseSession(doc.data());
    if (course) sessions[doc.id] = course;
  });
  return sessions;
};
