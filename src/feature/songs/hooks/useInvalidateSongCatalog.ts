import { useQueryClient } from "@tanstack/react-query";
import { invalidateSongsCache } from "feature/songs/services/getSongs";
import { useCallback } from "react";

/**
 * Call after a song was created in the library: the Explore grid and every
 * search read getSongs through memoryCache (5 min) and React Query
 * (["songs", …], 5 min), so without this the new song stays invisible and the
 * grid keeps saying "No songs found" for the very query that added it.
 */
export const useInvalidateSongCatalog = () => {
  const queryClient = useQueryClient();
  return useCallback(() => {
    invalidateSongsCache();
    queryClient.invalidateQueries({ queryKey: ["songs"] });
  }, [queryClient]);
};
