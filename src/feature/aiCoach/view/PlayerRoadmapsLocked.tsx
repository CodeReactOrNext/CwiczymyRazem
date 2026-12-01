import { useQuery } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import { BMC_URL } from "feature/roadmap/data/roadmap.data";
import { useAccountEmail } from "feature/supporterPanel/hooks/useAccountEmail";
import { fetchRoadmapTeaser } from "feature/supporterPanel/services/roadmapTeaser.service";
import type { RoadmapTeaserItem } from "feature/supporterPanel/types/userRoadmaps.types";
import { useTranslation } from "hooks/useTranslation";
import { Interpolate } from "lib/i18n/Interpolate";
import { Heart, Play } from "lucide-react";
import posthog from "posthog-js";
import type { ReactNode } from "react";
import { useEffect } from "react";

import { RoadmapCover } from "./RoadmapCard/RoadmapCover";
import type { RoadStepState } from "./RoadmapCard/RoadmapSummaryCard";

/** How many of the board's roadmaps are named; the rest are a number. */
const SHOWN = 3;

/** A road nobody has walked yet, for the cover: the steps spread over the phases. */
const untouchedRoad = (item: RoadmapTeaserItem): RoadStepState[][] => {
  const phases = Math.max(1, item.phaseCount);
  const perPhase = Math.max(1, Math.round(item.stepCount / phases));
  return Array.from({ length: phases }, () =>
    Array.from({ length: perPhase }, (): RoadStepState => "todo"),
  );
};

/** A small picture with a name and one line under it — the panel's only row. */
const Row = ({
  picture,
  title,
  note,
}: {
  picture: ReactNode;
  title: string;
  note: string;
}) => (
  <li className='flex items-center gap-4'>
    <span className='relative flex h-12 w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-950/60'>
      {picture}
    </span>
    <span className='min-w-0'>
      <span className='block text-sm font-semibold leading-snug text-zinc-100'>
        {title}
      </span>
      <span className='mt-0.5 block text-xs text-zinc-500'>{note}</span>
    </span>
  </li>
);

const TAB_STRINGS = [9, 15, 21, 27, 33, 39];
const TAB_NOTES = [
  { x: 16, y: 21, fret: "7" },
  { x: 36, y: 15, fret: "8" },
  { x: 56, y: 15, fret: "10" },
];

/** Six strings and three notes: what an exercise looks like in the app. */
const TabPicture = () => (
  <svg viewBox='0 0 72 48' aria-hidden className='h-full w-full'>
    {TAB_STRINGS.map((y) => (
      <line
        key={y}
        x1='5'
        x2='67'
        y1={y}
        y2={y}
        strokeWidth='1'
        className='stroke-zinc-700'
      />
    ))}
    {TAB_NOTES.map((note) => (
      <g key={note.x}>
        <rect
          x={note.x - 6}
          y={note.y - 5}
          width='12'
          height='10'
          className='fill-zinc-950'
        />
        <text
          x={note.x}
          y={note.y + 3}
          textAnchor='middle'
          fontSize='9'
          fontWeight='600'
          className='fill-zinc-100'>
          {note.fret}
        </text>
      </g>
    ))}
  </svg>
);

/** Three answers, one of them right. */
const QuizPicture = () => (
  <span aria-hidden className='flex gap-1'>
    <span className='h-4 w-4 rounded bg-zinc-700' />
    <span className='h-4 w-4 rounded bg-emerald-500' />
    <span className='h-4 w-4 rounded bg-zinc-700' />
  </span>
);

/**
 * What a player without the badge sees at the top of Roadmaps: one panel that
 * says whose this is, why — the supporters keep the rest of the app free, and
 * this is the thank-you — and shows the two things it opens: the roadmaps other
 * players built (real ones, by name) and a roadmap of their own, built with
 * their AI assistant out of exercises, YouTube lessons and quizzes.
 */
