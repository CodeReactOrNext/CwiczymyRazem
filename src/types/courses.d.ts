// Injected by the Electron preload (electron/preload.js) as window.courses.
// Courses kept as folders on this computer: nothing is copied or uploaded, and
// the page names files by id, never by path. Desktop only; older desktop builds
// without it simply don't offer folder courses.

import type {
  Course,
  CourseScan,
  CourseScanChoice,
  ProgressPatch,
} from "feature/courses/types/course.types";
import type { SkillsType } from "types/skillsTypes";

export interface CourseFileData {
  name: string;
  /** Node Buffer on the main-process side; arrives as a Uint8Array in the renderer. */
  data: Uint8Array;
}

export interface CoursesApi {
  isAvailable: true;
  /** Native folder picker + scan. Null when the player cancels. */
  pickFolder: () => Promise<CourseScan | null>;
  scanPath: (folderPath: string) => Promise<CourseScan>;
  pathForFile: (file: File) => string | null;
  addScanned: (scanId: string, choices: CourseScanChoice[]) => Promise<Course[]>;
  list: () => Promise<Course[]>;
  get: (id: string) => Promise<Course | null>;
  rescan: (id: string) => Promise<Course | null>;
  saveProgress: (id: string, lessonId: string, patch: ProgressPatch) => Promise<Course | null>;
  setDuration: (id: string, lessonId: string, seconds: number) => Promise<void>;
  update: (
    id: string,
    patch: { title?: string; category?: SkillsType },
  ) => Promise<Course | null>;
  remove: (id: string) => Promise<void>;
  readFile: (id: string, fileId: string) => Promise<CourseFileData | null>;
  showFolder: (id: string) => Promise<boolean>;
  openFile: (id: string, fileId: string) => Promise<boolean>;
}

declare global {
  interface Window {
    courses?: CoursesApi;
  }
}

export {};
