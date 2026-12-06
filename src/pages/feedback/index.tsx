import MainContainer from "components/MainContainer";
import { FeedbackBoardView } from "feature/feedbackBoard/FeedbackBoardView";
import AppLayout from "layouts/AppLayout";
import Head from "next/head";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const FeedbackPage: NextPageWithLayout = () => (
  <MainContainer noBorder>
    <Head>
      <title>Feedback | RiffQuest</title>
      <meta name='robots' content='noindex, nofollow' />
    </Head>
    <FeedbackBoardView />
  </MainContainer>
);

FeedbackPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId={"feedback"} subtitle='Feedback' variant='primary' wide>
      {page}
    </AppLayout>
  );
};

export default FeedbackPage;

FeedbackPage.getInitialProps = withAuthInitialProps();
