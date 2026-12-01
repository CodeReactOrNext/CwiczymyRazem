import { CoursePlayer } from "feature/courses/components/CoursePlayer";
import AppLayout from "layouts/AppLayout";
import { useRouter } from "next/router";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

/** A course lesson and the practice session around it: `/shelf/watch/<courseId>?lesson=<lessonId>`. */
const WatchPage: NextPageWithLayout = () => {
  const { id, lesson } = useRouter().query;
  if (typeof id !== "string") return null;
  // Keyed by course only: moving between its lessons keeps the session running.
  return (
    // The player gets the whole width: the video and an open sheet share it.
    <div className='pb-[var(--mobile-nav-height)] md:p-6'>
      <CoursePlayer key={id} courseId={id} lessonId={typeof lesson === "string" ? lesson : null} />
    </div>
  );
};

WatchPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='shelf' variant='fullscreen'>
      {page}
    </AppLayout>
  );
};

WatchPage.getInitialProps = withAuthInitialProps();

export default WatchPage;
