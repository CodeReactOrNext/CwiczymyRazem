"use client";

import { Button, buttonVariants } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { BrandProfileIcon } from "components/BrandProfiles/BrandProfileIcon";
import {
  CORRIDOR_DOODLES_TILE,
  CORRIDOR_WASH,
} from "components/CorridorBackdrop/corridorWash";
import { BRAND_PROFILES } from "constants/brand";
import { trackSignupCtaClicked } from "lib/signupFunnel";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

/** Buy Me a Coffee gets its own labelled key; every other profile is an icon key. */
const SUPPORT_PROFILE = BRAND_PROFILES.find((p) => p.id === "buymeacoffee");
const SOCIAL_PROFILES = BRAND_PROFILES.filter((p) => p.id !== "buymeacoffee");

/**
 * Every link the footer carried before the 2026-11-29 polish stays — several
 * guides and feature pages get their only sitewide link here — only regrouped.
 */
const COLUMNS = [
  {
    title: "Explore",
    links: [
      { href: "/how-it-works", label: "How it works" },
      { href: "/song-library", label: "Song library" },
      { href: "/tools", label: "Guitar tools" },
      { href: "/blog", label: "Blog" },
      { href: "/blog/best-app-for-guitar-practice", label: "Best guitar learning apps 2026" },
      { href: "/wiki", label: "Knowledge base" },
    ],
  },
  {
    title: "Features",
    links: [
      { href: "/interactive-guitar-practice", label: "Interactive practice" },
      { href: "/guitar-practice-planner", label: "Practice planner" },
      { href: "/features/guitar-learning-path", label: "Learning path" },
    ],
  },
  {
    title: "Practice guides",
    links: [
      { href: "/guides", label: "All practice guides" },
      { href: "/beginner-guitar-exercises", label: "Beginner exercises" },
      { href: "/guitar-speed-hand-synchronization-exercises", label: "Speed & hand sync" },
      { href: "/guitar-scale-practice-routine", label: "Scale practice routine" },
      { href: "/intermediate-guitar-practice-routine", label: "Intermediate routine" },
      { href: "/daily-guitar-practice-plan", label: "Daily practice plan" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/press", label: "Press kit" },
      { href: "/faq", label: "FAQ" },
      { href: "/contact", label: "Contact" },
      { href: "/privacy-policy", label: "Privacy policy" },
      { href: "/terms-of-service", label: "Terms of service" },
    ],
  },
] as const;

export const Footer = () => {
  return (
    <footer className='relative overflow-hidden bg-zinc-950 pb-10 pt-24'>
      {/* The practice wall from /timer: light from the top and the doodle tile. */}
      <div aria-hidden className='pointer-events-none absolute inset-0'>
        <div className='absolute inset-0' style={{ background: CORRIDOR_WASH }} />
        <div
          className='absolute inset-0 opacity-[0.045]'
          style={{
            backgroundImage: `url(${CORRIDOR_DOODLES_TILE})`,
            backgroundSize: "800px 800px",
          }}
        />
      </div>

      <div className='relative z-10 mx-auto max-w-7xl px-6 lg:px-8'>
        <div className='grid grid-cols-1 gap-16 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-24'>
          <div>
            <Image
              src='/images/longlightlogo.svg'
              alt='Riff Quest'
              width={180}
              height={28}
              className='h-8 w-auto'
            />
            <p className='mt-6 text-lg leading-relaxed text-zinc-300'>
              A practice tracker for guitarists who want proof they are
              improving.
            </p>

            <Button
              asChild
              size='lg'
              className='group/btn mt-8 border-b-zinc-400 bg-white px-6 font-bold text-black hover:bg-zinc-100'>
              <Link href='/signup' onClick={() => trackSignupCtaClicked("footer")}>
                Start practicing free
                <ArrowRight
                  className='text-cyan-600 transition-transform duration-base group-hover/btn:translate-x-1'
                  aria-hidden
                />
              </Link>
            </Button>

            <div className='mt-10 flex flex-wrap items-center gap-2'>
              {SOCIAL_PROFILES.map((profile) => (
                <Link
                  key={profile.id}
                  href={profile.url}
                  target='_blank'
                  rel='noopener noreferrer'
                  aria-label={`Riff Quest on ${profile.label}`}
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon" }),
                    "text-base text-zinc-300 [&_svg]:size-[18px]",
                  )}>
                  <BrandProfileIcon id={profile.id} />
                </Link>
              ))}
              {SUPPORT_PROFILE && (
                <Link
                  href={SUPPORT_PROFILE.url}
                  target='_blank'
                  rel='noopener noreferrer'
                  className={cn(
                    buttonVariants({ variant: "ghost" }),
                    "text-amber-400 hover:text-amber-300",
                  )}>
                  <BrandProfileIcon id={SUPPORT_PROFILE.id} />
                  Buy me a coffee
                </Link>
              )}
            </div>
            <p className='mt-4 max-w-xs text-sm leading-relaxed text-zinc-500'>
              No subscriptions, paywalls or ads. Players keep it running.
            </p>
          </div>

          <nav
            aria-label='Footer'
            className='grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4'>
            {COLUMNS.map((column) => (
              <div key={column.title}>
                <h4 className='text-sm font-semibold text-zinc-100'>
                  {column.title}
                </h4>
                <ul className='mt-5 space-y-3'>
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className='text-sm text-zinc-400 transition-colors hover:text-white'>
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className='mt-20 flex flex-col gap-2 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between'>
          <p>© 2026 Riff Quest</p>
          <p>Built by a guitarist, for guitarists.</p>
        </div>
      </div>
    </footer>
  );
};
