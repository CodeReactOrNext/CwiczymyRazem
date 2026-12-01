import { CourseView } from "feature/courses/components/CourseView";
import AppLayout from "layouts/AppLayout";
import { useRouter } from "next/router";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

const CoursePage: NextPageWithLayout = () => {
  const { id } = useRouter().query;
  return typeof id === "string" ? <CourseView key={id} courseId={id} /> : null;
};

CoursePage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='shelf' variant='secondary'>
      {page}
    </AppLayout>
  );
};

CoursePage.getInitialProps = withAuthInitialProps();

export default CoursePage;
