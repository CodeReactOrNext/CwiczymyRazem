import { Button } from "assets/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "assets/components/ui/select";
import AdminLogin from "feature/admin/components/AdminLogin";
import { PlayAlongEditor } from "feature/admin/components/PlayAlongEditor";
import { useAdminAuth } from "feature/admin/hooks/useAdminAuth";
import { useAdminChallenges } from "feature/admin/hooks/useAdminChallenges";
import AdminLayout from "feature/admin/layouts/AdminLayout";
import {
  challengeMonthLabel,
  currentChallengeId,
  shiftChallengeId,
} from "feature/challenges/utils/challengeMonth";
import { playAlongRunsToCsv, rankPlayAlongRuns } from "feature/challenges/utils/playAlong";
import { doc, getDoc } from "firebase/firestore";
import { ChevronLeft, ChevronRight, Download, RefreshCw, Trophy } from "lucide-react";
import type { GetServerSideProps } from "next";
import { getServerSession } from "next-auth/next";
import { useEffect, useMemo, useState } from "react";
import { db } from "utils/firebase/client/firebase.utils";

import { authOptions } from "../api/auth/[...nextauth]";

const ALL_SONGS = "all";

const downloadCsv = (fileName: string, csv: string) => {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

/**
 * Challenge play-alongs for the admin: link each board song to its YouTube
 * backing and Ultimate Guitar tab, and read (or export) who played what.
 */
const AdminChallengesPage = () => {
  const { password, setPassword, isAuth, handleLogin, handleLogout } = useAdminAuth(() => {});
  const { data, isLoading, savingSongId, fetchChallenge, writePlayAlong } = useAdminChallenges(password);
  const [challengeId, setChallengeId] = useState(currentChallengeId);
  const [songFilter, setSongFilter] = useState(ALL_SONGS);
  const isCurrent = challengeId === currentChallengeId();

  useEffect(() => {
    if (isAuth) void fetchChallenge(challengeId);
  }, [isAuth, challengeId, fetchChallenge]);

  const songs = useMemo(() => data?.challenge?.songs ?? [], [data]);
  const songTitle = (songId: string) => songs.find((song) => song.songId === songId)?.title ?? songId;
  const runs = useMemo(() => {
    const all = data?.runs ?? [];
    return rankPlayAlongRuns(songFilter === ALL_SONGS ? all : all.filter((run) => run.songId === songFilter));
  }, [data, songFilter]);

  if (!isAuth) {
    return (
      <AdminLayout onLogout={handleLogout}>
        <div className='flex min-h-[80vh] items-center justify-center p-4'>
          <AdminLogin password={password} setPassword={setPassword} onLogin={handleLogin} />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout onLogout={handleLogout}>
      <div className='space-y-10 p-6 lg:p-12'>
        <header className='flex flex-wrap items-center justify-between gap-4'>
          <div className='flex flex-col gap-1'>
            <h2 className='text-3xl font-black tracking-tight text-white'>Challenges</h2>
            <p className='text-sm font-medium text-zinc-500'>
              Play along: a YouTube video plus one exact Guitar Pro file from Ultimate Guitar per song.
            </p>
          </div>
          <div className='flex items-center gap-2'>
            <Button
              size='icon'
              variant='ghost'
              aria-label='Previous month'
              onClick={() => setChallengeId((id) => shiftChallengeId(id, -1))}>
              <ChevronLeft />
            </Button>
            <span className='w-36 text-center text-sm font-bold text-white'>
              {challengeMonthLabel(challengeId)}
            </span>
            <Button
              size='icon'
              variant='ghost'
              aria-label='Next month'
              disabled={isCurrent}
              onClick={() => setChallengeId((id) => shiftChallengeId(id, 1))}>
              <ChevronRight />
            </Button>
            <Button variant='ghost' disabled={isLoading} onClick={() => void fetchChallenge(challengeId)}>
              <RefreshCw className={isLoading ? "animate-spin" : undefined} />
              Refresh
            </Button>
          </div>
        </header>

        {data && !data.challenge && !isLoading && (
          <p className='rounded-lg bg-zinc-900/40 px-6 py-12 text-center text-sm text-zinc-500'>
            No board for {challengeMonthLabel(challengeId)}.
          </p>
        )}

        {data?.challenge && (
          <section className='space-y-4'>
            <h3 className='text-lg font-bold text-white'>Songs</h3>
            {!isCurrent && (
              <p className='text-sm text-zinc-500'>
                This board is closed — play along and its ranking only run on the live board.
              </p>
            )}
            {isCurrent &&
              songs.map((song) => (
                <PlayAlongEditor
                  // A save hands back a new song; the form starts again from it.
                  key={`${song.songId}-${song.playAlong?.updatedAt ?? 0}`}
                  challengeId={challengeId}
                  song={song}
                  isSaving={savingSongId === song.songId}
                  onSave={(playAlong) => writePlayAlong(challengeId, song.songId, playAlong)}
                />
              ))}
          </section>
        )}

        {data && (
          <section className='space-y-4'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <h3 className='text-lg font-bold text-white'>Results</h3>
              <div className='flex items-center gap-2'>
                <Select value={songFilter} onValueChange={setSongFilter}>
                  <SelectTrigger className='w-56'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_SONGS}>All songs</SelectItem>
                    {songs.map((song) => (
                      <SelectItem key={song.songId} value={song.songId}>
                        {song.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant='ghost'
                  disabled={runs.length === 0}
                  onClick={() =>
                    downloadCsv(`play-along-${challengeId}.csv`, playAlongRunsToCsv(runs, songTitle))
                  }>
                  <Download />
                  Export CSV
                </Button>
              </div>
            </div>

            {runs.length === 0 ? (
              <div className='flex flex-col items-center gap-2 rounded-lg bg-zinc-900/40 py-16 text-zinc-600'>
                <Trophy className='h-8 w-8 opacity-40' />
                <p className='text-sm'>No runs yet.</p>
              </div>
            ) : (
              <div className='space-y-1'>
                {runs.map((run, index) => (
                  <div
                    key={`${run.songId}-${run.userId}`}
                    className='grid grid-cols-[2.5rem_1fr_1fr_5rem_5rem_3.5rem] items-center gap-3 rounded-lg bg-zinc-900/40 px-4 py-3 text-sm'>
                    <span className='font-bold tabular-nums text-zinc-500'>{index + 1}</span>
                    <span className='truncate font-semibold text-white'>{run.userName}</span>
                    <span className='truncate text-zinc-400'>{songTitle(run.songId)}</span>
                    <span className='text-right font-bold tabular-nums text-white'>
                      {run.bestAccuracy.toFixed(1)}%
                    </span>
                    <span className='text-right tabular-nums text-zinc-500'>
                      {run.lastAccuracy.toFixed(1)}%
                    </span>
                    <span className='text-right tabular-nums text-zinc-500'>×{run.runs}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AdminLayout>
  );
};

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || !session.user) return { notFound: true };

  try {
    const userId = (session.user as { id?: string }).id;
    if (!userId) return { notFound: true };
    const snap = await getDoc(doc(db, "users", userId));
    const data = snap.data();
    if (!data || data.role !== "admin") return { notFound: true };
    return { props: {} };
  } catch {
    return { notFound: true };
  }
};

export default AdminChallengesPage;
