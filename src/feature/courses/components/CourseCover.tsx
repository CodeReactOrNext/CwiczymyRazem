/* eslint-disable @next/next/no-img-element -- covers come from rq-media:// and YouTube, neither of which next/image can load */
import { cn } from "assets/lib/utils";
import { GraduationCap } from "lucide-react";

import { courseMediaUrl } from "../services/coursesBridge";
import type { Course } from "../types/course.types";

interface CourseCoverProps {
  course: Course;
  className?: string;
}

/**
 * A course's picture: the cover image from its folder, the playlist's
 * thumbnail, or, when a folder has neither, a frame of its first lesson. A
 * course whose disk is away gets the plain tile, greyed by the caller.
 */
export const CourseCover = ({ course, className }: CourseCoverProps) => {
  const frame = cn("relative aspect-video w-full overflow-hidden rounded-lg bg-zinc-800", className);
  const firstLesson = course.modules[0]?.lessons[0];

  if (course.source === "youtube" && course.cover) {
    return (
      <div className={frame}>
        <img src={course.cover} alt='' className='h-full w-full object-cover' loading='lazy' />
      </div>
    );
  }

  if (course.source === "folder" && course.available) {
    if (course.cover) {
      return (
        <div className={frame}>
          <img
            src={courseMediaUrl(course.id, course.cover)}
            alt=''
            className='h-full w-full object-cover'
            loading='lazy'
          />
        </div>
      );
    }
    if (firstLesson && !firstLesson.external) {
      return (
        <div className={frame}>
          {/* A paused video draws the frame at #t; nothing plays or preloads past the metadata. */}
          <video
            src={`${courseMediaUrl(course.id, firstLesson.id)}#t=20`}
            preload='metadata'
            muted
            playsInline
            tabIndex={-1}
            aria-hidden='true'
            className='pointer-events-none h-full w-full object-cover'
          />
        </div>
      );
    }
  }

  return (
    <div className={cn(frame, "flex items-center justify-center")}>
      <GraduationCap className='h-8 w-8 text-zinc-600' aria-hidden='true' />
    </div>
  );
};
