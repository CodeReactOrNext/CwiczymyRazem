import { Button } from "assets/components/ui/button";
import { Calendar } from "assets/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { addDays } from "date-fns";
import { firebaseUpdateStreakHolidays } from "feature/settings/services/settings.service";
import {
  selectCurrentUserStats,
  setStreakHolidays,
} from "feature/user/store/userSlice";
import { useTranslation } from "hooks/useTranslation";
import { useDateFnsLocale, useIntlWordLocale } from "lib/i18n/dateLocale";
import { TreePalm } from "lucide-react";
import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";
import { getLocalDayKey } from "utils/gameLogic/localDay";
import {
  addHoliday,
  cancelHoliday,
  dayKeyToLocalDate,
  getCurrentHoliday,
  getHolidayLength,
  getHolidayReturnDay,
  getStreakHolidays,
  HOLIDAY_DAYS_PER_YEAR,
  HOLIDAY_MAX_DAYS,
  isHolidayDate,
  type StreakHoliday,
  validateHoliday,
} from "utils/gameLogic/streakHolidays";

// Selected days read green, like every other "on" state in the app.
const CALENDAR_CLASSES = {
  range_start: "bg-emerald-500/25 font-semibold text-emerald-100",
  range_end: "bg-emerald-500/25 font-semibold text-emerald-100",
  range_middle: "bg-emerald-500/15 text-emerald-100",
};

/**
 * Settings → Profile → Streak: plan days away without a guitar. Days inside a
 * holiday carry the streak without adding to it (see streakHolidays). Only the
 * holiday under way or ahead is shown; past ones stay stored and keep carrying
 * the streak they bridged.
 */
export const StreakHolidaySettings = () => {
  const { t } = useTranslation("settings");
  const dispatch = useAppDispatch();
  const dateLocale = useDateFnsLocale();
  const wordLocale = useIntlWordLocale();
  const stats = useAppSelector(selectCurrentUserStats);
  const holidays = useMemo(() => getStreakHolidays(stats), [stats]);
  const todayKey = getLocalDayKey(new Date());
  const current = getCurrentHoliday(holidays, todayKey);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<DateRange | undefined>();
  const [saving, setSaving] = useState(false);

  const formatDay = (dayKey: string) =>
    dayKeyToLocalDate(dayKey).toLocaleDateString(wordLocale, {
      month: "short",
      day: "numeric",
    });

  const save = async (next: StreakHoliday[]) => {
    setSaving(true);
    dispatch(setStreakHolidays(next));
    try {
      await firebaseUpdateStreakHolidays(next);
      return true;
    } catch {
      dispatch(setStreakHolidays(holidays));
      toast.error(t("streak.error"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const picked: StreakHoliday | null = range?.from
    ? {
        from: getLocalDayKey(range.from),
        to: getLocalDayKey(range.to ?? range.from),
      }
    : null;
  const error = picked ? validateHoliday(holidays, picked, todayKey) : null;

  const today = dayKeyToLocalDate(todayKey);
  // The first click picks a one-day range; from there, days past the limit are
  // greyed out so the longest holiday is visible before it is refused.
  const disabled = [
    { before: today },
    (date: Date) => isHolidayDate(date, holidays),
    ...(range?.from && picked && picked.from === picked.to
      ? [{ after: addDays(range.from, HOLIDAY_MAX_DAYS - 1) }]
      : []),
  ];

  const openDialog = () => {
    setRange(undefined);
    setOpen(true);
  };

  const confirm = async () => {
    if (!picked || error) return;
    if (await save(addHoliday(holidays, picked))) setOpen(false);
  };

  const started = current ? current.from <= todayKey : false;

  return (
    <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-zinc-900/40 px-4 py-3'>
      <div className='min-w-0 flex-1 basis-60'>
        <p className='text-sm font-semibold text-zinc-200'>
          {t("streak.holiday.label")}
        </p>
        <p className='mt-1 text-sm text-zinc-400'>
          {current
            ? t(started ? "streak.holiday.active" : "streak.holiday.upcoming", {
                from: formatDay(current.from),
                to: formatDay(current.to),
                back: formatDay(getHolidayReturnDay(current)),
              })
            : t("streak.holiday.description", { count: HOLIDAY_MAX_DAYS })}
        </p>
      </div>
      {current ? (
        <Button
          variant='ghost'
          loading={saving}
          onClick={() => save(cancelHoliday(holidays, todayKey))}>
          {t(started ? "streak.holiday.end" : "streak.holiday.cancel")}
        </Button>
      ) : (
        <Button onClick={openDialog}>
          <TreePalm />
          {t("streak.holiday.plan")}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{t("streak.holiday.dialog_title")}</DialogTitle>
            <DialogDescription>
              {t("streak.holiday.dialog_description", {
                count: HOLIDAY_MAX_DAYS,
              })}
            </DialogDescription>
          </DialogHeader>

          <Calendar
            mode='range'
            selected={range}
            onSelect={setRange}
            disabled={disabled}
            startMonth={today}
            locale={dateLocale}
            classNames={CALENDAR_CLASSES}
          />

          <div className='flex min-h-11 items-center justify-between gap-4 rounded-lg bg-zinc-900/40 px-4 py-2 text-sm'>
            {picked ? (
              <>
                <span className='text-zinc-200'>
                  {picked.from === picked.to
                    ? formatDay(picked.from)
                    : `${formatDay(picked.from)} – ${formatDay(picked.to)}`}
                </span>
                <span className={error ? "text-amber-400" : "text-zinc-400"}>
                  {error
                    ? t(`streak.holiday.errors.${error}`, {
                        count:
                          error === "year_cap"
                            ? HOLIDAY_DAYS_PER_YEAR
                            : HOLIDAY_MAX_DAYS,
                      })
                    : t("streak.holiday.days", {
                        count: getHolidayLength(picked),
                      })}
                </span>
              </>
            ) : (
              <span className='text-zinc-400'>{t("streak.holiday.pick")}</span>
            )}
          </div>

          <DialogFooter>
            <Button
              onClick={confirm}
              loading={saving}
              disabled={!picked || !!error}>
              {t("streak.holiday.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
