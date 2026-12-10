import { PRESSABLE_KEY } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useActivityLog } from "components/ActivityLog/hooks/useActivityLog";
import { addDays, isSameDay, startOfWeek } from "date-fns";
import { ScoreBreakdownTooltip } from "feature/profile/components/ScoreBreakdownTooltip";
import { selectCurrentUserStats, selectUserAuth } from "feature/user/store/userSlice";
import { useRemoteSessionRefresh } from "hooks/useRemoteSessionRefresh";
import { useTranslation } from "hooks/useTranslation";
import { Coffee, Flame, TreePalm } from "lucide-react";
import Link from "next/link";
import { useAppSelector } from "store/hooks";
import { getReconciledStreak, getStreakRules } from "utils/gameLogic";
import { isHolidayDate } from "utils/gameLogic/streakHolidays";

export const StreakBox = () => {
  const { t } = useTranslation("nav");
  const userAuth = useAppSelector(selectUserAuth);
  const userStats = useAppSelector(selectCurrentUserStats);
  // The header stays mounted across navigation, so the log is fetched once.
  // Refetch whenever a new report bumps the session counter — here or on
  // another device — otherwise today stays unticked until a full page reload.
  // Both counters only grow, so their sum changes whenever either does.
  const localSessionCount = userStats?.sessionCount ?? 0;
  const remoteNonce = useRemoteSessionRefresh(userAuth, localSessionCount);
  const { reportList } = useActivityLog(
    userAuth || "",
    localSessionCount + remoteNonce
  );

  const lastReportDate = userStats?.lastReportDate || "";
  const actualDayWithoutBreak = userStats?.actualDayWithoutBreak || 0;

  // The stored counter can drift from the truth in either direction after a
  // timezone slip; the activity log (local time) is authoritative once loaded.
  const { restDays, holidays } = getStreakRules(userStats);
  const { didPracticeToday, dayWithoutBreak, restDayDates } = getReconciledStreak({
    actualDayWithoutBreak,
    lastReportDate,
    reportDates: (reportList ?? []).map(
      (report: { date: Date | string }) => report.date
    ),
    restDays,
    holidays,
  });

  return (
    <ScoreBreakdownTooltip streak={dayWithoutBreak} restDays={restDays}>
    <Link
      href='/practice-log'
      className={cn(
        PRESSABLE_KEY,
        "flex h-11 items-center gap-3 rounded-lg bg-zinc-800/40 px-3 transition-colors hover:bg-zinc-800/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      )}>
      <div className="flex items-center gap-1.5 shrink-0 px-1">
        <Flame size='1em' className={cn(
          "text-xl transition-all duration-slow",
          dayWithoutBreak > 0
            ? "text-orange-500"
            : "text-zinc-700 opacity-50"
        )} />
        {dayWithoutBreak > 0 && (
          <span className="text-sm font-black text-white">
            {dayWithoutBreak}
          </span>
        )}
      </div>

      <div className='flex items-center gap-1'>
        {t("weekday_letters").split(",").map((dayLabel, index) => {
          const today = new Date();
          const start = startOfWeek(today, { weekStartsOn: 1 });
          const dayDate = addDays(start, index);
          
          const hasReport = reportList?.some((report: { date: Date | string }) => 
            isSameDay(new Date(report.date), dayDate)
          );
          
          const isToday = isSameDay(dayDate, today);
          const isActive = hasReport || (isToday && didPracticeToday);
          // A missed day the streak was carried over — shown, not hidden, so
          // the player sees the rule at work on the strip they already read.
          const isRest =
            !isActive && restDayDates.some((rest) => isSameDay(rest, dayDate));
          // Planned holiday days show ahead of time too, so the strip says
          // the streak will wait before the player leaves.
          const isHoliday =
            !isActive && !isRest && isHolidayDate(dayDate, holidays);

          return (
            <div
              key={index}
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-[4px] text-xs font-bold transition-all duration-base",
                isActive
                  ? "bg-white text-zinc-900"
                  : isRest
                    ? "bg-zinc-700 text-zinc-200"
                    : isHoliday
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-800 text-zinc-300"
              )}
              title={
                isRest
                  ? t("streak_rest_day")
                  : isHoliday
                    ? t("streak_holiday")
                    : dayDate.toDateString()
              }
            >
              {isRest ? (
                <Coffee size={12} aria-label={t("streak_rest_day")} />
              ) : isHoliday ? (
                <TreePalm size={12} aria-label={t("streak_holiday")} />
              ) : (
                dayLabel
              )}
            </div>
          );
        })}
      </div>
    </Link>
    </ScoreBreakdownTooltip>
  );
};
