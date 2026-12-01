import type { Course, CourseModule } from "feature/courses/types/course.types";

/** One video of a playlist, as `/api/courses/youtube-playlist` returns it. */
export interface PlaylistVideo {
  videoId: string;
  title: string;
  durationSec: number;
}

export interface PlaylistData {
  playlistId: string;
  title: string;
  thumbnail: string | null;
  videos: PlaylistVideo[];
}

const PLAYLIST_ID = /^[A-Za-z0-9_-]{13,64}$/;

/** The playlist id out of a YouTube link (or a bare id), or null. */
export const parsePlaylistId = (input: string): string | null => {
  const text = input.trim();
  if (PLAYLIST_ID.test(text)) return text;
  try {
    const url = new URL(text);
    if (!/(^|\.)youtube\.com$|^youtu\.be$/.test(url.hostname)) return null;
    const list = url.searchParams.get("list");
    return list && PLAYLIST_ID.test(list) ? list : null;
  } catch {
    return null;
  }
};

/** "PT1H2M3S" → 3723. */
export const parseIsoDuration = (iso: string): number => {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
};

// "Module 3 - Barre chords", "Grade 2: …", "Week 4 | …": the part a teacher
// numbers their playlist by.
const MODULE_PREFIX = /^\s*(module|grade|part|week|stage|level|unit|chapter|section)\s*(\d{1,3})\b/i;

/**
 * Splits a playlist into modules when most of its titles say which one they
 * belong to; otherwise it stays one list.
 */
export const groupIntoModules = (videos: PlaylistVideo[]): CourseModule[] => {
  const lessonOf = (video: PlaylistVideo) => ({
    id: `y_${video.videoId}`,
    title: video.title,
    external: false,
    durationSec: video.durationSec > 0 ? video.durationSec : null,
    attachments: [],
    videoId: video.videoId,
  });

  const labels = videos.map((video) => {
    const match = MODULE_PREFIX.exec(video.title);
    if (!match) return null;
    const word = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    return `${word} ${Number(match[2])}`;
  });
  const labelled = labels.filter(Boolean).length;
  const distinct = new Set(labels.filter(Boolean)).size;
  if (videos.length === 0 || labelled / videos.length < 0.6 || distinct < 2) {
    return [{ id: "m1", title: "", lessons: videos.map(lessonOf), materials: [] }];
  }

  const modules: CourseModule[] = [];
  let current: string | null = null;
  videos.forEach((video, index) => {
    // An unlabelled video between two of a module's stays in that module.
    const label = labels[index] ?? current ?? labels.find(Boolean)!;
    let mod = modules.find((candidate) => candidate.title === label);
    if (!mod) {
      mod = { id: `m${modules.length + 1}`, title: label, lessons: [], materials: [] };
      modules.push(mod);
    }
    mod.lessons.push(lessonOf(video));
    current = label;
  });
  return modules;
};

/** A playlist as a course, ready to be saved on this device. */
export const buildYoutubeCourse = (playlist: PlaylistData, now: number): Course => ({
  id: `cy_${playlist.playlistId}`,
  title: playlist.title,
  source: "youtube",
  category: "technique",
  cover: playlist.thumbnail,
  addedAt: now,
  modules: groupIntoModules(playlist.videos),
  materials: [],
  progress: {},
  newLessonIds: [],
  lastLessonId: null,
  lastPlayedAt: null,
  practicedMs: 0,
  available: true,
});
