import type { CoursesApi } from "types/courses";
import { hasAppAudioBridgeBeenActive } from "utils/audio/appAudioBridge";

/** The desktop app's course library, or null in a browser (and in older desktop builds). */
export const getCoursesApi = (): CoursesApi | null => {
  if (typeof window === "undefined") return null;
  return window.courses?.isAvailable ? window.courses : null;
};

export const isFolderCoursesAvailable = (): boolean => getCoursesApi() !== null;

/**
 * Where a folder course's video, audio or cover plays from. The desktop app
 * streams the file under this address (electron/courseProtocol.js); it carries
 * ids only, never a path.
 */
export const courseMediaUrl = (courseId: string, fileId: string): string =>
  `rq-media://course/${encodeURIComponent(courseId)}/${encodeURIComponent(fileId)}`;

/**
 * crossOrigin for a course's <audio>/<video>: lets the app sound bridge hear it
 * through Web Audio (src/utils/audio/appAudioBridge.ts), which an element
 * without CORS can't give it. Only for shells whose rq-media:// answers CORS —
 * the same ones that have the bridge; an older shell would refuse the file —
 * and only on computers where the bridge has actually carried the sound
 * (ASIO4ALL): everyone else's lessons load exactly as before.
 */
export const courseMediaCrossOrigin = (): "anonymous" | undefined =>
  typeof window !== "undefined" && window.nativeAudio?.setAppAudioMode && hasAppAudioBridgeBeenActive()
    ? "anonymous"
    : undefined;

/** A tab or a PDF of a folder course as a File, or null when it is gone. */
export const readCourseFile = async (courseId: string, fileId: string, type?: string): Promise<File | null> => {
  const stored = await getCoursesApi()?.readFile(courseId, fileId);
  if (!stored) return null;
  // Copy into a fresh buffer: the IPC payload can be a view into a larger
  // pooled one, and the File would otherwise hold on to all of it.
  return new File([new Uint8Array(stored.data)], stored.name, type ? { type } : undefined);
};
