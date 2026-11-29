"use client";

import { cn } from "assets/lib/utils";
import { FeatureList } from "feature/landing/components/FeatureList";
import { FeatureSplit } from "feature/landing/components/FeatureSplit";
import {
  LANDING_EYEBROW,
  LANDING_H2,
  LANDING_H2_MUTED,
  LANDING_LEAD,
} from "feature/landing/lib/typography";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

const features = [
  {
    label: "Build your own plan",
    desc: "Pick exercises, set durations, define the order",
  },
  {
    label: "Ready-made templates",
    desc: "Curated for technique, theory, creativity, ear training",
  },
  {
    label: "Timed sessions",
    desc: "Each block gets a fixed slot, so practice stays on schedule",
  },
  {
    label: "Auto-plan",
    desc: "Pick a length and a focus, get a session assembled for you",
  },
];

export const PracticePlansSection = () => {
  return (
    <FeatureSplit
      wall='left'
      screen={{
        src: "/images/plans-library.webp",
        alt: "Practice plans library with ready-made training programs",
        width: 1401,
        height: 704,
      }}>
      <span className={LANDING_EYEBROW}>Practice plans</span>

      <h2 className={cn(LANDING_H2, "mb-6 text-white")}>
        Your practice, <span className={LANDING_H2_MUTED}>your rules.</span>
      </h2>

      <p className={cn(LANDING_LEAD, "mb-10 max-w-md")}>
        Stop improvising. Build a structured plan from scratch or pick a
        template, then execute with focus.
      </p>

      <FeatureList features={features} />
      <div className='mt-10 flex flex-wrap gap-x-8 gap-y-3'>
        <Link
          href='/guitar-practice-planner'
          className='inline-flex items-center gap-2 text-sm font-bold text-cyan-400 transition-colors hover:text-cyan-300'>
          Guitar practice planner
          <ArrowRight className='h-4 w-4' aria-hidden='true' />
        </Link>
        <Link
          href='/features/guitar-roadmap'
          className='inline-flex items-center gap-2 text-sm font-bold text-zinc-300 transition-colors hover:text-white'>
          A roadmap around your own goal
          <ArrowRight className='h-4 w-4' aria-hidden='true' />
        </Link>
      </div>
    </FeatureSplit>
  );
};
