import type { PlaylistData, PlaylistVideo } from "feature/courses/utils/youtubePlaylist";
import { parseIsoDuration } from "feature/courses/utils/youtubePlaylist";

const API = "https://www.googleapis.com/youtube/v3";
const PAGE_SIZE = 50;
// 500 videos: more than any course playlist, and ten quota units at most.
const MAX_PAGES = 10;

export class PlaylistNotFoundError extends Error {}

interface YoutubeItem {
  id?: string;
  snippet?: {
    title?: string;
    thumbnails?: Record<string, { url?: string } | undefined>;
    resourceId?: { videoId?: string };
  };
  contentDetails?: { duration?: string };
}

const get = async (path: string, params: Record<string, string>, apiKey: string) => {
  const url = new URL(`${API}/${path}`);
  Object.entries({ ...params, key: apiKey }).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url.toString());
  if (response.status === 404) throw new PlaylistNotFoundError();
  if (!response.ok) throw new Error(`YouTube API responded with ${response.status}`);
  return (await response.json()) as { items?: YoutubeItem[]; nextPageToken?: string };
};

/**
 * A public or unlisted playlist: its name, a thumbnail and its playable videos
 * in order, with their lengths. Private and deleted entries are left out.
 */
export const fetchYoutubePlaylist = async (playlistId: string, apiKey: string): Promise<PlaylistData> => {
  const meta = await get("playlists", { part: "snippet", id: playlistId }, apiKey);
  const snippet = meta.items?.[0]?.snippet;
  if (!snippet) throw new PlaylistNotFoundError();

  const listed: { videoId: string; title: string }[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await get(
      "playlistItems",
      { part: "snippet", playlistId, maxResults: String(PAGE_SIZE), ...(pageToken && { pageToken }) },
      apiKey,
    );
    for (const item of data.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId;
      if (videoId) listed.push({ videoId, title: item.snippet?.title ?? "" });
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  // `videos` answers only for videos that can still be watched, so it doubles
  // as the filter for private and deleted entries.
  const durations = new Map<string, number>();
  for (let i = 0; i < listed.length; i += PAGE_SIZE) {
    const ids = listed.slice(i, i + PAGE_SIZE).map((video) => video.videoId);
    const data = await get("videos", { part: "contentDetails", id: ids.join(",") }, apiKey);
    for (const item of data.items ?? []) {
      if (item.id) durations.set(item.id, parseIsoDuration(item.contentDetails?.duration ?? ""));
    }
  }

  const videos: PlaylistVideo[] = listed
    .filter((video) => durations.has(video.videoId))
    .map((video) => ({ ...video, durationSec: durations.get(video.videoId) ?? 0 }));

  const thumbnails = snippet.thumbnails ?? {};
  const thumbnail =
    thumbnails.medium?.url ?? thumbnails.high?.url ?? thumbnails.default?.url ?? null;

  return { playlistId, title: snippet.title ?? "YouTube playlist", thumbnail, videos };
};
