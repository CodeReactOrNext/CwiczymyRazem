import { JamRoomView } from "feature/jamRoom/components/JamRoomView";
import AppLayout from "layouts/AppLayout";
import Head from "next/head";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const JamPage: NextPageWithLayout = () => (
  <>
    <Head>
      <title>Jam Room | RiffQuest</title>
      <meta name='robots' content='noindex, nofollow' />
    </Head>
    <JamRoomView />
  </>
);

JamPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='jam' variant='secondary'>
      {page}
    </AppLayout>
  );
};

export default JamPage;

JamPage.getInitialProps = withAuthInitialProps();
