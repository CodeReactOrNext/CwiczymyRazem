import MainContainer from "components/MainContainer";
import { FeedbackThreadView } from "feature/feedbackBoard/FeedbackThreadView";
import AppLayout from "layouts/AppLayout";
import Head from "next/head";
import { useRouter } from "next/router";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const FeedbackThreadPage: NextPageWithLayout = () => {
  const router = useRouter();
  const number = Number(router.query.number);

  return (
    <MainContainer noBorder>
      <Head>
        <title>{`#${router.query.number ?? ""} | Feedback | RiffQuest`}</title>
        <meta name='robots' content='noindex, nofollow' />
      </Head>
      <FeedbackThreadView
        key={number}
        number={Number.isInteger(number) ? number : 0}
      />
    </MainContainer>
  );
};

FeedbackThreadPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId={"feedback"} subtitle='Feedback' variant='primary' wide>
      {page}
    </AppLayout>
  );
};

export default FeedbackThreadPage;

FeedbackThreadPage.getInitialProps = withAuthInitialProps();
