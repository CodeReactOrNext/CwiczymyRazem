import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  selectUserAuth,
  setSelectedGuitar,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";

import { GUITARS_BY_ID } from "../data/guitarDefinitions";
import { equipGuitar } from "../services/arsenal.service";
import { ARSENAL_QUERY_KEY } from "./useArsenalData";
import { refreshOwnArsenal } from "./useUserArsenal";

interface EquipGuitarPayload {
  guitarId: number | string;
  itemId?: string;
  year?: number;
  country?: string;
}

export const useEquipGuitar = () => {
  const { t } = useTranslation("arsenal");
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserAuth);

  return useMutation({
    mutationFn: ({ guitarId, itemId }: EquipGuitarPayload) =>
      equipGuitar(guitarId, itemId),
    onSuccess: (_data, { guitarId, itemId, year, country }) => {
      queryClient.invalidateQueries({ queryKey: ARSENAL_QUERY_KEY });
      refreshOwnArsenal(queryClient, userId, { itemId, guitarId });
      const imageId = GUITARS_BY_ID.get(guitarId)?.imageId ?? guitarId;
      dispatch(setSelectedGuitar({ imageId, year, country }));
    },
    onError: (error: any) => {
      const message = error?.response?.data?.error || t("toasts.err.equip");
      toast.error(message);
    },
  });
};
