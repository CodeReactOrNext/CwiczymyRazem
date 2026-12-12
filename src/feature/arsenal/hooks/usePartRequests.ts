import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addFame, deductFame } from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { playUiSound } from "lib/uiSounds/uiSounds";
import { toast } from "sonner";
import { useAppDispatch } from "store/hooks";

import {
  getPartRequestEscrow,
  PART_REQUEST_FEE,
} from "../data/partRequests";
import {
  cancelPartRequest,
  createPartRequest,
  fetchPartRequests,
  fillPartRequest,
} from "../services/marketplace.service";
import type { PartId, PartTier } from "../types/arsenal.types";
import { ARSENAL_QUERY_KEY } from "./useArsenalData";

export const PART_REQUESTS_QUERY_KEY = ["marketplace", "part-requests"];

export const usePartRequests = () =>
  useQuery({
    queryKey: PART_REQUESTS_QUERY_KEY,
    queryFn: fetchPartRequests,
    staleTime: 15_000,
  });

const useInvalidateRequests = () => {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: PART_REQUESTS_QUERY_KEY });
    queryClient.invalidateQueries({ queryKey: ARSENAL_QUERY_KEY });
  };
};

const errorOf = (error: any, fallback: string): string =>
  error?.response?.data?.error || fallback;

/** Puts a request up. The escrow and the fee leave the Fame counter at once. */
export const useCreatePartRequest = () => {
  const { t } = useTranslation("arsenal");
  const dispatch = useAppDispatch();
  const invalidate = useInvalidateRequests();

  return useMutation({
    mutationFn: (input: {
      partId: PartId;
      tier: PartTier;
      qty: number;
      price: number;
    }) => createPartRequest(input),
    onMutate: ({ qty, price }) => {
      const cost = getPartRequestEscrow(qty, price) + PART_REQUEST_FEE;
      dispatch(deductFame(cost));
      return { cost };
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("market.requests.toast_created"));
    },
    onError: (error: any, _vars, context) => {
      if (context?.cost) dispatch(addFame(context.cost));
      toast.error(errorOf(error, t("market.requests.err_create")));
    },
  });
};

/** Sells pieces from the player's wallet into someone's request. */
export const useFillPartRequest = () => {
  const { t } = useTranslation("arsenal");
  const dispatch = useAppDispatch();
  const invalidate = useInvalidateRequests();

  return useMutation({
    mutationFn: ({ requestId, qty }: { requestId: string; qty: number }) =>
      fillPartRequest(requestId, qty),
    onSuccess: (data) => {
      dispatch(addFame(data.fameEarned));
      playUiSound("reward");
      toast.success(t("toasts.sold_for", { fame: data.fameEarned }));
      invalidate();
    },
    onError: (error: any) => {
      invalidate();
      toast.error(errorOf(error, t("market.requests.err_fill")));
    },
  });
};

/** Calls a request off; the escrow for whatever was not filled comes back. */
export const useCancelPartRequest = () => {
  const { t } = useTranslation("arsenal");
  const dispatch = useAppDispatch();
  const invalidate = useInvalidateRequests();

  return useMutation({
    mutationFn: ({ requestId }: { requestId: string }) =>
      cancelPartRequest(requestId),
    onSuccess: (data) => {
      if (data.refunded > 0) dispatch(addFame(data.refunded));
      invalidate();
      toast.success(
        t("market.requests.toast_cancelled", { fame: data.refunded }),
      );
    },
    onError: (error: any) => {
      invalidate();
      toast.error(errorOf(error, t("market.requests.err_cancel")));
    },
  });
};
