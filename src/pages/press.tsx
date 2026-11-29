import { Button, buttonVariants } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { BrandProfileIcon } from "components/BrandProfiles/BrandProfileIcon";
import { MarketingNav } from "components/MarketingNav/MarketingNav";
import {
  BRAND_DESCRIPTIONS,
  BRAND_PROFILES,
  BRAND_URL,
  ORGANIZATION_JSON_LD,
  SUPPORT_EMAIL,
} from "constants/brand";
import { HERO_STATS, HERO_STATS_REFRESHED_AT } from "feature/landing/data/heroStats";
import { jakartaLanding } from "feature/landing/lib/fonts";
import { CopyTextButton } from "feature/press/components/CopyTextButton";
import { ChevronRight, Download, Mail } from "lucide-react";
import type { NextPage } from "next";
import dynamic from "next/dynamic";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";

const Footer = dynamic(() =>
  import("feature/landing/components/Footer").then((m) => m.Footer),
);

const CANONICAL = `${BRAND_URL}/press`;
const TITLE = "Riff Quest Press Kit: Logo, Screenshots and Facts";
const DESCRIPTION =
  "Riff Quest press kit: a ready description in three lengths, real usage numbers, the logo in SVG and PNG, app screenshots and a contact for press.";

/** Built from public/press (logos) and the four screenshots below. Rebuild it when either changes. */
const PRESS_KIT_ZIP = { href: "/press/riff-quest-press-kit.zip", size: "355 KB" };

const DESCRIPTIONS = [
  { id: "short", label: "Tagline", text: BRAND_DESCRIPTIONS.short },
  { id: "medium", label: "Bio", text: BRAND_DESCRIPTIONS.medium },
  { id: "long", label: "Directory listing", text: BRAND_DESCRIPTIONS.long },
] as const;

/** Facts the riff-quest skill marks as easy to get wrong — kept short and literal. */
const FACTS = [
  {
    term: "What it is",
    detail:
      "A guitar practice tracker with a game layer: points, streaks, levels, seasons and leaderboards on top of the practice you log.",
  },
  { term: "Price", detail: "Free. No subscriptions, no paywalls, no ads." },
  { term: "Funding", detail: "Donations from players on Buy Me a Coffee." },
  { term: "Built by", detail: "One developer who plays guitar in a band." },
  {
    term: "Platforms",
    detail:
      "Any modern browser, plus a desktop app for Windows, macOS (Apple Silicon) and Linux.",
  },
  {
    term: "Languages",
    detail: "English, Polish, German, Spanish and Japanese.",
  },
] as const;

/** Each mark on the surface it was drawn for (white on dark) and its dark twin for light pages. */
const LOGOS = [
  {
    name: "Wordmark",
    hint: "The first choice wherever there is room for it.",
    width: 2755,
    height: 424,
    previewClass: "w-4/5",
    variants: [
      { tone: "dark", file: "riff-quest-wordmark-light" },
      { tone: "light", file: "riff-quest-wordmark-dark" },
    ],
  },
  {
    name: "Icon",
    hint: "For avatars, app grids and anywhere the wordmark would be too small.",
    width: 1068,
    height: 1261,
    previewClass: "h-24",
    variants: [
      { tone: "dark", file: "riff-quest-icon-light" },
      { tone: "light", file: "riff-quest-icon-dark" },
    ],
  },
] as const;

const SCREENSHOTS = [
  {
    src: "/images/hero-dashboard.webp",
    width: 1416,
    height: 917,
    caption: "Home: today's practice, daily quests, the week and the activity calendar.",
  },
  {
    src: "/images/stats-overview.webp",
    width: 1412,
    height: 804,
    caption: "Statistics: time, points and the split between technique, theory, creativity and hearing.",
  },
  {
    src: "/images/plans-library.webp",
    width: 1401,
    height: 704,
    caption: "Ready-made practice plans.",
  },
  {
    src: "/images/tabs-live.webp",
    width: 2336,
    height: 625,
    caption: "An exercise played along to the tab, with optional pitch detection.",
  },
] as const;

const formatRefreshDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const downloadKey = cn(buttonVariants({ variant: "ghost", size: "sm" }));

const SectionHeading = ({ title, lead }: { title: string; lead?: string }) => (
  <div className='max-w-2xl'>
    <h2 className='text-2xl font-bold text-white'>{title}</h2>
    {lead && <p className='mt-3 leading-relaxed text-zinc-400'>{lead}</p>}
  </div>
);

