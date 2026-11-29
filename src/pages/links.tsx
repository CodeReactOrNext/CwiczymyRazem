import { Button } from "assets/components/ui/button";
import { BrandProfileIcon } from "components/BrandProfiles/BrandProfileIcon";
import { BRAND_DESCRIPTIONS, BRAND_PROFILES, BRAND_URL } from "constants/brand";
import { jakartaLanding } from "feature/landing/lib/fonts";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Gauge,
  Guitar,
  Monitor,
  Newspaper,
} from "lucide-react";
import type { NextPage } from "next";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The page behind the link in every profile bio (instead of Linktree), so the
 * visit lands on riff.quest. Kept bare: no marketing nav or footer, just the
 * doors a visitor from a profile is likely to want. Not indexed — it only
 * repeats links the rest of the site already carries.
 */

const SITE_LINKS = [
  {
    href: "/guides",
    icon: <BookOpen aria-hidden />,
    label: "Practice guides",
    sub: "Routines and drills, with printable PDFs",
  },
  {
    href: "/song-library",
    icon: <Guitar aria-hidden />,
    label: "Song library",
    sub: "Songs ranked by difficulty from player ratings",
  },
  {
    href: "/tools",
    icon: <Gauge aria-hidden />,
    label: "Free tuner and metronome",
    sub: "In the browser, nothing to install",
  },
  {
    href: "/features/desktop-guitar-practice-app",
    icon: <Monitor aria-hidden />,
    label: "Desktop app",
    sub: "Windows, macOS and Linux",
  },
  {
    href: "/blog",
    icon: <Newspaper aria-hidden />,
    label: "Blog",
    sub: "How practice actually works",
  },
] as const;

const LinkRow = ({
  href,
  icon,
  label,
  sub,
  external = false,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  sub: string;
  external?: boolean;
}) => (
  <Link
    href={href}
    {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    className='flex items-center gap-4 rounded-lg bg-zinc-900/60 px-4 py-4 transition-background hover:bg-zinc-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50'>
    <span className='flex w-6 shrink-0 justify-center text-xl text-zinc-400 [&_svg]:size-5'>
      {icon}
    </span>
    <span className='min-w-0 flex-1'>
      <span className='block font-semibold text-zinc-100'>{label}</span>
      <span className='block truncate text-sm text-zinc-400'>{sub}</span>
    </span>
    {external ? (
      <ArrowUpRight className='h-4 w-4 shrink-0 text-zinc-500' aria-hidden />
    ) : (
      <ChevronRight className='h-4 w-4 shrink-0 text-zinc-500' aria-hidden />
    )}
  </Link>
);

const LinksPage: NextPage = () => (
  <>
    <Head>
      <title>Riff Quest: Links</title>
      <meta name='description' content={BRAND_DESCRIPTIONS.medium} />
      <meta name='robots' content='noindex, follow' />
      <meta property='og:type' content='website' />
      <meta property='og:title' content='Riff Quest' />
      <meta property='og:description' content={BRAND_DESCRIPTIONS.medium} />
      <meta property='og:url' content={`${BRAND_URL}/links`} />
      <meta property='og:image' content={`${BRAND_URL}/images/og-image.png`} />
      <meta name='twitter:card' content='summary_large_image' />
    </Head>

    <main
      className={`${jakartaLanding.variable} min-h-screen bg-zinc-950 text-zinc-300`}>
      <div className='mx-auto flex max-w-md flex-col px-5 pb-16 pt-12'>
        <header className='flex flex-col items-center text-center'>
          <Link
            href='/'
            aria-label='Riff Quest home'
            className='rounded-lg transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50'>
            <Image
              src='/images/logolight.svg'
              alt=''
              width={48}
              height={57}
              className='h-14 w-auto'
              priority
            />
          </Link>
          <h1 className='mt-5 font-landingHeading text-2xl font-bold text-white'>
            Riff Quest
          </h1>
          <p className='mt-2 text-sm leading-relaxed text-zinc-400'>
            {BRAND_DESCRIPTIONS.short}
          </p>
        </header>

        <Button
          asChild
          size='xl'
          className='mt-8 w-full border-b-zinc-400 bg-white font-bold text-black hover:bg-zinc-100'>
          <Link href='/signup'>Start practicing free</Link>
        </Button>

        <section className='mt-10'>
          <h2 className='mb-3 px-1 text-sm font-semibold text-zinc-500'>
            On riff.quest
          </h2>
          <ul className='space-y-3'>
            {SITE_LINKS.map((link) => (
              <li key={link.href}>
                <LinkRow {...link} />
              </li>
            ))}
          </ul>
        </section>

        <section className='mt-10'>
          <h2 className='mb-3 px-1 text-sm font-semibold text-zinc-500'>
            Follow and support
          </h2>
          <ul className='space-y-3'>
            {BRAND_PROFILES.map((profile) => (
              <li key={profile.id}>
                <LinkRow
                  href={profile.url}
                  icon={<BrandProfileIcon id={profile.id} />}
                  label={profile.label}
                  sub={profile.handle}
                  external
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  </>
);

export default LinksPage;
