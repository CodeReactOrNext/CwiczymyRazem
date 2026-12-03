import axios from "axios";
import type { DuelCategory } from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";
import type {
  DuelInviteResult,
  DuelInviteView,
  DuelJoinResult,
  DuelOverview,
  DuelReadyResult,
  DuelRunResult,
  DuelRunSubmission,
  DuelView,
} from "feature/duels/types/duel.types";
import { auth } from "utils/firebase/client/firebase.utils";

export const duelOverviewQueryKey = (uid: string | null) =>
  ["duels", "overview", uid] as const;

const post = async <T>(
  url: string,
  body: Record<string, unknown> = {},
): Promise<T> => {
  const idToken = await auth.currentUser!.getIdToken();
  const { data } = await axios.post<T>(url, { idToken, ...body });
  return data;
};

export const fetchDuelOverview = () =>
  post<DuelOverview>("/api/duels/overview");

export const fetchDuel = (duelId: string) =>
  post<DuelView>("/api/duels/duel", { duelId });

/** What the join dialog sends: the player's league and the groups they are up for. */
export interface DuelPickInput {
  categories: DuelCategory[];
  league: DuelLeague;
}

export const joinDuel = (pick: DuelPickInput) =>
  post<DuelJoinResult>("/api/duels/join", { ...pick });

export const duelInviteQueryKey = (inviteId: string | null) =>
  ["duels", "invite", inviteId] as const;

/** A challenge to one player (`toUserId`), or a link anyone can accept (no `toUserId`). */
export const createDuelInvite = (
  input: DuelPickInput & { toUserId?: string | null },
) => post<DuelInviteResult>("/api/duels/invites/create", { ...input });

export const acceptDuelInvite = (inviteId: string) =>
  post<DuelJoinResult>("/api/duels/invites/accept", { inviteId });

export const withdrawDuelInvite = (inviteId: string) =>
  post<{ withdrawn: boolean }>("/api/duels/invites/withdraw", { inviteId });

export const fetchDuelInvite = (inviteId: string) =>
  post<DuelInviteView>("/api/duels/invites/view", { inviteId });

/** The link a challenge travels on — opens the challenge screen on /duels. */
export const duelInviteUrl = (inviteId: string, origin: string) =>
  `${origin}/duels?invite=${encodeURIComponent(inviteId)}`;

export const cancelDuelTicket = (ticketId: string) =>
  post<{ cancelled: boolean }>("/api/duels/cancel", { ticketId });

export const markDuelReady = (duelId: string) =>
  post<DuelReadyResult>("/api/duels/ready", { duelId });

export const submitDuelRun = (run: DuelRunSubmission) =>
  post<DuelRunResult>("/api/duels/submit", { ...run });

/** The API's error code ("LIMIT", "NOT_FOUND"…), when there is one. */
export const duelErrorCode = (error: unknown): string | null =>
  axios.isAxiosError(error) && typeof error.response?.data?.error === "string"
    ? error.response.data.error
    : null;
