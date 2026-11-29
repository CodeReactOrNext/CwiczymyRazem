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
    label: "Total practice time",
    desc: "Every session logged, down to the hour",
  },
  {
    label: "Skill breakdown",
    desc: "Technique, Theory, Creativity, Hearing",
  },
  {
    label: "Points & milestones",
    desc: "Earn XP and climb the leaderboard",
  },
  {
    label: "Long-term trends",
    desc: "Spot plateaus and breakthroughs over time",
  },
];

export const StatisticsSection = () => {
  return (
    <FeatureSplit
      wall='left'
      screen={{
        src: "/images/stats-overview.webp",
        alt: "Practice statistics with total time, points, skill split and all-time activity chart",
        width: 1412,
        height: 804,
      }}>
      <span className={LANDING_EYEBROW}>Progress tracking</span>

      <h2 className={cn(LANDING_H2, "mb-6 text-white")}>
        Where your hours <span className={LANDING_H2_MUTED}>actually go.</span>
      </h2>

      <p className={cn(LANDING_LEAD, "mb-10 max-w-md")}>
        Every session is logged and broken down automatically, so you can see
        what you practiced and what you skipped.
      </p>

      <FeatureList features={features} />
      <Link
        href='/features/guitar-duels'
        className='mt-10 inline-flex items-center gap-2 text-sm font-bold text-zinc-300 transition-colors hover:text-white'>
        Rather beat a rival than a number? Try a duel
        <ArrowRight className='h-4 w-4' aria-hidden='true' />
      </Link>
    </FeatureSplit>
  );
};
