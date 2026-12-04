import { Chip } from "assets/components/ui/chip";
import { cn } from "assets/lib/utils";
import { defaultPlans } from "feature/exercisePlan/data/plansAgregat";
import { useTranslation } from "hooks/useTranslation";
import { Check, Clock, Star } from "lucide-react";
import { convertMsToHM } from "utils/converter";

import type { ReportListInterfaceWithTimeSumary } from "../../activityLog.types";

/** The hover card can't scroll (it ignores the pointer), so it lists this many and counts the rest. */
const TOOLTIP_MAX_ROWS = 4;

/** A run shorter than half a minute rounds to "0 min", which reads as "didn't play". */
const formatTime = (ms: number) =>
  ms > 0 && Math.round(ms / 60000) === 0 ? "<1 min" : convertMsToHM(ms);

const SPLIT = [
  { key: "techniqueTime", label: "common:calendar.technique", color: "bg-cyan-500" },
  { key: "theoryTime", label: "common:calendar.theory", color: "bg-purple-500" },
  { key: "hearingTime", label: "common:calendar.hearing", color: "bg-amber-500" },
  { key: "creativityTime", label: "common:calendar.creativity", color: "bg-emerald-500" },
] as const;

const ExerciseShortInfo = ({
  date,
  report,
  isModal = false,
  className,
}: {
  date: Date;
  report: ReportListInterfaceWithTimeSumary;
  isModal?: boolean;
  className?: string;
}) => {
  const { t, i18n } = useTranslation(["common", "exercises"]);

  // The hover card is a white tooltip; the day dialog stays a dark surface.
  const tone = isModal
    ? {
        text: "text-zinc-100",
        muted: "text-zinc-400",
        well: "bg-zinc-800/60",
        track: "bg-white/5",
        star: "fill-amber-400 text-amber-400",
        points: "text-amber-400",
        clock: "text-cyan-400",
        plan: "",
        planText: "text-cyan-300",
      }
    : {
        text: "",
        muted: "text-black/60",
        well: "bg-black/5",
        track: "bg-black/5",
        star: "fill-amber-400 text-amber-500",
        points: "text-amber-700",
        clock: "text-cyan-600",
        plan: "bg-cyan-500/10 text-cyan-700",
        planText: "text-cyan-700",
      };

  const planLang = i18n.language === "pl" ? "pl" : "en";
  const planTitle = (planId?: string) => {
    const plan = planId ? defaultPlans.find((p) => p.id === planId) : null;
    if (!plan) return null;
    return typeof plan.title === "string" ? plan.title : plan.title[planLang];
  };

  const displayTitle = planTitle(report.planId) ?? report.exceriseTitle;

  const activities = report.activities ?? [];
  const shown = isModal ? activities : activities.slice(0, TOOLTIP_MAX_ROWS);
  const hiddenCount = activities.length - shown.length;

  const split = report.timeSumary
    ? SPLIT.map((s) => ({ ...s, time: report.timeSumary[s.key] })).filter((s) => s.time > 0)
    : [];
  const splitTotal = split.reduce((sum, s) => sum + s.time, 0);

  return (
    <div className={cn("z-40 flex flex-col gap-5", isModal ? "w-full" : "w-[320px]", className)}>
      <div className='flex items-end justify-between gap-4'>
        <div>
          <p className={cn("text-xs font-semibold", tone.muted)}>
            {date.toLocaleDateString(i18n.language, { weekday: "long" })}
          </p>
          <p className={cn("mt-0.5 text-lg font-extrabold", tone.text)}>
            {date.toLocaleDateString(i18n.language, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>
        <div className='flex items-center gap-4'>
          <span className={cn("flex items-center gap-1.5 text-xl font-extrabold", tone.text)}>
            <Star className={tone.star} size={18} />
            {report.points}
          </span>
          <span className={cn("flex items-center gap-1.5 text-xl font-extrabold", tone.text)}>
            <Clock className={tone.clock} size={18} strokeWidth={2.5} />
            {formatTime(report.totalTime)}
          </span>
        </div>
      </div>

      {shown.length > 0 ? (
        <div className='flex flex-col gap-1'>
          {shown.map((activity, index) => {
            const activityPlan = planTitle(activity.planId);
            return (
              <div key={index} className='flex items-center gap-2.5 py-1'>
                <span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500'>
                  <Check className='text-white' size={12} strokeWidth={3.5} />
                </span>
                <span className={cn("min-w-0 flex-1 truncate text-[13px] font-semibold", tone.text)}>
                  {activityPlan ?? activity.title}
                </span>
                {activityPlan && (
                  <Chip color='cyan' size='sm' className={cn("shrink-0", tone.plan)}>
                    Plan
                  </Chip>
                )}
                <span className={cn("w-8 shrink-0 text-right text-xs font-bold tabular-nums", tone.points)}>
                  +{activity.points}
                </span>
                <span className={cn("w-12 shrink-0 text-right text-xs font-semibold tabular-nums", tone.muted)}>
                  {formatTime(activity.time)}
                </span>
              </div>
            );
          })}
          {hiddenCount > 0 && (
            <span className={cn("pl-[30px] text-xs font-semibold", tone.muted)}>
              {t("common:calendar.more", { count: hiddenCount }) as string}
            </span>
          )}
        </div>
      ) : displayTitle ? (
        <div className={cn("rounded-lg px-4 py-4 text-center", tone.well)}>
          <p className={cn("text-[15px] font-semibold", tone.text)}>{displayTitle}</p>
          {report.planId && planTitle(report.planId) && (
            <span className={cn("mt-2 inline-block rounded-full bg-cyan-500/10 px-2.5 py-1 text-xs font-bold", tone.planText)}>
              Plan
            </span>
          )}
        </div>
      ) : null}

      {splitTotal > 0 && (
        <div className='flex flex-col gap-2.5'>
          <div className={cn("flex h-3 gap-0.5 overflow-hidden rounded-full", tone.track)}>
            {split.map((s) => (
              <div
                key={s.key}
                className={cn("relative h-full", s.color)}
                style={{ width: `${(s.time / splitTotal) * 100}%` }}>
                <div
                  aria-hidden
                  className='light-hide absolute inset-x-1.5 top-[3px] h-[3px] rounded-full bg-white/30'
                />
              </div>
            ))}
          </div>
          <div className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold", tone.muted)}>
            {split.map((s) => (
              <span key={s.key} className='flex items-center gap-1.5'>
                <span className={cn("size-2 rounded-full", s.color)} />
                {t(s.label) as string}
                <span className={tone.text}>{formatTime(s.time)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ExerciseShortInfo;
