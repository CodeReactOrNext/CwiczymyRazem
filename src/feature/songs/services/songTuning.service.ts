import axios from "axios";
import type { SongTuningVoteResponse } from "feature/songs/utils/songTuning";
import { auth } from "utils/firebase/client/firebase.utils";

/** "The song is in this tuning": the player's vote, which also becomes their own tuning. */
export const voteSongTuning = async (
  songId: string,
  tuningId: string
): Promise<SongTuningVoteResponse> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const idToken = await user.getIdToken();
  const response = await axios.post<SongTuningVoteResponse>("/api/songs/tuning", {
    idToken,
    songId,
    tuningId,
  });
  return response.data;
};
