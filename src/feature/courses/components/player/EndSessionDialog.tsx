import { useQueryClient } from "@tanstack/react-query";
import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { useActivityLog } from "components/ActivityLog/hooks/useActivityLog";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { selectCurrentUserStats, selectUserAuth, selectUserAvatar, updateTimerTime } from "feature/user/store/userSlice";
import { updateUserStats } from "feature/user/store/userSlice.asyncThunk";
import { updateQuestProgress } from "feature/user/store/userSlice.questActions";
import type { ReportFormikInterface } from "feature/user/view/ReportView/ReportView.types";
import { useTranslation } from "hooks/useTranslation";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAppDispatch, useAppSelector } from "store/hooks";
import type { DailyQuestTaskType } from "types/api.types";
import type { SkillsType } from "types/skillsTypes";
import { convertMsToHM } from "utils/converter";
import { getClientReportContext, hasRestDays } from "utils/gameLogic";

import { courseSessionsQueryKey } from "../../hooks/useCourseSessions";
import type { Course } from "../../types/course.types";
import type { CourseSessionLesson } from "../../utils/courseSession";
import { courseReportTitle } from "../../utils/courseSession";

const CATEGORIES: SkillsType[] = ["technique", "theory", "hearing", "creativity"];

const SKILL_TIME_QUEST: Record<SkillsType, DailyQuestTaskType> = {
  technique: "practice_technique_time",
  theory: "practice_theory_time",
  hearing: "practice_hearing_time",
  creativity: "practice_creativity_time",
};

const NO_EXTRA: Record<SkillsType, number> = { technique: 0, theory: 0, hearing: 0, creativity: 0 };

const minutesText = (minutes: number) => convertMsToHM(minutes * 60000);

interface EndSessionDialogProps {
  course: Course;
  /** What the session clock stopped at. */
  totalMs: number;
  /** The lessons the session covered, for the player's own log. */
  lessons: CourseSessionLesson[];
  /** "Keep practicing": the clock starts again. */
  onCancel: () => void;
  onLogged: () => void;
}

/**
 * The end of a course session, logged right here. One question: what was it?
 * The picked kind gets all the time. Splitting is there for those who want it:
 * minutes added to another kind come out of the picked one, so the total
 * never changes and there is nothing left to balance.
 */
