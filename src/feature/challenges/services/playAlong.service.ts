import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { invalidateChallengeCaches } from "feature/challenges/services/challenges.service";
import type {
  Challenge,
  ChallengePlayAlong,
  ChallengePlayAlongRun,
  ChallengeSong,
} from "feature/challenges/types/challenge.types";
import type { PlayAlongRunInput } from "feature/challenges/utils/playAlong";
import { auth } from "utils/firebase/client/firebase.utils";
import { create } from "zustand";

export const playAlongRunsKey = (challengeId: string | undefined) => ["challengePlayAlongRuns", challengeId] as const;

export const fetchPlayAlongRuns = async (challengeId: string): Promise<ChallengePlayAlongRun[]> => {
  const { data } = await axios.get<{ runs: ChallengePlayAlongRun[] }>("/api/challenges/play-along-runs", {
    params: { challengeId },
  });
  return data.runs;
};

/** The live board's play-along standings, best first. Off for archived boards. */
export const usePlayAlongRuns = (challengeId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: playAlongRunsKey(challengeId),
    queryFn: () => fetchPlayAlongRuns(challengeId as string),
    enabled: !!challengeId && enabled,
    staleTime: 30 * 1000,
  });

export interface PlayAlongRunResult {
  run: ChallengePlayAlongRun;
  isNewBest: boolean;
}

/** Sends a finished run; the server judges it again before keeping it. */
export const submitPlayAlongRun = async (
  run: PlayAlongRunInput & { challengeId: string; songId: string },
): Promise<PlayAlongRunResult> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const { data } = await axios.post<PlayAlongRunResult>("/api/challenges/play-along-run", {
    idToken: await user.getIdToken(),
    ...run,
  });
  return data;
};

/** An admin's edit of one song's play-along, from the board or from inside a run. */
export type PlayAlongAdminChange =
  | { action: "save"; playAlong: Omit<ChallengePlayAlong, "updatedAt"> }
  | { action: "clear" }
  | { action: "nudge"; deltaMs: number };

/** Sent as the signed-in account; the server lets it through for the admin role only. */
export const writePlayAlongAsAdmin = async (
  challengeId: string,
  songId: string,
  change: PlayAlongAdminChange,
): Promise<ChallengeSong[]> => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const { data } = await axios.post<{ songs: ChallengeSong[] }>("/api/challenges/play-along-admin", {
    idToken: await user.getIdToken(),
    challengeId,
    songId,
    ...change,
  });
  return data.songs;
};

/** The edit, with the board everyone on this tab reads put straight onto the saved songs. */
export const useWritePlayAlongAsAdmin = (challengeId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ songId, change }: { songId: string; change: PlayAlongAdminChange }) =>
      writePlayAlongAsAdmin(challengeId, songId, change),
    onSuccess: (songs) => {
      invalidateChallengeCaches();
      queryClient.setQueryData<Challenge | null>(["challenge", challengeId], (board) =>
        board ? { ...board, songs } : board,
      );
    },
  });
};

/** What a run of the session ended as — the board shows it once the player is back. */
export type PlayAlongOutcome =
  | { kind: "saved"; songId: string; accuracy: number; isNewBest: boolean }
  | { kind: "not_counted"; songId: string; reason: string };

/**
 * The file a player is about to play along to, and how the last run went. The
 * file never leaves the browser: it is held here between the dialog on
 * /challenges and the session page, and is gone with the tab.
 */
interface PlayAlongStore {
  /** `fingerprint` is of the track the player picked — the one the run sends. */
  file: { challengeId: string; songId: string; file: File; trackIndex: number; fingerprint: string } | null;
  setFile: (file: PlayAlongStore["file"]) => void;
  outcome: PlayAlongOutcome | null;
  setOutcome: (outcome: PlayAlongOutcome | null) => void;
}

export const usePlayAlongStore = create<PlayAlongStore>((set) => ({
  file: null,
  setFile: (file) => set({ file }),
  outcome: null,
  setOutcome: (outcome) => set({ outcome }),
}));
