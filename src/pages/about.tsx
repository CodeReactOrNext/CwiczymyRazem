import { Button } from "assets/components/ui/button";
import { BrandProfileIcon } from "components/BrandProfiles/BrandProfileIcon";
import { MarketingNav } from "components/MarketingNav/MarketingNav";
import { BRAND_PROFILES, ORGANIZATION_JSON_LD } from "constants/brand";
import { DISCORD_INVITE_URL } from "constants/community";
import { Footer } from "feature/landing/components/Footer";
import { HERO_STATS } from "feature/landing/data/heroStats";
import { jakartaLanding } from "feature/landing/lib/fonts";
import AppLayout from "layouts/AppLayout";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "next-auth/react";
import type { ReactElement } from "react";
import type { NextPageWithLayout } from "types/page";

const TITLE = "About Riff Quest - Built by a Guitarist";
const DESCRIPTION =
  "Riff Quest is a free guitar practice tracker built by one guitarist: log sessions, follow plans, rate songs by difficulty and see your progress.";

/** The owner under his own name here; the blog keeps its byline (lib/authors). */
const CREATOR = {
  name: "Michał Jabłoński",
  role: "Guitarist & Creator of Riff Quest",
} as const;

/** What the app is for, in the owner's words from /blog/why-riff-quest-is-free. */
const GOALS = [
  {
    title: "Serious practice",
    body: "Most guitar apps are built around playing along to songs, video lessons or beginners only. Riff Quest is for the player who knows what to work on and needs a place to do the work and see whether it pays off.",
  },
  {
    title: "A bit of rivalry",
    body: "When I started playing, a friend and I kept trying to outdo each other, and that kept us both practising. Rankings, seasons and duels are there to give you the same push, and song difficulty is rated by the players who learned them.",
  },
  {
    title: "Not walking away",
    body: "Plenty of apps get a few months of work and are left as they are. Riff Quest keeps improving from what players say, and most of that reaches me on Discord.",
  },
] as const;

const linkClass =
  "font-semibold text-white underline underline-offset-2 hover:text-zinc-300";

