import type { SkillsType } from "types/skillsTypes";

/** Where a course comes from: a folder on this computer, or a YouTube playlist. */
export type CourseSource = "folder" | "youtube";

/** A file that hangs off a lesson, a module or the course. Folder courses only. */
export type AttachmentKind = "pdf" | "tab" | "audio";

export interface CourseAttachment {
  id: string;
  kind: AttachmentKind;
  title: string;
  /** Lower-case, with the dot: ".gp5". */
  ext: string;
}

export interface CourseLesson {
  id: string;
  title: string;
  /** A video Chromium can't decode: it opens in the system player instead. */
  external: boolean;
  /** Unknown until the lesson has been loaded once. */
  durationSec: number | null;
  /**
   * Other videos of the same lesson, named after it: "Lick_01_Slow.mp4" beside
   * "Lick_01.mp4". Folder courses only; absent in courses scanned before takes
   * existed (a rescan adds it).
   */
  variants?: CourseLessonVariant[];
  attachments: CourseAttachment[];
  /** YouTube courses only. */
  videoId?: string;
}

export interface CourseLessonVariant {
  /** Plays from the same address as a lesson: `courseMediaUrl(courseId, id)`. */
  id: string;
  /** What sets it apart from the lesson's own video: "Slow". */
  title: string;
  external: boolean;
}

export interface CourseModule {
  id: string;
  /** Empty when the course has a single, unnamed module. */
  title: string;
  lessons: CourseLesson[];
  materials: CourseAttachment[];
}

export interface LessonProgress {
  /** Seconds into the lesson. */
  pos: number;
  done: boolean;
  /** Epoch ms of the last save. */
  at: number;
}

/**
 * A course as the pages see it. Folder courses live in the desktop app's own
 * data (electron/courseStore.js) and never carry a path; YouTube courses live
 * in this browser's localStorage. Neither is stored in Firestore.
 */
export interface Course {
  id: string;
  title: string;
  source: CourseSource;
  /** The main category its practice time is logged under: `categories[0]`. */
  category: SkillsType;
  /**
   * Every category the course is about, the main one first: a course is often
   * technique and theory at once. Absent in courses added before it existed;
   * read it through `courseCategories`.
   */
  categories?: SkillsType[];
  /** Folder: id of the cover file. YouTube: a thumbnail URL. */
  cover: string | null;
  addedAt: number;
  modules: CourseModule[];
  materials: CourseAttachment[];
  progress: Record<string, LessonProgress>;
  /** Lessons a rescan found that the player hasn't opened yet. */
  newLessonIds: string[];
  lastLessonId: string | null;
  lastPlayedAt: number | null;
  /** Time spent with the course open, in ms. */
  practicedMs: number;
  /** False when a folder course's disk isn't connected. */
  available: boolean;
}

/** What a folder scan found, shown before anything is saved. */
export interface CourseScan {
  scanId: string;
  rootName: string;
  courses: {
    title: string;
    hasCover: boolean;
    modules: {
      title: string;
      lessons: { title: string; external: boolean; files: number }[];
      files: number;
    }[];
    files: number;
  }[];
  /** File names left out because they are unfinished downloads. */
  skipped: string[];
}

export interface CourseScanChoice {
  index: number;
  title?: string;
  /** The main category, for desktop builds that don't know `categories` yet. */
  category?: SkillsType;
  categories?: SkillsType[];
}

/** What "Edit course" can change. */
export interface CoursePatch {
  title?: string;
  /** The main category, for desktop builds that don't know `categories` yet. */
  category?: SkillsType;
  categories?: SkillsType[];
}

export interface ProgressPatch {
  pos?: number;
  done?: boolean;
  /** Practice time since the last save, in ms. */
  addMs?: number;
  /** False for a lesson ticked off from the list: "Resume" stays where it was. */
  touch?: boolean;
}
