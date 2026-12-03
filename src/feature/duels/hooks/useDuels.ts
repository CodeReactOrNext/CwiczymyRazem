import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  acceptDuelInvite,
  cancelDuelTicket,
  createDuelInvite,
  duelInviteQueryKey,
  duelOverviewQueryKey,
  fetchDuelInvite,
  fetchDuelOverview,
  joinDuel,
  markDuelReady,
  withdrawDuelInvite,
} from "feature/duels/services/duels.service";
import { useEffect, useState } from "react";

/**
 * The duels page's data. Refetched on every visit — a run banked in a session
 * just now has to show on the way back — and every minute while open, so an
 * opponent's attempts and a fresh pairing turn up without a reload.
 */
export const useDuelOverview = (uid: string | null) =>
  useQuery({
    queryKey: duelOverviewQueryKey(uid),
    queryFn: fetchDuelOverview,
    enabled: !!uid,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnMount: "always",
  });

export const useJoinDuel = (uid: string | null) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: joinDuel,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

export const useCancelDuelTicket = (uid: string | null) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelDuelTicket,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

export const useCreateDuelInvite = (uid: string | null) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createDuelInvite,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

export const useAcceptDuelInvite = (uid: string | null) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acceptDuelInvite,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

/** Withdraw (the sender) or decline (the player it names) — the server tells which. */
export const useWithdrawDuelInvite = (uid: string | null) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: withdrawDuelInvite,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

/** The challenge a `?invite=` link points at. Not retried: a lapsed one stays lapsed. */
export const useDuelInvite = (uid: string | null, inviteId: string | null) =>
  useQuery({
    queryKey: duelInviteQueryKey(inviteId),
    queryFn: () => fetchDuelInvite(inviteId!),
    enabled: !!uid && !!inviteId,
    retry: false,
    staleTime: 30_000,
  });

/**
 * Ready on one duel. `onSettledEarly` runs here rather than on the card: the
 * refetch that follows drops the settled duel's card before a callback passed
 * to `mutate` would get to run.
 */
export const useMarkDuelReady = (
  uid: string | null,
  onSettledEarly?: (duelId: string) => void,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markDuelReady,
    onSuccess: (result, duelId) => {
      if (result.isSettled) onSettledEarly?.(duelId);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: duelOverviewQueryKey(uid) }),
  });
};

/** A clock for countdowns, ticking once a minute (or faster when asked). */
export const useNow = (intervalMs = 60_000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};
