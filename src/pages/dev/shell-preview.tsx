// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { useQueryClient } from "@tanstack/react-query";
import { statisticsInitial } from "constants/userStatisticsInitialData";
import type { Song } from "feature/songs/types/songs.type";
import { restoreUserSnapshot, updateTimerTime } from "feature/user/store/userSlice";
import type { UserSnapshot } from "feature/user/store/userSnapshot";
import MainLoggedLayout from "layouts/MainLoggedLayout/MainLoggedLayout";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import type { ComponentType } from "react";
import { useState } from "react";
import { useAppDispatch } from "store/hooks";
import type { StatisticsDataInterface } from "types/api.types";
import type { NavPagesTypes } from "types/layout.types";

const DEMO_STATS: StatisticsDataInterface = {
  ...statisticsInitial,
  lvl: 24,
  points: 5200,
  fame: 48_000,
  // Some practice history, so the Progress charts have something to draw.
  time: {
    technique: 42 * 3_600_000,
    theory: 11 * 3_600_000,
    hearing: 7 * 3_600_000,
    creativity: 15 * 3_600_000,
    longestSession: 2 * 3_600_000,
  },
  habitsCount: 64,
  dayWithoutBreak: 21,
  actualDayWithoutBreak: 12,
  maxPoints: 380,
  // Under the support prompt's threshold, so it does not cover the page.
  sessionCount: 3,
};

interface PreviewPage {
  load: () => Promise<{ default: ComponentType }>;
  pageId: NavPagesTypes;
  variant?: "primary" | "secondary" | "fullscreen";
  wide?: boolean;
}

/** The real page components, rendered inside the shell instead of AppLayout. */
const PAGES: Record<string, PreviewPage> = {
  journey: { load: () => import("../journey"), pageId: "journey" },
  songs: { load: () => import("../songs"), pageId: "songs", variant: "primary", wide: true },
  recordings: { load: () => import("../recordings"), pageId: "recordings" },
  practiceLog: { load: () => import("../practice-log"), pageId: "profile" },
  leaderboard: { load: () => import("../leaderboard"), pageId: "profile" },
  seasons: { load: () => import("../seasons"), pageId: "profile" },
  guilds: { load: () => import("../guilds"), pageId: "profile" },
  duels: { load: () => import("../duels"), pageId: "profile" },
  challenges: { load: () => import("../challenges"), pageId: "profile" },
  bosses: { load: () => import("../bosses"), pageId: "profile" },
  settings: { load: () => import("../settings"), pageId: "profile" },
  calendar: { load: () => import("../calendar"), pageId: "profile" },
  favorites: { load: () => import("../favorites"), pageId: "profile" },
  goals: { load: () => import("../goals"), pageId: "profile" },
  rotation: { load: () => import("../rotation"), pageId: "profile" },
  timer: { load: () => import("../timer"), pageId: "profile" },
  profile: { load: () => import("../profile"), pageId: "profile" },
  activity: { load: () => import("../profile/activity"), pageId: "profile" },
  skills: { load: () => import("../profile/skills"), pageId: "profile" },
  achievements: { load: () => import("../profile/achievements"), pageId: "profile" },
  myExercises: { load: () => import("../my-exercises"), pageId: "profile" },
  plans: { load: () => import("../timer/plans"), pageId: "profile" },
  createPlan: { load: () => import("../plans/create"), pageId: "profile" },
  freeTimer: { load: () => import("../timer/practice"), pageId: "profile" },
  autoPlan: { load: () => import("../timer/auto"), pageId: "profile" },
  scaleTree: { load: () => import("../scale-tree"), pageId: "profile" },
  myRoadmaps: { load: () => import("../my-roadmaps"), pageId: "profile" },
  summary: { load: () => import("../summary"), pageId: "profile" },
  roadmap: { load: () => import("../roadmap"), pageId: "profile" },
  supporter: { load: () => import("../supporter"), pageId: "profile" },
  next: { load: () => import("../next"), pageId: "profile" },
  // Courses need the desktop bridge (window.courses): stub it before the page loads.
  shelf: { load: () => import("../shelf"), pageId: "shelf" },
  shelfCourse: { load: () => import("../shelf/course/[id]"), pageId: "shelf" },
  shelfWatch: { load: () => import("../shelf/watch/[id]"), pageId: "shelf", variant: "fullscreen" },
};

const LOADED: Record<string, ComponentType> = Object.fromEntries(
  Object.entries(PAGES).map(([key, page]) => [key, dynamic(page.load, { ssr: false })]),
);

/**
 * Dev-only: a logged-in page inside the app shell without signing in, for
 * layout and theme checks — `?page=<key of PAGES>` (songs takes `&view=` like
 * /songs). A fake uid, so private data comes back empty; public data (song
 * library, recordings, feeds, rankings) loads. Renders nothing outside
 * development.
 */
const demoSong = (id: string, title: string, artist: string, tier: string): Song =>
  ({ id, title, artist, tier, difficulties: [], createdBy: "dev", isVerified: true }) as unknown as Song;

const DEMO_USER_SONGS = {
  learning: [
    demoSong("demo-1", "Free Fallin’", "Tom Petty", "D"),
    demoSong("demo-2", "Do I Wanna Know?", "Arctic Monkeys", "C"),
    demoSong("demo-3", "Master of Puppets", "Metallica", "A"),
    demoSong("demo-4", "Little Wing", "Jimi Hendrix", "B"),
  ],
  wantToLearn: [demoSong("demo-5", "Iron Man", "Black Sabbath", "C"), demoSong("demo-6", "Dream On", "Aerosmith", "B")],
  learned: Array.from({ length: 24 }, (_, i) => demoSong(`demo-l${i}`, `Mastered song ${i + 1}`, "Various", "C")),
};

export default function ShellPreviewPage() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const queryClient = useQueryClient();
  useState(() => {
    // Never during a production build: the store is shared by every page the
    // build worker prerenders, and a seeded profile leaks into the public ones.
    if (process.env.NODE_ENV === "production") return false;
    // The song board reads the player's own list; a fake uid has none, so a
    // few demo songs stand in for it (Board tab only, nothing is written).
    queryClient.setQueryDefaults(["user-songs", "dev-shell-preview"], { staleTime: Infinity });
    queryClient.setQueryData(["user-songs", "dev-shell-preview"], DEMO_USER_SONGS);
    dispatch(
      restoreUserSnapshot({
        userAuth: "dev-shell-preview",
        // feedbackAskedAt: keeps the feedback survey from covering the page.
        userInfo: { displayName: "Riffer", feedbackAskedAt: Date.now() } as unknown as UserSnapshot["userInfo"],
        currentUserStats: DEMO_STATS,
      }),
    );
    // `&timer=<ms>`: practice time already on the technique clock, so a
    // course session opens part-way through.
    const timer = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("timer");
    if (timer) dispatch(updateTimerTime({ type: "technique", time: Number(timer) }));
    return true;
  });

  if (process.env.NODE_ENV === "production") {
    return null;
  }

  const key = (router.query.page as string) || "journey";
  const page = PAGES[key] ?? PAGES.journey;
  const Page = LOADED[key] ?? LOADED.journey;

  return (
    <MainLoggedLayout
      pageId={page.pageId}
      variant={page.variant ?? "secondary"}
      wide={page.wide}
      userStats={DEMO_STATS}
      userName='Riffer'>
      <Page />
    </MainLoggedLayout>
  );
}
