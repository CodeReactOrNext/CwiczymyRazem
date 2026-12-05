import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { forgetJamTrack, getJamRoom, MAX_JAM_TRACKS, saveJamTracks } from "../services/jamRoom.service";
import { deleteLocalAudio } from "../services/localAudio";
import type { JamRoomDoc, JamTrack, NewJamTrack } from "../types/jam.types";
import { withoutStep, withStep } from "../utils/jamProgress";

export const jamRoomQueryKey = (uid: string | null) => ["jamRoom", uid] as const;

const newId = () => `jt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * The player's backing tracks. Every edit rewrites the list optimistically and
 * rolls back if Firestore refuses; edits read the cache, not the render, so two
 * quick ticks build on each other.
 */
export const useJamRoom = (uid: string | null) => {
  const queryClient = useQueryClient();
  const key = jamRoomQueryKey(uid);

  const query = useQuery({
    queryKey: key,
    queryFn: () => getJamRoom(uid!),
    enabled: !!uid,
  });

  const save = useMutation({
    mutationFn: (tracks: JamTrack[]) => saveJamTracks(uid!, tracks),
    onMutate: async (tracks) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<JamRoomDoc>(key);
      queryClient.setQueryData<JamRoomDoc>(key, { tracks });
      return { previous };
    },
    onError: (_error, _tracks, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
  });

  const current = () => queryClient.getQueryData<JamRoomDoc>(key)?.tracks ?? [];

  const update = (id: string, change: (track: JamTrack) => JamTrack) =>
    save.mutateAsync(current().map((track) => (track.id === id ? change(track) : track)));

  /** Newest first. Resolves to the new track, or null when the list is full. */
  const addTrack = async (input: NewJamTrack, id: string = newId()): Promise<JamTrack | null> => {
    const tracks = current();
    if (tracks.length >= MAX_JAM_TRACKS) return null;
    const track: JamTrack = { ...input, id, done: [], createdAt: Date.now() };
    await save.mutateAsync([track, ...tracks]);
    return track;
  };

  const editTrack = (id: string, input: NewJamTrack) =>
    update(id, (track) => ({ ...track, ...input }));

  /** Gone from the list in the database, and everything it left behind with it. */
  const removeTrack = async (id: string) => {
    const track = current().find((candidate) => candidate.id === id);
    await save.mutateAsync(current().filter((candidate) => candidate.id !== id));
    void forgetJamTrack(uid!, id);
    if (track?.source === "file") void deleteLocalAudio(id).catch(() => undefined);
  };

  const setStepDone = (id: string, stepId: number, done: boolean) =>
    update(id, (track) => ({
      ...track,
      done: done ? withStep(track.done, stepId) : withoutStep(track.done, stepId),
    }));

  return {
    tracks: query.data?.tracks ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    newId,
    addTrack,
    editTrack,
    removeTrack,
    setStepDone,
  };
};
