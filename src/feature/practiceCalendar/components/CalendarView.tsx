import { Button, buttonVariants } from "assets/components/ui/button";
import { Skeleton } from "assets/components/ui/skeleton";
import { cn } from "assets/lib/utils";
import { EmptyState } from "components/EmptyState/EmptyState";
import MainContainer from "components/MainContainer";
import { PAGE_CONTENT, PAGE_GUTTER, PageShell } from "components/PageShell/PageShell";
import { PageTabs } from "components/PageTabs/PageTabs";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import { LIBRARY_HERO_CLASS, LIBRARY_TABS } from "constants/navTabs";
import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { defaultPlans } from "feature/exercisePlan/data/plansAgregat";
import { useUserExercisePlans } from "feature/exercisePlan/hooks/useExercisePlans";
import { useLocalizePlan } from "feature/exercisePlan/hooks/useLocalizedExercises";
import type { ExercisePlan } from "feature/exercisePlan/types/exercise.types";
import { PracticeSession } from "feature/exercisePlan/views/PracticeSession/PracticeSession";
import { useSessionEntryGate } from "feature/sessionEntry/useSessionEntryGate";
import { selectUserAuth } from "feature/user/store/userSlice";
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Plus,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import posthog from "posthog-js";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useAppSelector } from "store/hooks";

import { useCalendar } from "../hooks/useCalendar";
import { useCalendarDisplay } from "../hooks/useCalendarDisplay";
import { usePlannerSources } from "../hooks/usePlannerSources";
import type { CalendarItem, PracticeArea } from "../types/calendar.types";
import {
  addDays,
  startOfWeek,
  toDateKey,
  weekDates,
} from "../utils/calendarDates";
import { buildDayPlan, isItemDone } from "../utils/calendarItems";
import { linkedSiblings } from "../utils/linkedDays";
import { AddItemDialog } from "./AddItemDialog";
import type { DayEntry } from "./DayColumn";
import { DayColumn } from "./DayColumn";
import { DayStrip } from "./DayStrip";
import { ItemLengthDialog } from "./ItemLengthDialog";
import { RepeatDayDialog } from "./RepeatDayDialog";
import { WeekOverview } from "./WeekOverview";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const EXERCISES_BY_ID = new Map(
  exercisesAgregat.map((exercise) => [exercise.id, exercise]),
);

interface ActiveSession {
  date: string;
  plan: ExercisePlan;
  itemIds: string[];
}

/**
 * The practice calendar: a week of days, each holding what to play and for
 * how long, and an auto-planner that lays out the coming days from the
 * player's songs, goals and roadmaps at their level. A day plays in place as
 * one session (like Rotation) and comes back here after the report.
 */
