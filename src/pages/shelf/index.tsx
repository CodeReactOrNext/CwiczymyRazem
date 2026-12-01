import { PageShell } from "components/PageShell/PageShell";
import { AddCourseDialog } from "feature/courses/components/AddCourseDialog";
import { CoursesView } from "feature/courses/components/CoursesView";
import type { ShelfTab } from "feature/courses/components/ShelfHeader";
import { ShelfHeader } from "feature/courses/components/ShelfHeader";
import { MyTabsView } from "feature/songs/views/MyTabsView";
import { useTranslation } from "hooks/useTranslation";
import AppLayout from "layouts/AppLayout";
import { useRouter } from "next/router";
import type { ReactElement } from "react";
import { useState } from "react";
import type { NextPageWithLayout } from "types/page";
import { withAuthInitialProps } from "utils/auth/authInitialProps";

/**
 * My Shelf: the player's own material, in two tabs. Tabs is what used to be
 * the My Tabs page (`/gp-tabs` still redirects here); Courses holds lesson
 * folders from this computer and YouTube playlists.
 */
const ShelfPage: NextPageWithLayout = () => {
  const { t } = useTranslation(["courses", "library"]);
  const router = useRouter();
  const tab: ShelfTab = router.query.tab === "courses" ? "courses" : "tabs";
  const [isAddingCourse, setIsAddingCourse] = useState(false);

  const changeTab = (next: ShelfTab) => {
    void router.replace({ pathname: "/shelf", query: { tab: next } }, undefined, { shallow: true });
  };

  if (tab === "tabs") {
    return (
      <MyTabsView
        renderHeader={(openUpload) => (
          <ShelfHeader
            tab='tabs'
            onTabChange={changeTab}
            actionLabel={t("library:gp.upload")}
            onAction={openUpload}
          />
        )}
      />
    );
  }

  return (
    <PageShell>
      <ShelfHeader
        tab='courses'
        onTabChange={changeTab}
        actionLabel={t("shelf.add_course")}
        onAction={() => setIsAddingCourse(true)}
      />
      <CoursesView onAddCourse={() => setIsAddingCourse(true)} />
      <AddCourseDialog open={isAddingCourse} onOpenChange={setIsAddingCourse} />
    </PageShell>
  );
};

ShelfPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='shelf' variant='secondary'>
      {page}
    </AppLayout>
  );
};

ShelfPage.getInitialProps = withAuthInitialProps();

export default ShelfPage;
