"use client";

import { cn } from "assets/lib/utils";
import { FeatureList } from "feature/landing/components/FeatureList";
import { Reveal } from "feature/landing/components/Reveal";
import {
  LANDING_H2,
  LANDING_H2_MUTED,
  LANDING_LEAD,
} from "feature/landing/lib/typography";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

// "144 exercises" lives in ExerciseCatalogPreview (breadth); this section
// sells the depth of a single exercise: synced playback, tempo work and
// pitch-detection scoring, all in one place. The rows are numbered because
// that is the order a session actually happens in: load, slow down, score.
const features = [
  {
    label: "Guitar Pro files",
    desc: "Import any GP file, tablature stays synced to audio",
  },
  {
    label: "Tempo control",
    desc: "Slow any exercise down until it's clean, then speed up",
  },
  {
    label: "Live score and accuracy",
    desc: "Each take gets a score, accuracy and a combo multiplier",
  },
];

export const InteractiveExercisesSection = () => {
  return (
    <section className='relative overflow-hidden bg-zinc-950 py-24'>
      <div className='relative z-10 mx-auto max-w-7xl px-6 lg:px-8'>
        <Reveal className='mb-12 max-w-2xl'>
          <h2 className={cn(LANDING_H2, "mb-6 text-white")}>
            Practice with tabs. <br />
            <span className={LANDING_H2_MUTED}>Hear every note.</span>
          </h2>
          <p className={cn(LANDING_LEAD, "max-w-xl")}>
            Animated GP tablature, synced to real audio playback. Turn on pitch
            detection and it&apos;s Guitar Hero, on a real guitar: every note
            you hit lights up as you play.
          </p>
          <div className='mt-6 flex flex-wrap gap-x-8 gap-y-3'>
            <Link
              href='/interactive-guitar-practice'
              className='inline-flex items-center gap-2 text-sm font-bold text-cyan-400 transition-colors hover:text-cyan-300'>
              See a session with note feedback, step by step
              <ArrowRight className='h-4 w-4' aria-hidden='true' />
            </Link>
            <Link
              href='/features/desktop-guitar-practice-app'
              className='inline-flex items-center gap-2 text-sm font-bold text-zinc-300 transition-colors hover:text-white'>
              Playing through an interface? Get the desktop app
              <ArrowRight className='h-4 w-4' aria-hidden='true' />
            </Link>
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <div className='relative'>
            <div className='relative overflow-hidden rounded-xl bg-zinc-950 ring-1 ring-white/10'>
              {/* The full 2336px-wide strip collapses into an unreadable
                  sliver on phones, so mobile gets a taller crop of the same
                  screenshot (playhead + detected notes + Pitch Detect). */}
              <Image
                src='/images/tabs-live.webp'
                alt='Tablature lighting up in real time as pitch detection recognizes the notes being played'
                width={2336}
                height={625}
                className='hidden h-auto w-full sm:block'
                priority={false}
              />
              <Image
                src='/images/tabs-live-mobile.webp'
                alt='Tablature lighting up in real time as pitch detection recognizes the notes being played'
                width={972}
                height={625}
                className='h-auto w-full sm:hidden'
                priority={false}
              />
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.15} className='mt-14'>
          <FeatureList features={features} layout='row' />
        </Reveal>
      </div>
    </section>
  );
};
