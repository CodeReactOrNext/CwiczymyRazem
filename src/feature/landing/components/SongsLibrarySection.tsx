"use client";

import { cn } from "assets/lib/utils";
import { FeatureList } from "feature/landing/components/FeatureList";
import { FeatureSplit } from "feature/landing/components/FeatureSplit";
import type { FeaturedGuideLink } from "feature/landing/data/featuredGuides";
import {
  LANDING_EYEBROW,
  LANDING_H2,
  LANDING_H2_MUTED,
  LANDING_LEAD,
} from "feature/landing/lib/typography";
import type { PathSongLiveDataMap } from "feature/song-library/song-guides/types";
import { getSongTier } from "feature/songs/utils/getSongTier";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

interface SongsLibrarySectionProps {
  featuredGuides?: FeaturedGuideLink[];
  guideLiveData?: PathSongLiveDataMap;
}

const features = [
  {
    label: "Thousands of songs",
    desc: "A growing library spanning every genre and level",
  },
  {
    label: "Community difficulty ratings",
    desc: "Real scores from guitarists who played the song",
  },
  {
    label: "Smart filtering",
    desc: "By genre, difficulty, technique, or skill level",
  },
  {
    label: "Want to learn list",
    desc: "Turn your wishlist into a structured plan",
  },
];

export const SongsLibrarySection = ({
  featuredGuides = [],
  guideLiveData = {},
}: SongsLibrarySectionProps) => {
  return (
    <FeatureSplit
      wall='right'
      bleed
      screenClassName='aspect-[5/4]'
      screen={{
        src: "/images/songs-library.webp",
        alt: "Song library with community difficulty ratings and genre filters",
        width: 1122,
        height: 1125,
      }}>
      <span className={LANDING_EYEBROW}>Song library</span>
      <h2 className={cn(LANDING_H2, "mb-6 text-white")}>
        Every song you want{" "}
        <span className={LANDING_H2_MUTED}>to learn. Ranked.</span>
      </h2>

      <p className={cn(LANDING_LEAD, "mb-6 max-w-md")}>
        Rated by the community, not algorithms. Find songs that match your level
        and start learning with context.
      </p>

      <div className='mb-10 flex flex-wrap gap-x-8 gap-y-3'>
        <Link
          href='/song-library'
          className='inline-flex items-center gap-1 text-sm font-semibold text-cyan-400 transition-colors hover:text-cyan-300'>
          Browse the song library
          <ArrowRight className='h-3.5 w-3.5' />
        </Link>
        <Link
          href='/features/guitar-tab-editor'
          className='inline-flex items-center gap-1 text-sm font-semibold text-zinc-300 transition-colors hover:text-white'>
          Or bring your own tab
          <ArrowRight className='h-3.5 w-3.5' />
        </Link>
      </div>

      <FeatureList features={features} />

      {/* Featured song guides */}
      <div className='mt-10'>
        <p className='mb-2.5 text-sm font-bold text-white'>Popular guides</p>
        <div className='flex flex-wrap gap-1.5'>
          {featuredGuides.map((guide) => {
            const live = guide.songId ? guideLiveData[guide.songId] : undefined;
            const liveRating =
              live && live.avgDifficulty > 0 ? live : undefined;
            const tier = getSongTier(
              liveRating?.tier ?? guide.editorialDifficulty,
            );
            return (
              <Link
                key={guide.slug}
                href={`/song-library/${guide.slug}`}
                className='group inline-flex items-center gap-1.5 rounded-md bg-zinc-800/60 px-2.5 py-1 text-xs transition-colors hover:bg-zinc-800'>
                <span
                  translate='no'
                  className='font-semibold text-zinc-300 transition-colors group-hover:text-white'>
                  {guide.title}
                </span>
                <span
                  className='text-[11px] font-bold'
                  style={{ color: tier.color }}>
                  {tier.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </FeatureSplit>
  );
};