const PressPage: NextPage = () => {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name: TITLE,
        url: CANONICAL,
        description: DESCRIPTION,
        about: ORGANIZATION_JSON_LD,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: BRAND_URL },
          { "@type": "ListItem", position: 2, name: "Press kit", item: CANONICAL },
        ],
      },
    ],
  };

  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name='description' content={DESCRIPTION} />
        <link rel='canonical' href={CANONICAL} />
        <meta property='og:type' content='website' />
        <meta property='og:title' content={TITLE} />
        <meta property='og:description' content={DESCRIPTION} />
        <meta property='og:url' content={CANONICAL} />
        <meta property='og:image' content={`${BRAND_URL}/images/og-image.png`} />
        <meta name='twitter:card' content='summary_large_image' />
        <meta name='twitter:title' content={TITLE} />
        <meta name='twitter:description' content={DESCRIPTION} />
        <meta name='twitter:image' content={`${BRAND_URL}/images/og-image.png`} />
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>

      <main
        className={`${jakartaLanding.variable} min-h-screen overflow-x-hidden bg-zinc-950 text-zinc-300`}>
        <MarketingNav />

        <div className='mx-auto max-w-4xl px-6 pb-24 pt-24'>
          <div className='mb-8 flex items-center gap-2 text-xs tracking-widest text-zinc-500'>
            <Link href='/' className='transition-colors hover:text-zinc-300'>
              Home
            </Link>
            <ChevronRight className='h-3 w-3' aria-hidden='true' />
            <span className='text-zinc-400'>Press kit</span>
          </div>

          <header className='max-w-2xl'>
            <h1 className='font-landingHeading text-4xl font-bold leading-tight text-white sm:text-5xl'>
              Press kit
            </h1>
            <p className='mt-6 text-lg leading-relaxed text-zinc-400'>
              Writing about Riff Quest or listing it in a directory? Here is
              the logo, screenshots, a ready description and real numbers. Use
              any of it without asking; a link back to riff.quest is always
              appreciated.
            </p>
            <div className='mt-8 flex flex-wrap items-center gap-3'>
              <Button
                asChild
                size='lg'
                className='border-b-zinc-400 bg-white px-6 font-bold text-black hover:bg-zinc-100'>
                <a href={PRESS_KIT_ZIP.href} download>
                  <Download aria-hidden />
                  Download press kit
                </a>
              </Button>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "max-w-full px-5")}>
                <Mail aria-hidden />
                <span className='truncate'>{SUPPORT_EMAIL}</span>
              </a>
            </div>
            <p className='mt-3 text-sm text-zinc-500'>
              ZIP, {PRESS_KIT_ZIP.size}: logos in SVG and PNG, light and dark,
              plus four screenshots.
            </p>
          </header>

          <section className='mt-20'>
            <SectionHeading title='Naming' />
            <div className='mt-6 space-y-3 rounded-lg bg-zinc-900/40 p-6 text-sm leading-relaxed text-zinc-400 sm:p-8'>
              <p>
                <span className='font-semibold text-zinc-100'>Riff Quest</span>
                , two words, both capitalised. In running text the domain{" "}
                <span className='font-semibold text-zinc-100'>riff.quest</span>{" "}
                works too.
              </p>
              <p>
                Please avoid RiffQuest, Riff-Quest or Riffquest, and call it a
                practice tracker or a practice app rather than a game or a
                course: the game layer sits on top of the practice you log.
              </p>
            </div>
          </section>

          <section className='mt-20'>
            <SectionHeading
              title='Logo'
              lead='White on dark is the original; the dark version is for light pages. Keep the proportions, leave space around it and do not recolour or add effects.'
            />
            <div className='mt-8 space-y-12'>
              {LOGOS.map((logo) => (
                <div key={logo.name}>
                  <h3 className='font-bold text-zinc-100'>{logo.name}</h3>
                  <p className='mt-1 text-sm text-zinc-400'>{logo.hint}</p>
                  <div className='mt-4 grid gap-4 sm:grid-cols-2'>
                    {logo.variants.map((variant) => (
                      <div key={variant.file}>
                        <div
                          className={cn(
                            "flex aspect-[16/10] items-center justify-center rounded-lg p-8",
                            variant.tone === "dark" ? "bg-zinc-900/60" : "bg-zinc-100",
                          )}>
                          <Image
                            src={`/press/${variant.file}.svg`}
                            alt={`Riff Quest ${logo.name.toLowerCase()}, ${variant.tone === "dark" ? "white" : "black"}`}
                            width={logo.width}
                            height={logo.height}
                            className={cn("w-auto", logo.previewClass)}
                          />
                        </div>
                        <div className='mt-3 flex items-center justify-between gap-3'>
                          <span className='text-sm text-zinc-400'>
                            For {variant.tone} backgrounds
                          </span>
                          <div className='flex gap-2'>
                            {(["svg", "png"] as const).map((ext) => (
                              <a
                                key={ext}
                                href={`/press/${variant.file}.${ext}`}
                                download
                                className={downloadKey}>
                                <Download aria-hidden />
                                {ext.toUpperCase()}
                              </a>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className='mt-20'>
            <SectionHeading
              title='Describe Riff Quest'
              lead='The same description at three lengths: a tagline, a bio and a directory listing.'
            />
            <div className='mt-6 space-y-4'>
              {DESCRIPTIONS.map((item) => (
                <div key={item.id} className='rounded-lg bg-zinc-900/40 p-6'>
                  <div className='flex items-center justify-between gap-4'>
                    <h3 className='text-sm font-bold text-zinc-100'>
                      {item.label}
                      <span className='ml-2 font-normal text-zinc-500'>
                        {item.text.length} characters
                      </span>
                    </h3>
                    <CopyTextButton text={item.text} />
                  </div>
                  <p className='mt-4 leading-relaxed text-zinc-300'>
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className='mt-20'>
            <SectionHeading
              title='In numbers'
              lead={`Counted from the database on ${formatRefreshDate(HERO_STATS_REFRESHED_AT)} and rounded down. Players are registered accounts; hours and sessions are practice that players logged.`}
            />
            <dl className='mt-6 grid gap-4 sm:grid-cols-3'>
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.label}
                  className='flex flex-col-reverse gap-2 rounded-lg bg-zinc-900/40 p-6'>
                  <dt className='text-sm text-zinc-400'>{stat.label}</dt>
                  <dd className='font-teko text-5xl leading-none text-white'>
                    {stat.value.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className='mt-20'>
            <SectionHeading title='Facts' />
            <dl className='mt-6 space-y-5 rounded-lg bg-zinc-900/40 p-6 sm:p-8'>
              {FACTS.map((fact) => (
                <div key={fact.term} className='grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-6'>
                  <dt className='text-sm font-bold text-zinc-100'>{fact.term}</dt>
                  <dd className='text-sm leading-relaxed text-zinc-400'>
                    {fact.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className='mt-20'>
            <SectionHeading title='Screenshots' />
            <div className='mt-6 grid gap-4 sm:grid-cols-2'>
              {SCREENSHOTS.map((shot) => (
                <figure key={shot.src} className='rounded-lg bg-zinc-900/40 p-4'>
                  <Image
                    src={shot.src}
                    alt={shot.caption}
                    width={shot.width}
                    height={shot.height}
                    className='h-auto w-full rounded-lg'
                  />
                  <figcaption className='mt-4 flex items-start justify-between gap-4'>
                    <span className='text-sm leading-relaxed text-zinc-400'>
                      {shot.caption}
                    </span>
                    <a
                      href={shot.src}
                      download
                      aria-label={`Download: ${shot.caption}`}
                      className={cn(downloadKey, "shrink-0")}>
                      <Download aria-hidden />
                    </a>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section className='mt-20'>
            <SectionHeading
              title='More about the project'
            />
            <div className='mt-6 rounded-lg bg-zinc-900/40 p-6 sm:p-8'>
              <p className='leading-relaxed text-zinc-400'>
                Who builds it and why is on the{" "}
                <Link
                  href='/about'
                  className='font-semibold text-white underline underline-offset-2 hover:text-zinc-300'>
                  About page
                </Link>
                , and how it pays for itself is in{" "}
                <Link
                  href='/blog/why-riff-quest-is-free'
                  className='font-semibold text-white underline underline-offset-2 hover:text-zinc-300'>
                  why Riff Quest is free
                </Link>
                .
              </p>
              <ul className='mt-6 flex flex-wrap gap-x-6 gap-y-3'>
                {BRAND_PROFILES.map((profile) => (
                  <li key={profile.id}>
                    <Link
                      href={profile.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white'>
                      <BrandProfileIcon id={profile.id} className='text-base' />
                      {profile.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        <Footer />
      </main>
    </>
  );
};

export default PressPage;
