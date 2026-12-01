import { searchSongsByWord } from "feature/songs/services/getSongs";
import type { SpotifySongSuggestion } from "feature/songs/services/searchSpotifySongs";
import { searchSpotifySongs } from "feature/songs/services/searchSpotifySongs";
import type { Song } from "feature/songs/types/songs.type";
import {
  matchesQueryWords,
  nameWords,
  pickLookupWord,
  songMatchKey,
} from "feature/songs/utils/songSearchFields";
import { useEffect, useMemo, useState } from "react";

/** "Artist - Title" typed into the single search box → both parts, else null. */
export const parseTypedSong = (query: string) => {
  const match = query.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (!match) return null;
  const artist = match[1].trim();
  const title = match[2].trim();
  return artist && title ? { artist, title } : null;
};

const LIBRARY_LIMIT = 10;
const WORD_LOOKUP_LIMIT = 50;

/**
 * One search box over the song library (and optionally Spotify), shared by the
 * Add songs window and the playlist picker.
 *
 * The library is asked for its longest word through `search_words` (any word
 * of title or artist, any position), and every other word is checked on what
 * comes back — so "sandman", "orion metallica" and "nirvana come" all work.
 * Every song has search_words since the 2026-12-01 backfill
 * (npm run backfill-song-search); addSong and the admin route write them.
 */
export const useSongSearch = (searchQuery: string, { includeSpotify = false } = {}) => {
  const [results, setResults] = useState<Song[]>([]);
  const [spotifyResults, setSpotifyResults] = useState<SpotifySongSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const query = searchQuery.trim();
  const hasQuery = query.length >= 2;

  // Loading flips during render when the query changes, so the old results
  // never sit under a new query without a spinner; the effect only fetches.
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) {
    setLastQuery(query);
    if (query.length >= 2) {
      setIsSearching(true);
    } else {
      setResults([]);
      setSpotifyResults([]);
      setIsSearching(false);
    }
  }

  useEffect(() => {
    if (query.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const typed = parseTypedSong(query);
        const queryWords = nameWords(typed ? `${typed.artist} ${typed.title}` : query);
        const lookupWord = pickLookupWord(queryWords);

        const [byWord, spotify] = await Promise.all([
          lookupWord
            ? searchSongsByWord(lookupWord, WORD_LOOKUP_LIMIT)
            : Promise.resolve([] as Song[]),
          includeSpotify
            ? searchSpotifySongs(typed ? `${typed.artist} ${typed.title}` : query)
            : Promise.resolve([] as SpotifySongSuggestion[]),
        ]);
        if (cancelled) return;

        const merged = new Map<string, Song>();
        byWord
          .filter((s) => matchesQueryWords(s.title, s.artist, queryWords))
          .forEach((s) => merged.set(s.id, s));

        setResults(
          Array.from(merged.values())
            .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
            .slice(0, LIBRARY_LIMIT)
        );
        setSpotifyResults(spotify);
      } catch (error) {
        console.error("Song search failed:", error);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, includeSpotify]);

  // Spotify tracks the library already has (in any spelling or version) show
  // up as library rows — skip them here, and fold versions of one track together.
  const libraryKeys = useMemo(
    () => new Set(results.map((s) => songMatchKey(s.title, s.artist))),
    [results]
  );
  const newSongs = useMemo(() => {
    // Of several versions of one track, the plainest title wins ("Come As You
    // Are" over "Come As You Are - Live"), in Spotify's order of first sight.
    const byKey = new Map<string, SpotifySongSuggestion>();
    for (const s of spotifyResults) {
      const key = songMatchKey(s.title, s.artist);
      if (libraryKeys.has(key)) continue;
      const kept = byKey.get(key);
      if (!kept || s.title.length < kept.title.length) byKey.set(key, s);
    }
    return Array.from(byKey.values()).slice(0, 6);
  }, [spotifyResults, libraryKeys]);

  const typedSong = hasQuery ? parseTypedSong(query) : null;
  const typedKey = typedSong ? songMatchKey(typedSong.title, typedSong.artist) : null;
  const showTypedRow =
    !!typedKey &&
    !libraryKeys.has(typedKey) &&
    !newSongs.some((s) => songMatchKey(s.title, s.artist) === typedKey);

  return {
    hasQuery,
    isSearching,
    librarySongs: results,
    newSongs,
    typedSong,
    showTypedRow,
    hasAnyResult: results.length > 0 || newSongs.length > 0 || showTypedRow,
  };
};
