import axios from "axios";
import type { CourseSessionPayload } from "feature/courses/utils/courseSession";
import type { PlaylistData } from "feature/courses/utils/youtubePlaylist";
import { auth } from "utils/firebase/client/firebase.utils";

const getIdToken = () => auth.currentUser!.getIdToken();

/** Reads a YouTube playlist for "Add a course". Rejects when the link isn't one we can open. */
export const fetchYoutubePlaylist = async (playlist: string): Promise<PlaylistData> => {
  const { data } = await axios.post<PlaylistData>("/api/courses/youtube-playlist", {
    idToken: await getIdToken(),
    playlist,
  });
  return data;
};

/** The player's own course sessions by report id: which course and lessons each one covered. */
export const fetchCourseSessions = async (): Promise<Record<string, CourseSessionPayload>> => {
  const { data } = await axios.post<{ sessions: Record<string, CourseSessionPayload> }>(
    "/api/courses/sessions",
    { idToken: await getIdToken() },
  );
  return data.sessions;
};