export const CalendarView = () => {
  const router = useRouter();
  const uid = useAppSelector(selectUserAuth);
  const { formatDate, t } = useCalendarDisplay();
  const calendar = useCalendar(uid);
  const sources = usePlannerSources(uid);
  const localizePlan = useLocalizePlan();
  // The player's routines are read only once a routine sits on the calendar.
  const hasPlanSlots = useMemo(
    () =>
      Object.values(calendar.days).some((items) =>
        items.some((item) => item.kind === "plan"),
      ),
    [calendar.days],
  );
  const ownPlans = useUserExercisePlans(hasPlanSlots ? uid : null);
  const plansById = useMemo(
    () =>
      new Map(
        [...defaultPlans, ...(ownPlans.data ?? [])].map((plan) => [
          plan.id,
          localizePlan(plan),
        ]),
      ),
    [ownPlans.data, localizePlan],
  );

  const [today] = useState(() => toDateKey(new Date()));
  // `?week=` comes back from the auto-planner, on the first day it filled.
  const [weekAnchor, setWeekAnchor] = useState(() => {
    const week = router.query.week;
    return typeof week === "string" && DATE_KEY.test(week) ? week : today;
  });
  const [dialog, setDialog] = useState<{ date: string } | null>(null);
  const [repeating, setRepeating] = useState<string | null>(null);
  const [resizing, setResizing] = useState<{
    date: string;
    itemId: string;
  } | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    posthog.capture("calendar_viewed");
  }, []);

  const dates = useMemo(() => weekDates(weekAnchor), [weekAnchor]);
  const currentMonday = startOfWeek(today);
  const shownMonday = dates[0];

  const week = useMemo(() => {
    const byDate: Record<string, DayEntry[]> = {};
    const minutesByArea: Record<PracticeArea, number> = {
      technique: 0,
      songs: 0,
      theory: 0,
      hearing: 0,
      creativity: 0,
    };
    let planned = 0;
    let played = 0;
    let activeDays = 0;
    dates.forEach((date) => {
      const entries = (calendar.days[date] ?? []).map((item) => ({
        item,
        done: isItemDone(item, date, sources.practicedStamps),
      }));
      byDate[date] = entries;
      if (entries.length > 0) activeDays += 1;
      entries.forEach(({ item, done }) => {
        planned += item.minutes;
        minutesByArea[item.area] += item.minutes;
        if (done) played += item.minutes;
      });
    });
    return { byDate, minutesByArea, planned, played, activeDays };
  }, [dates, calendar.days, sources.practicedStamps]);

  // The day open on a phone: the picked one while it is in the shown week,
  // else today, else the week's first day with something on it.
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const selectedDate =
    pickedDate && dates.includes(pickedDate)
      ? pickedDate
      : dates.includes(today)
        ? today
        : (dates.find((date) => (calendar.days[date] ?? []).length > 0) ??
          dates[0]);

  const rangeLabel = `${formatDate(dates[0], { day: "numeric", month: "short" })} – ${formatDate(dates[6], { day: "numeric", month: "short", year: "numeric" })}`;
  const weekLabel =
    shownMonday === currentMonday
      ? t("week.this_week")
      : shownMonday === addDays(currentMonday, 7)
        ? t("week.next_week")
        : shownMonday === addDays(currentMonday, -7)
          ? t("week.last_week")
          : null;

  const planHref =
    shownMonday > currentMonday
      ? "/calendar/plan?range=next_week"
      : "/calendar/plan";

  const fail = () => toast.error(t("toast.error"));

  const startSession = (date: string, items: CalendarItem[]) => {
    const plan = buildDayPlan(
      date,
      items,
      EXERCISES_BY_ID,
      sources.gpSongIds,
      plansById,
    );
    if (!plan) {
      toast.error(t("toast.nothing_to_play"));
      return false;
    }
    setSession({ date, plan, itemIds: items.map((item) => item.id) });
    return true;
  };

  const playDay = (date: string) => {
    const open = week.byDate[date]
      .filter((entry) => !entry.done)
      .map((entry) => entry.item);
    if (!startSession(date, open)) return;
    posthog.capture("calendar_day_started", {
      items: open.length,
      is_today: date === today,
    });
  };

  /** Just one slot — played again even when it is already ticked off. */
  const playItem = (date: string, itemId: string) => {
    const entry = week.byDate[date].find((e) => e.item.id === itemId);
    if (!entry || !startSession(date, [entry.item])) return;
    posthog.capture("calendar_item_started", {
      kind: entry.item.kind,
      was_done: entry.done,
      is_today: date === today,
    });
  };

  const clearWeek = async () => {
    const before = Object.fromEntries(
      dates.map((date) => [date, calendar.days[date] ?? []]),
    );
    const linksBefore = calendar.links;
    try {
      await calendar.clearDays(dates, false);
      toast(t("toast.cleared"), {
        action: {
          label: t("toast.undo"),
          onClick: () => void calendar.restore(before, linksBefore),
        },
      });
    } catch {
      fail();
    }
  };

  const removeItem = async (date: string, itemId: string) => {
    const before = calendar.days[date] ?? [];
    try {
      await calendar.removeItem(date, itemId);
      toast(t("toast.removed"), {
        action: {
          label: t("toast.undo"),
          onClick: () => void calendar.setDays({ [date]: before }),
        },
      });
    } catch {
      fail();
    }
  };

  const repeatDay = async (
    source: string,
    targets: string[],
    link: boolean,
  ) => {
    setRepeating(null);
    const before = Object.fromEntries(
      [source, ...targets, ...linkedSiblings(calendar.links, source)].map(
        (date) => [date, calendar.days[date] ?? []],
      ),
    );
    const linksBefore = calendar.links;
    try {
      await calendar.duplicateDay(source, targets, link);
      posthog.capture("calendar_day_repeated", {
        days: targets.length,
        linked: link,
      });
      toast(
        link
          ? t("toast.linked", { count: targets.length })
          : t("toast.copied", { count: targets.length }),
        {
          action: {
            label: t("toast.undo"),
            onClick: () => void calendar.restore(before, linksBefore),
          },
        },
      );
    } catch {
      fail();
    }
  };

  const unlinkDay = (date: string) => {
    setRepeating(null);
    void calendar
      .unlinkDay(date)
      .then(() => toast(t("toast.unlinked")))
      .catch(fail);
  };

  const resizingItem = resizing
    ? (calendar.days[resizing.date] ?? []).find(
        (item) => item.id === resizing.itemId,
      )
    : undefined;

  const sessionOpen = useSessionEntryGate(!!session);

  if (session && sessionOpen) {
    return (
      <MainContainer>
        <PracticeSession
          plan={session.plan}
          onClose={() => setSession(null)}
          onFinish={() => {
            setIsFinishing(true);
            void calendar
              .markDone(session.date, session.itemIds)
              .catch(() => undefined);
            router.push("/report?returnTo=/calendar");
          }}
          isFinishing={isFinishing}
        />
      </MainContainer>
    );
  }

  const renderDay = (date: string) => (
    <DayColumn
      key={date}
      date={date}
      entries={week.byDate[date]}
      isToday={date === today}
      isPast={date < today}
      weekDates={dates}
      linkedCount={linkedSiblings(calendar.links, date).length}
      onAdd={() => setDialog({ date })}
      onRepeat={() => setRepeating(date)}
      onPlay={() => playDay(date)}
      onPlayItem={(itemId) => playItem(date, itemId)}
      onToggleDone={(itemId) =>
        void calendar.toggleDone(date, itemId).catch(fail)
      }
      onChangeLength={(itemId) => setResizing({ date, itemId })}
      onMove={(itemId, to) =>
        void calendar.moveItem(date, to, itemId).catch(fail)
      }
      onRemove={(itemId) => void removeItem(date, itemId)}
    />
  );

  const weekIsEmpty = !calendar.isLoading && week.planned === 0;

  return (
    <PageShell>
      <HeroBanner
        title={t("page.title")}
        subtitle={t("page.subtitle")}
        eyebrow={t("page.eyebrow")}
        eyebrowClassName='text-cyan-400/80'
        className={LIBRARY_HERO_CLASS}
        backgroundContent={<HeroPattern />}
      />

      <div className={cn(PAGE_GUTTER, "pt-6")}>
        <PageTabs
          tabs={LIBRARY_TABS}
          activeHref='/calendar'
          ariaLabel='Library sections'
        />
      </div>

      <div className={cn("space-y-8", PAGE_CONTENT)}>
        <div className='flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between'>
          <div className='flex items-center gap-4'>
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                onClick={() => setWeekAnchor(addDays(shownMonday, -7))}
                aria-label={t("week.previous")}
                className={buttonVariants({ variant: "ghost", size: "icon" })}>
                <ChevronLeft />
              </button>
              <button
                type='button'
                onClick={() => setWeekAnchor(today)}
                disabled={shownMonday === currentMonday}
                className={buttonVariants({ variant: "ghost" })}>
                {t("week.today")}
              </button>
              <button
                type='button'
                onClick={() => setWeekAnchor(addDays(shownMonday, 7))}
                aria-label={t("week.next")}
                className={buttonVariants({ variant: "ghost", size: "icon" })}>
                <ChevronRight />
              </button>
            </div>
            <div>
              <h2 className='text-base font-semibold text-zinc-100'>
                {rangeLabel}
              </h2>
              {weekLabel && (
                <p className='mt-0.5 text-xs text-zinc-400'>{weekLabel}</p>
              )}
            </div>
          </div>

          <div className='flex gap-2'>
            {week.planned > 0 && (
              <Button
                variant='secondary'
                size='icon'
                onClick={clearWeek}
                aria-label={t("week.clear")}
                className='shrink-0 text-zinc-300'>
                <Eraser />
              </Button>
            )}
            <Button
              variant='secondary'
              onClick={() => setDialog({ date: selectedDate })}
              className='flex-1 sm:flex-none'>
              <Plus />
              {t("actions.add")}
            </Button>
            <Button asChild className='flex-1 sm:flex-none'>
              <Link href={planHref}>
                <Sparkles />
                {t("actions.autoplan")}
              </Link>
            </Button>
          </div>
        </div>

        {calendar.isLoading ? (
          <Skeleton variant='block' className='h-[120px]' aria-busy />
        ) : weekIsEmpty ? (
          // An empty week: Kostek nudges towards the plan.
          <EmptyState
            mood='nudge'
            size='compact'
            title={t("empty.title")}
            description={t("empty.body")}
            action={
              <Button asChild size='lg'>
                <Link href={planHref}>
                  <Sparkles />
                  {t("empty.cta")}
                </Link>
              </Button>
            }
          />
        ) : (
          <WeekOverview
            planned={week.planned}
            played={week.played}
            activeDays={week.activeDays}
            minutesByArea={week.minutesByArea}
          />
        )}

        {calendar.isLoading ? (
          <div className='grid gap-3 lg:grid-cols-7'>
            {dates.map((date) => (
              <Skeleton
                key={date}
                variant='block'
                className={cn(
                  "h-40 lg:h-[22rem]",
                  date !== dates[0] && "hidden lg:block",
                )}
              />
            ))}
          </div>
        ) : (
          <>
            {/* Phone: a strip of days and the picked one under it. */}
            <div className='space-y-3 lg:hidden'>
              <DayStrip
                dates={dates}
                byDate={week.byDate}
                selected={selectedDate}
                today={today}
                onSelect={setPickedDate}
              />
              {renderDay(selectedDate)}
            </div>
            <div className='hidden gap-3 lg:grid lg:grid-cols-7'>
              {dates.map(renderDay)}
            </div>
          </>
        )}
      </div>

      {dialog && (
        <AddItemDialog
          dateLabel={formatDate(dialog.date, {
            weekday: "long",
            day: "numeric",
            month: "short",
          })}
          uid={uid}
          sources={sources}
          onAdd={(item) => calendar.addItem(dialog.date, item)}
          onClose={() => setDialog(null)}
        />
      )}

      {repeating && (
        <RepeatDayDialog
          source={repeating}
          today={today}
          days={calendar.days}
          siblings={linkedSiblings(calendar.links, repeating)}
          onApply={(targets, link) => void repeatDay(repeating, targets, link)}
          onUnlink={() => unlinkDay(repeating)}
          onClose={() => setRepeating(null)}
        />
      )}

      {resizing && resizingItem && (
        <ItemLengthDialog
          item={resizingItem}
          onSave={(minutes) => {
            setResizing(null);
            void calendar
              .updateItem(resizing.date, resizing.itemId, { minutes })
              .catch(fail);
          }}
          onClose={() => setResizing(null)}
        />
      )}
    </PageShell>
  );
};
