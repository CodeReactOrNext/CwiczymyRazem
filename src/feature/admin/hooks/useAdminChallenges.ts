import axios from "axios";
import type {
  ChallengePlayAlong,
  ChallengePlayAlongRun,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import { useCallback, useState } from "react";
import { toast } from "sonner";

export interface AdminChallengeResponse {
  challengeId: string;
  challenge: { id: string; title: string; songs: ChallengeSong[] } | null;
  runs: ChallengePlayAlongRun[];
}

export type PlayAlongDraft = Omit<ChallengePlayAlong, "updatedAt">;

/** The API's own reason when it gave one. */
export const errorMessage = (error: unknown, fallback: string) =>
  axios.isAxiosError(error) && typeof error.response?.data?.error === "string"
    ? error.response.data.error
    : fallback;

/** One board for the admin: its songs, their play-alongs and every result. */
export const useAdminChallenges = (password: string) => {
  const [data, setData] = useState<AdminChallengeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [savingSongId, setSavingSongId] = useState<string | null>(null);

  const fetchChallenge = useCallback(
    async (challengeId?: string) => {
      if (!password) return;
      setIsLoading(true);
      try {
        const res = await axios.get<AdminChallengeResponse>("/api/admin/challenges", {
          headers: { "x-admin-password": password },
          params: challengeId ? { challengeId } : undefined,
        });
        setData(res.data);
      } catch (error) {
        toast.error(errorMessage(error, "Failed to load the board"));
      } finally {
        setIsLoading(false);
      }
    },
    [password],
  );

  const writePlayAlong = useCallback(
    async (challengeId: string, songId: string, playAlong: PlayAlongDraft | null) => {
      setSavingSongId(songId);
      try {
        const res = await axios.post<{ songs: ChallengeSong[] }>(
          "/api/admin/challenges",
          { action: playAlong ? "save" : "clear", challengeId, songId, playAlong },
          { headers: { "x-admin-password": password } },
        );
        setData((prev) =>
          prev?.challenge ? { ...prev, challenge: { ...prev.challenge, songs: res.data.songs } } : prev,
        );
        toast.success(playAlong ? "Play along saved" : "Play along removed");
        return true;
      } catch (error) {
        toast.error(errorMessage(error, "Couldn't save the play along"));
        return false;
      } finally {
        setSavingSongId(null);
      }
    },
    [password],
  );

  return { data, isLoading, savingSongId, fetchChallenge, writePlayAlong };
};
