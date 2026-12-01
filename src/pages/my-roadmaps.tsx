import { PageShell } from "components/PageShell/PageShell";
import AiCoachView from "feature/aiCoach/view/AiCoachView";
import AppLayout from "layouts/AppLayout";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

/**
 * My Roadmaps, a tab of My Stuff: every roadmap the player has started —
 * curated, built for them, or another player's — and, for supporters, the key
 * that builds a new one. Old links (a "roadmap ready" notification with
 * `?roadmap=`, a bookmark) open the roadmap they name here, too.
 */
const MyRoadmapsPage: NextPageWithLayout = () => (
  <PageShell>
    <AiCoachView variant='library' />
  </PageShell>
);

MyRoadmapsPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='my-roadmaps' variant='secondary'>
      {page}
    </AppLayout>
  );
};

export default MyRoadmapsPage;

MyRoadmapsPage.getInitialProps = withAuthInitialProps();
