import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "hooks/useTranslation";
import { toast } from "sonner";
import { memoryCache } from "utils/cache/memoryCache";

import { updateRig } from "../services/arsenal.service";
import type { RigSetup } from "../types/arsenal.types";
import { ARSENAL_QUERY_KEY } from "./useArsenalData";

interface UpdateRigPayload {
  rig: RigSetup;
}

export const useUpdateRig = () => {
  const { t } = useTranslation("arsenal");
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ rig }: UpdateRigPayload) => updateRig(rig),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ARSENAL_QUERY_KEY });
      // Rig changed → gear leaderboard caches are stale
      memoryCache.clear("leaderboard:gear");
      memoryCache.clear("userRank:gear");
      queryClient.invalidateQueries({ queryKey: ["userGearLevel"] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.error || t("toasts.err.rig");
      toast.error(message);
    },
  });
};
