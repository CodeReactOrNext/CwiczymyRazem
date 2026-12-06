import MainContainer from "components/MainContainer";
import { FeedbackNewView } from "feature/feedbackBoard/FeedbackNewView";
import AppLayout from "layouts/AppLayout";
import Head from "next/head";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const NewFeedbackPage: NextPageWithLayout = () => (
  <MainContainer noBorder>
    <Head>
      <title>New thread | Feedback | RiffQuest</title>
      <meta name='robots' content='noindex, nofollow' />
    </Head>
    <FeedbackNewView />
  </MainContainer>
);

NewFeedbackPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId={"feedback"} subtitle='Feedback' variant='primary' wide>
      {page}
    </AppLayout>
  );
};

export default NewFeedbackPage;

NewFeedbackPage.getInitialProps = withAuthInitialProps();
