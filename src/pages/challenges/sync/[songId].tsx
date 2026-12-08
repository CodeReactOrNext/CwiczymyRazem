// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { Button } from "assets/components/ui/button";
import { ChallengeTabSync } from "feature/challenges/components/ChallengeTabSync";
import { useCurrentChallenge } from "feature/challenges/hooks/useChallenges";
import { canEditPlayAlong } from "feature/challenges/utils/playAlongEditors";
import {
  SyncLoadingTab,
  SyncScreen,
} from "feature/tabSync/components/SyncScreen";
import { selectUserAuth, selectUserInfo } from "feature/user/store/userSlice";
import Head from "next/head";
import { useRouter } from "next/router";
import { useAppSelector } from "store/hooks";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const BACK = "/challenges";

/**
 * The tab sync tool for one song of the live challenge, with the song's YouTube
 * video beside it: `?tab=` is the linked tab in the owner's My Tabs. For the
 * owner only, opened by Sync on the board.
 */
export default function ChallengeSyncPage() {
  const router = useRouter();
  const { songId, tab } = router.query;
  const userId = useAppSelector(selectUserAuth);
  const role = useAppSelector(selectUserInfo)?.role;
  const { data: challenge, isLoading } = useCurrentChallenge();
  const song = challenge?.songs.find((entry) => entry.songId === songId);
  const back = () => void router.push(BACK);

  const isOpen =
    canEditPlayAlong(userId, role) &&
    !!song?.playAlong &&
    typeof tab === "string";

  return (
    <>
      <Head>
        <title>{`${song ? `${song.title} — ` : ""}Challenge sync | Riff Quest`}</title>
        <meta name='robots' content='noindex, nofollow' />
      </Head>
      {isOpen && userId && challenge && song?.playAlong ? (
        <ChallengeTabSync
          userId={userId}
          fileId={tab}
          challengeId={challenge.id}
          song={song}
          playAlong={song.playAlong}
          onLeave={(to) => void router.push(to)}
        />
      ) : (
        <SyncScreen onBack={back} backLabel='Challenges'>
          {!router.isReady || !userId || isLoading ? (
            <SyncLoadingTab />
          ) : (
            <>
              <div className='font-display text-lg font-bold'>
                Nothing to sync here
              </div>
              <Button variant='ghost' className='mt-2' onClick={back}>
                Back to the board
              </Button>
            </>
          )}
        </SyncScreen>
      )}
    </>
  );
}

ChallengeSyncPage.getInitialProps = withAuthInitialProps();