export const EndSessionDialog = ({ course, totalMs, lessons, onCancel, onLogged }: EndSessionDialogProps) => {
  const { t } = useTranslation(["courses", "common"]);
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const userAuth = useAppSelector(selectUserAuth);
  const userAvatar = useAppSelector(selectUserAvatar);
  const restDays = useAppSelector((state) => hasRestDays(selectCurrentUserStats(state)));
  const { reportList } = useActivityLog(userAuth || "");

  const totalMinutes = Math.max(1, Math.round(totalMs / 60000));
  const [main, setMain] = useState<SkillsType>(course.category);
  const [isSplitting, setIsSplitting] = useState(false);
  // Minutes given to the other kinds; the picked one holds the rest.
  const [extra, setExtra] = useState(NO_EXTRA);
  const others = CATEGORIES.filter((category) => category !== main);

  const minutesOf = (category: SkillsType) =>
    category === main
      ? totalMinutes - others.reduce((sum, other) => sum + extra[other], 0)
      : extra[category];
  const rest = minutesOf(main);

  const pickMain = (category: SkillsType) => {
    setMain(category);
    // The new main kind holds the rest, not a share of its own.
    setExtra((current) => ({ ...current, [category]: 0 }));
  };

  const step = (category: SkillsType, delta: 1 | -1) =>
    setExtra((current) => {
      const next = current[category] + delta;
      if (next < 0 || (delta > 0 && rest <= 0)) return current;
      return { ...current, [category]: next };
    });

  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    const hoursAndMinutes = (category: SkillsType) => {
      const minutes = minutesOf(category);
      return { hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60) };
    };
    const inputData: ReportFormikInterface = {
      techniqueHours: hoursAndMinutes("technique").hours,
      techniqueMinutes: hoursAndMinutes("technique").minutes,
      theoryHours: hoursAndMinutes("theory").hours,
      theoryMinutes: hoursAndMinutes("theory").minutes,
      hearingHours: hoursAndMinutes("hearing").hours,
      hearingMinutes: hoursAndMinutes("hearing").minutes,
      creativityHours: hoursAndMinutes("creativity").hours,
      creativityMinutes: hoursAndMinutes("creativity").minutes,
      habbits: [],
      countBackDays: 0,
      reportTitle: courseReportTitle(course),
      // Which lessons it covered: filed by the server where only the player reads it.
      course: { title: course.title, source: course.source, lessons },
      avatarUrl: userAvatar ?? null,
      ...getClientReportContext(
        ((reportList as { date: Date | string }[] | undefined) ?? []).map((report) => report.date),
        restDays,
      ),
    };

    setIsSaving(true);
    try {
      await dispatch(updateUserStats({ inputData })).unwrap();
      dispatch(updateQuestProgress({ type: "practice_total_time", amount: totalMinutes }));
      dispatch(updateQuestProgress({ type: "long_session", amount: totalMinutes }));
      CATEGORIES.forEach((category) => {
        const minutes = minutesOf(category);
        if (minutes > 0) dispatch(updateQuestProgress({ type: SKILL_TIME_QUEST[category], amount: minutes }));
      });
      // The clock ran under the course's category; all of it is logged now.
      dispatch(updateTimerTime({ type: course.category, time: 0 }));
      void queryClient.invalidateQueries({ queryKey: courseSessionsQueryKey });
      toast.success(t("end.logged", { time: minutesText(totalMinutes) }));
      onLogged();
    } catch {
      toast.error(t("end.failed"));
      setIsSaving(false);
    }
  };

  const categoryName = (category: SkillsType) => t(`common:categories.${category}`);

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onCancel()}>
      <DialogContent className='gap-6 sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t("end.title", { time: minutesText(totalMinutes) })}</DialogTitle>
          <DialogDescription>{t("end.question")}</DialogDescription>
        </DialogHeader>

        <SegmentedControl<SkillsType>
          label={t("end.question")}
          options={CATEGORIES.map((category) => ({ value: category, label: categoryName(category) }))}
          selected={[main]}
          onSelect={pickMain}
        />

        {isSplitting ? (
          <ul className='space-y-1'>
            <li className='flex min-h-10 items-center justify-between gap-4'>
              <span className='text-sm font-medium text-zinc-100'>{categoryName(main)}</span>
              <span className='text-sm tabular-nums text-zinc-100'>{minutesText(rest)}</span>
            </li>
            {others.map((category) => (
              <li key={category} className='flex min-h-10 items-center justify-between gap-4'>
                <span className='text-sm text-zinc-300'>{categoryName(category)}</span>
                <span className='flex items-center gap-2'>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    onClick={() => step(category, -1)}
                    disabled={extra[category] === 0}
                    aria-label={t("end.less", { category: categoryName(category) })}>
                    <Minus />
                  </Button>
                  <span className='w-16 text-center text-sm tabular-nums text-zinc-100'>
                    {minutesText(extra[category])}
                  </span>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    onClick={() => step(category, 1)}
                    disabled={rest === 0}
                    aria-label={t("end.more", { category: categoryName(category) })}>
                    <Plus />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <button
            type='button'
            onClick={() => setIsSplitting(true)}
            className='self-start rounded text-sm text-zinc-400 underline-offset-4 transition-colors hover:text-zinc-200 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
            {t("end.split")}
          </button>
        )}

        <DialogFooter>
          <Button variant='ghost' onClick={onCancel} disabled={isSaving}>
            {t("end.keep_practicing")}
          </Button>
          <Button onClick={save} loading={isSaving}>
            {t("end.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