const AboutPage: NextPageWithLayout = () => {
  const { status } = useSession();
  const isLogged = status === "authenticated";
  const players = HERO_STATS[0].value.toLocaleString("en-US");

  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name='description' content={DESCRIPTION} />
        <link rel='canonical' href='https://riff.quest/about' />
        <meta property='og:title' content={TITLE} />
        <meta property='og:description' content={DESCRIPTION} />
        <meta property='og:url' content='https://riff.quest/about' />
        <meta property='og:type' content='website' />
        <meta
          property='og:image'
          content='https://riff.quest/images/og-image.png'
        />
        <meta name='twitter:card' content='summary_large_image' />
        <meta name='twitter:title' content={TITLE} />
        <meta name='twitter:description' content={DESCRIPTION} />
        <meta
          name='twitter:image'
          content='https://riff.quest/images/og-image.png'
        />
        <script
          type='application/ld+json'
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "AboutPage",
                  name: "About Riff Quest",
                  url: "https://riff.quest/about",
                  mainEntity: {
                    ...ORGANIZATION_JSON_LD,
                    founder: {
                      "@type": "Person",
                      name: CREATOR.name,
                      jobTitle: CREATOR.role,
                    },
                  },
                },
                {
                  "@type": "BreadcrumbList",
                  itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: "https://riff.quest" },
                    { "@type": "ListItem", position: 2, name: "About Riff Quest", item: "https://riff.quest/about" },
                  ],
                },
              ],
            }),
          }}
        />
      </Head>

      <div
        className={!isLogged ? `${jakartaLanding.variable} min-h-screen bg-zinc-950 text-zinc-100` : ""}>
        {!isLogged && <MarketingNav spacer />}

        <div className='mx-auto max-w-5xl px-6 py-20'>
          <header className='grid items-center gap-12 md:grid-cols-[1fr_20rem]'>
            <div>
              <p className='mb-4 text-sm font-semibold text-cyan-400'>About</p>
              <h1 className='font-landingHeading text-4xl font-black leading-tight text-white sm:text-5xl'>
                Built by a guitarist,
                <br />
                for guitarists.
              </h1>
              <p className='mt-6 text-lg leading-relaxed text-zinc-400'>
                Riff Quest started from one question every player asks:{" "}
                <span className='font-semibold text-white'>
                  &ldquo;Am I actually getting better?&rdquo;
                </span>{" "}
                It is a free practice tracker that answers it. Log what you
                play, and the minutes add up to points, a streak and a level
                you can watch grow.
              </p>
            </div>

            <figure className='rounded-lg bg-zinc-900/40 p-3'>
              <Image
                src='/images/authors/michal-jablonski.webp'
                alt='The developer of Riff Quest playing a blue electric guitar on stage under orange lights'
                width={635}
                height={689}
                priority
                className='h-auto w-full rounded-lg'
              />
              <figcaption className='px-2 pb-1 pt-4'>
                <span className='block font-bold text-white'>
                  {CREATOR.name}
                </span>
                <span className='block text-sm text-zinc-400'>
                  {CREATOR.role}
                </span>
              </figcaption>
            </figure>
          </header>

          <dl className='mt-16 grid gap-4 sm:grid-cols-3'>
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

          <div className='mx-auto mt-20 max-w-3xl space-y-20 text-zinc-400'>
            <section className='space-y-4'>
              <h2 className='text-2xl font-bold text-white'>The story</h2>
              <p className='leading-relaxed'>
                I am a programmer, and I play guitar in a band called Sublunar.
                Riff Quest is where those two halves of my week meet.
              </p>
              <p className='leading-relaxed'>
                It started about five years ago as a project to show in job
                interviews. A practice tracker was the obvious thing to build,
                because I was a guitarist who wanted one. A few years later I
                came back to it and started improving it properly, and it has
                kept growing since.
              </p>
              <p className='leading-relaxed'>
                I build it alone, with the help of AI tools, and I would rather
                say so than have anyone guess. One person could not keep an
                app of this size running without them. The longer version is
                in{" "}
                <Link href='/blog/why-riff-quest-is-free' className={linkClass}>
                  why Riff Quest is free
                </Link>
                .
              </p>
            </section>

            <section>
              <h2 className='text-2xl font-bold text-white'>
                What it is for
              </h2>
              <div className='mt-6 space-y-4'>
                {GOALS.map((goal) => (
                  <div key={goal.title} className='rounded-lg bg-zinc-900/40 p-6'>
                    <h3 className='font-bold text-white'>{goal.title}</h3>
                    <p className='mt-2 text-sm leading-relaxed'>{goal.body}</p>
                  </div>
                ))}
              </div>
              <p className='mt-6 leading-relaxed'>
                Have an idea or found a bug? Join the{" "}
                <Link
                  href={DISCORD_INVITE_URL}
                  target='_blank'
                  rel='noopener noreferrer'
                  className={linkClass}>
                  Discord server
                </Link>{" "}
                and say it there.
              </p>
            </section>

            <section className='grid grid-cols-1 gap-4 md:grid-cols-2'>
              <div className='rounded-lg bg-cyan-500/10 p-6'>
                <h3 className='mb-2 text-lg font-bold text-cyan-400'>
                  Completely free
                </h3>
                <p className='text-sm leading-relaxed'>
                  Everything you practise with (tracking, plans, scoring,
                  leaderboards, songs) is free, forever. No credit card, no
                  premium tier. Supporters get a few extras on top.
                </p>
              </div>
              <div className='rounded-lg bg-amber-500/10 p-6'>
                <h3 className='mb-2 text-lg font-bold text-amber-400'>
                  Fuelled by coffee
                </h3>
                <p className='text-sm leading-relaxed'>
                  Riff Quest runs on donations through{" "}
                  <Link
                    href='https://buymeacoffee.com/riffquest'
                    target='_blank'
                    rel='noopener noreferrer'
                    className='font-semibold text-amber-400 underline underline-offset-2 hover:text-amber-300'>
                    Buy Me a Coffee
                  </Link>
                  , and they cover the running costs. If it helps your playing,
                  you can chip in to keep it growing.
                </p>
              </div>
            </section>

            <section className='space-y-4'>
              <h2 className='text-2xl font-bold text-white'>
                Find Riff Quest elsewhere
              </h2>
              <p className='leading-relaxed'>
                Clips, updates and the community live on these profiles.
                Writing about Riff Quest? The{" "}
                <Link href='/press' className={linkClass}>
                  press kit
                </Link>{" "}
                has the logo, screenshots and a ready-made description.
              </p>
              <ul className='grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2'>
                {BRAND_PROFILES.map((profile) => (
                  <li key={profile.id}>
                    <Link
                      href={profile.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='flex items-center gap-4 rounded-lg bg-zinc-900/40 p-4 transition-background hover:bg-zinc-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50'>
                      <BrandProfileIcon
                        id={profile.id}
                        className='shrink-0 text-xl text-zinc-400'
                      />
                      <span className='min-w-0'>
                        <span className='block text-sm font-bold text-white'>
                          {profile.label}
                        </span>
                        <span className='block truncate text-sm text-zinc-400'>
                          {profile.handle}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className='text-center'>
              <h2 className='mb-4 text-2xl font-bold text-white'>
                Ready to see your own progress?
              </h2>
              <p className='mb-8 text-zinc-400'>
                Join {players} guitarists who log their practice on Riff Quest.
              </p>
              <div className='flex flex-col items-center'>
                <Button
                  asChild
                  size='xl'
                  className='border-b-zinc-400 bg-white px-10 font-bold text-black hover:bg-zinc-100'>
                  <Link href='/signup'>Start for free</Link>
                </Button>
                <span className='mt-3 text-xs font-medium text-zinc-500'>
                  Free forever, no paywalls
                </span>
              </div>
            </section>
          </div>
        </div>

        {!isLogged && <Footer />}
      </div>
    </>
  );
};

AboutPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <AppLayout pageId='about' isPublic={true}>
      {page}
    </AppLayout>
  );
};

export default AboutPage;
