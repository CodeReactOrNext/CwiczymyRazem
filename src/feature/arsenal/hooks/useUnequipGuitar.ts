import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  selectUserAuth,
  setSelectedGuitar,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";

import { unequipGuitar } from "../services/arsenal.service";
import { ARSENAL_QUERY_KEY } from "./useArsenalData";
import { refreshOwnArsenal } from "./useUserArsenal";

export const useUnequipGuitar = () => {
  const { t } = useTranslation("arsenal");
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserAuth);

  return useMutation({
    mutationFn: () => unequipGuitar(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ARSENAL_QUERY_KEY });
      refreshOwnArsenal(queryClient, userId, null);
      dispatch(setSelectedGuitar({ imageId: null }));
    },
    onError: (error: any) => {
      const message = error?.response?.data?.error || t("toasts.err.unequip");
      toast.error(message);
    },
  });
};
