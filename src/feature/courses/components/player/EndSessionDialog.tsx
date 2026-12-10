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
import { Slider } from "assets/components/ui/slider";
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
import { getClientReportContext, getStreakRules } from "utils/gameLogic";

import { courseSessionsQueryKey } from "../../hooks/useCourseSessions";
import type { Course } from "../../types/course.types";
import { COURSE_CATEGORIES as CATEGORIES, courseCategories, splitMinutes } from "../../utils/courseCategories";
import type { CourseSessionLesson } from "../../utils/courseSession";
import { courseReportTitle } from "../../utils/courseSession";

const SKILL_TIME_QUEST: Record<SkillsType, DailyQuestTaskType> = {
  technique: "practice_technique_time",
  theory: "practice_theory_time",
  hearing: "practice_hearing_time",
  creativity: "practice_creativity_time",
};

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
 * never changes and there is nothing left to balance. A course about several
 * kinds opens already split between them, in equal parts; a course about
 * exactly two gets one slider between them, the other kinds a click away.
 */
export const EndSessionDialog = ({ course, totalMs, lessons, onCancel, onLogged }: EndSessionDialogProps) => {
  const { t } = useTranslation(["courses", "common"]);
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const userAuth = useAppSelector(selectUserAuth);
  const userAvatar = useAppSelector(selectUserAvatar);
  const currentUserStats = useAppSelector(selectCurrentUserStats);
  const { reportList } = useActivityLog(userAuth || "");

  const totalMinutes = Math.max(1, Math.round(totalMs / 60000));
  const [categories] = useState(() => courseCategories(course));
  const [main, setMain] = useState<SkillsType>(categories[0]);
  const [isSplitting, setIsSplitting] = useState(categories.length > 1);
  // Minutes given to the other kinds; the picked one holds the rest.
  const [extra, setExtra] = useState(() => ({
    ...splitMinutes(totalMinutes, categories),
    [categories[0]]: 0,
  }));
  const others = CATEGORIES.filter((category) => category !== main);
  // Two kinds: one slider between them, until the player asks for the others.
  const [showAll, setShowAll] = useState(false);
  const pair = categories.length === 2 && !showAll ? categories : null;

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
        getStreakRules(currentUserStats),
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
          <DialogDescription>{t(pair ? "end.split_between" : "end.question")}</DialogDescription>
        </DialogHeader>

        {pair ? (
          <>
            <div className='space-y-4'>
              <div className='flex items-center justify-between gap-4 text-sm tabular-nums'>
                <span>
                  <span className='font-semibold text-zinc-100'>{categoryName(pair[0])}</span>{" "}
                  <span className='text-zinc-400'>{minutesText(minutesOf(pair[0]))}</span>
                </span>
                <span>
                  <span className='text-zinc-400'>{minutesText(minutesOf(pair[1]))}</span>{" "}
                  <span className='font-semibold text-zinc-100'>{categoryName(pair[1])}</span>
                </span>
              </div>
              <Slider
                aria-label={t("end.split_label", { first: categoryName(pair[0]), second: categoryName(pair[1]) })}
                value={[minutesOf(pair[0])]}
                min={0}
                max={totalMinutes}
                step={1}
                onValueChange={([first]) => setExtra((current) => ({ ...current, [pair[1]]: totalMinutes - first }))}
              />
            </div>
            <button
              type='button'
              onClick={() => {
                setShowAll(true);
                setIsSplitting(true);
              }}
              className='self-start rounded text-sm text-zinc-400 underline-offset-4 transition-colors hover:text-zinc-200 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'>
              {t("end.other_category")}
            </button>
          </>
        ) : (
          <SegmentedControl<SkillsType>
            label={t("end.question")}
            options={CATEGORIES.map((category) => ({ value: category, label: categoryName(category) }))}
            selected={[main]}
            onSelect={pickMain}
          />
        )}

        {pair ? null : isSplitting ? (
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
