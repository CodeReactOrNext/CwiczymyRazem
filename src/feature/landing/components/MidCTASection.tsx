"use client";

import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import {
  CORRIDOR_DOODLES_TILE,
  CORRIDOR_WASH,
} from "components/CorridorBackdrop/corridorWash";
import { Reveal } from "feature/landing/components/Reveal";
import { HERO_STATS } from "feature/landing/data/heroStats";
import { trackSignupCtaClicked } from "lib/signupFunnel";
import { ArrowRight, Flame } from "lucide-react";
import Link from "next/link";

/**
 * A week as Home's "This week" panel draws it: minutes per day against the
 * 15-minute goal. Four days logged, tonight would be the fifth in a row.
 */
const WEEK = [
  { day: "Mon", minutes: 24 },
  { day: "Tue", minutes: 18 },
  { day: "Wed", minutes: 41 },
  { day: "Thu", minutes: 30 },
  { day: "Fri", minutes: null, tonight: true },
  { day: "Sat", minutes: null },
  { day: "Sun", minutes: null },
] as const;

const BAR_MAX = 45;
const GOAL_MINUTES = 15;

const FADE_IN = "radial-gradient(ellipse at 50% 45%, black 0%, transparent 75%)";

const [players, hours] = HERO_STATS;

const WeekPanel = () => (
  <div className='relative mx-auto w-full max-w-md lg:mx-0'>
    <div className='flex items-end justify-between'>
      <div>
        <p className='text-sm text-zinc-400'>Streak</p>
        <p className='mt-1 flex items-center gap-2 font-teko text-5xl leading-none text-white'>
          <Flame className='h-8 w-8 text-orange-400' aria-hidden />4 days
        </p>
      </div>
      <p className='rounded bg-orange-500/15 px-2.5 py-1 text-sm font-semibold text-orange-400'>
        Tonight: ×1.5
      </p>
    </div>

    <div className='relative mt-10 flex h-56 items-end justify-between gap-3'>
      <div
        aria-hidden
        className='absolute inset-x-0 border-t border-dashed border-zinc-700'
        style={{ bottom: `${(GOAL_MINUTES / BAR_MAX) * 100}%` }}
      />
      {WEEK.map((d) => (
        <div key={d.day} className='flex h-full flex-1 flex-col items-center justify-end'>
          {d.minutes !== null ? (
            <div
              className='w-full max-w-9 rounded bg-emerald-500/70'
              style={{ height: `${(d.minutes / BAR_MAX) * 100}%` }}
            />
          ) : "tonight" in d ? (
            <div className='flex h-1/2 w-full max-w-9 items-start justify-center rounded bg-orange-500/15 pt-2'>
              <Flame className='h-4 w-4 text-orange-400' aria-hidden />
            </div>
          ) : (
            <div className='h-1 w-full max-w-9 rounded bg-zinc-800' />
          )}
        </div>
      ))}
    </div>
    <div className='mt-3 flex justify-between gap-2'>
      {WEEK.map((d) => (
        <span
          key={d.day}
          className={cn(
            "flex-1 text-center text-xs font-semibold",
            "tonight" in d ? "text-orange-400" : "text-zinc-500",
          )}>
          {"tonight" in d ? "Today" : d.day}
        </span>
      ))}
    </div>
  </div>
);

/**
 * The page's conversion beat, right after the testimonials (the
 * highest-trust moment). Copy and the one white key on the left; on the
 * right the thing you are signing up for, a week of practice the way Home
 * shows it, over a faint patch of the practice wall from /timer.
 */
export const MidCTASection = () => {
  return (
    <section className='relative overflow-hidden bg-zinc-900/60'>
      <div className='grid lg:grid-cols-2'>
        <div className='relative z-10 px-6 py-20 sm:px-12 lg:py-28'>
          <Reveal>
            <div className='lg:ml-auto lg:max-w-xl lg:pr-12'>
              <h2 className='max-w-lg font-landingHeading text-4xl font-extrabold leading-[1.05] tracking-[-0.02em] text-white sm:text-6xl'>
                Make tonight&apos;s practice count.
              </h2>
              <p className='mt-5 max-w-md text-lg leading-relaxed text-zinc-400'>
                Ten minutes is enough. Log it, come back tomorrow, and every
                day in a row makes your practice worth more.
              </p>

              <div className='mt-9 flex flex-col items-start gap-3'>
                <Button
                  asChild
                  size='xl'
                  className='group/btn border-b-zinc-400 bg-white px-8 font-bold text-black hover:bg-zinc-100'>
                  <Link
                    href='/signup'
                    onClick={() => trackSignupCtaClicked("landing_mid")}>
                    Create your free account
                    <ArrowRight
                      className='text-cyan-600 transition-transform duration-base group-hover/btn:translate-x-1'
                      aria-hidden
                    />
                  </Link>
                </Button>
                <span className='text-sm text-zinc-500'>
                  Free forever. No credit card. About a minute.
                </span>
              </div>

              <dl className='mt-12 flex gap-10'>
                {[players, hours].map((stat) => (
                  <div key={stat.label} className='flex flex-col-reverse gap-1'>
                    <dt className='text-sm text-zinc-400'>{stat.label}</dt>
                    <dd className='font-teko text-4xl leading-none text-white'>
                      {stat.value.toLocaleString("en-US")}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </Reveal>
        </div>

        {/* Edge to edge: the wall runs to the screen's right side. */}
        <div className='relative flex items-center bg-zinc-950/40 px-6 py-16 sm:px-12 lg:py-28'>
          <div aria-hidden className='pointer-events-none absolute inset-0'>
            <div className='absolute inset-0' style={{ background: CORRIDOR_WASH }} />
            <div
              className='absolute inset-0 opacity-[0.06]'
              style={{
                backgroundImage: `url(${CORRIDOR_DOODLES_TILE})`,
                backgroundSize: "800px 800px",
                maskImage: FADE_IN,
                WebkitMaskImage: FADE_IN,
              }}
            />
          </div>
          <Reveal className='relative w-full lg:max-w-lg lg:pl-12'>
            <WeekPanel />
          </Reveal>
        </div>
      </div>
    </section>
  );
};