export const PlayerRoadmapsLocked = () => {
  const { t } = useTranslation("ai_coach");
  const email = useAccountEmail();
  const { data } = useQuery({
    queryKey: ["roadmap-teaser"],
    queryFn: fetchRoadmapTeaser,
    staleTime: 10 * 60 * 1000,
  });

  // The top of the funnel: how many players meet the panel at all, against
  // how many of them go on to the support page.
  useEffect(() => {
    posthog.capture("roadmap_locked_seen");
  }, []);

  const shown = data?.roadmaps.slice(0, SHOWN) ?? [];
  const rest = (data?.total ?? 0) - shown.length;

  return (
    <section className='grid grid-cols-1 gap-10 rounded-lg bg-zinc-900 p-6 sm:p-8 md:grid-cols-2 xl:grid-cols-[1.15fr_1fr_1fr] xl:gap-12 xl:p-10'>
      <div className='flex flex-col items-start gap-3 md:col-span-2 xl:col-span-1'>
        <span className='flex items-center gap-2 text-sm font-semibold text-amber-400'>
          <Heart size={14} fill='currentColor' aria-hidden />
          {t("locked.eyebrow")}
        </span>
        <h2 className='text-2xl font-bold leading-tight tracking-tight text-zinc-100 [text-wrap:balance] sm:text-3xl'>
          {t("locked.title")}
        </h2>
        <p className='max-w-sm text-base leading-relaxed text-zinc-400'>
          {t("locked.reason")}
        </p>
        <Button asChild size='xl' className='mt-3 w-full sm:w-auto'>
          <a
            href={BMC_URL}
            target='_blank'
            rel='noreferrer'
            onClick={() => posthog.capture("roadmap_locked_support_click")}>
            <Heart fill='currentColor' />
            {t("locked.support")}
          </a>
        </Button>
        <p className='text-sm text-zinc-500'>{t("locked.once")}</p>
        {/* A donation finds the account by its email, so this one line stays. */}
        <p className='max-w-sm text-xs leading-relaxed text-zinc-500'>
          {email ? (
            <Interpolate
              text={t("locked.email_known")}
              values={{
                email: (
                  <span className='font-semibold text-zinc-300'>{email}</span>
                ),
              }}
            />
          ) : (
            t("locked.email")
          )}
        </p>
      </div>

      {data && shown.length > 0 && (
        <div className='flex min-w-0 flex-col gap-4'>
          <h3 className='text-base font-bold leading-snug text-zinc-100'>
            {t("locked.players_title", { count: data.total })}
          </h3>
          <ul className='flex flex-col gap-4'>
            {shown.map((item, index) => (
              <Row
                key={`${item.goal}-${index}`}
                picture={
                  <RoadmapCover
                    seed={item.goal}
                    road={untouchedRoad(item)}
                    level={item.level}
                  />
                }
                title={item.goal}
                note={t("locked.steps", { count: item.stepCount })}
              />
            ))}
          </ul>
          {rest > 0 && (
            <p className='text-sm text-zinc-500'>
              {t("locked.more", { count: rest })}
            </p>
          )}
        </div>
      )}

      <div className='flex min-w-0 flex-col gap-4'>
        <h3 className='text-base font-bold leading-snug text-zinc-100'>
          {t("locked.own_title")}
        </h3>
        <p className='self-start rounded-lg bg-zinc-800 px-3.5 py-2 text-sm leading-snug text-zinc-300'>
          {t("locked.ask")}
        </p>
        <ul className='flex flex-col gap-4'>
          <Row
            picture={<TabPicture />}
            title={t("locked.exercises")}
            note={t("locked.exercises_sub")}
          />
          <Row
            picture={
              <span
                aria-hidden
                className='flex h-6 w-6 items-center justify-center rounded-full bg-white text-zinc-950'>
                <Play size={10} fill='currentColor' strokeWidth={0} />
              </span>
            }
            title={t("locked.videos")}
            note={t("locked.videos_sub")}
          />
          <Row
            picture={<QuizPicture />}
            title={t("locked.quizzes")}
            note={t("locked.quizzes_sub")}
          />
        </ul>
      </div>
    </section>
  );
};
