/** The shelf, opened on its Courses tab. */
export const SHELF_COURSES_HREF = "/shelf?tab=courses";

export const courseHref = (courseId: string) => `/shelf/course/${encodeURIComponent(courseId)}`;

export const watchHref = (courseId: string, lessonId: string) =>
  `/shelf/watch/${encodeURIComponent(courseId)}?lesson=${encodeURIComponent(lessonId)}`;
