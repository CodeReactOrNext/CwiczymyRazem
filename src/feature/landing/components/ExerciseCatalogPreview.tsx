"use client";

import { cn } from "assets/lib/utils";
import { LandingExerciseCard } from "feature/landing/components/LandingExerciseCard";
import { Reveal } from "feature/landing/components/Reveal";
import type { TabPreviewNote } from "feature/landing/lib/tabPreview";
import {
  LANDING_H2,
  LANDING_H2_MUTED,
  LANDING_LEAD,
} from "feature/landing/lib/typography";
import {
  getExerciseLandingPageKey,
  SEO_LANDING_PAGES,
  SEO_LANDING_TITLES,
} from "lib/exerciseLandingLink";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

interface ExerciseCatalogPreviewProps {
  /** Counted from the catalogue in getStaticProps rather than hard-coded: the
   *  headline said 144 long after the library had grown past 200 (SEO audit
   *  2026-09-05). Not imported here: the catalogue is ~950 KB of JS. */
  catalogSize: number;
  exercises: Array<{
    id: string;
    title: string;
    difficulty: "beginner" | "easy" | "medium" | "hard";
    category: string;
    description: string;
    timeInMinutes: number;
    tabPreview?: TabPreviewNote[];
  }>;
}

export const ExerciseCatalogPreview: React.FC<ExerciseCatalogPreviewProps> = ({
  catalogSize,
  exercises,
}) => {
  return (
    <section className='relative overflow-hidden bg-zinc-950 py-24'>
      <div className='relative z-10 mx-auto max-w-7xl px-6 lg:px-8'>
        <Reveal className='mx-auto mb-12 max-w-2xl text-center'>
          <h2 className={cn(LANDING_H2, "mb-6 text-white")}>
            {catalogSize} exercises{" "}
            <span className={LANDING_H2_MUTED}>ready to learn</span>
          </h2>

          <p className={cn(LANDING_LEAD, "mb-4")}>
            Browse the complete library, organized by skill category and
            difficulty. Each exercise comes with interactive tablature and audio
            playback.
          </p>

          <div className='flex flex-wrap items-center justify-center gap-x-6 gap-y-3'>
            <Link
              href='/beginner-guitar-exercises'
              className='inline-flex items-center gap-1 text-sm font-semibold text-cyan-400 transition-colors hover:text-cyan-300'>
              Explore the beginner guitar exercises
              <ArrowRight className='h-3.5 w-3.5' />
            </Link>
            <Link
              href='/guides'
              className='inline-flex items-center gap-1 text-sm font-semibold text-zinc-400 transition-colors hover:text-white'>
              All five practice guides
              <ArrowRight className='h-3.5 w-3.5' />
            </Link>
          </div>
        </Reveal>

        {exercises.length > 0 && (
          <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
            {exercises.map((ex, i) => {
              const pageKey = getExerciseLandingPageKey(ex.id, ex);
              return (
                <Reveal key={ex.id} delay={i * 0.06} className='h-full'>
                  <LandingExerciseCard
                    exercise={ex}
                    href={SEO_LANDING_PAGES[pageKey]}
                    guideLabel={SEO_LANDING_TITLES[pageKey]}
                  />
                </Reveal>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
