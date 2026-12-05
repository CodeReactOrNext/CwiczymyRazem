import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { ExerciseLeaderboardPreview } from "feature/exercisePlan/components/ExerciseLeaderboardPreview";
import { getCategoryChipColor } from "feature/exercisePlan/constants/categoryChip";
import { useLocalizeExercise } from "feature/exercisePlan/hooks/useLocalizedExercises";
import type { Exercise } from "feature/exercisePlan/types/exercise.types";
import { showsLeaderboard } from "feature/exercisePlan/utils/hasLeaderboard";
import { useTablatureStyle } from "feature/exercisePlan/views/PracticeSession/components/tablatureSettings";
import { tuningGutterStrings } from "feature/exercisePlan/views/PracticeSession/components/tablatureStringRows";
import { TablatureViewer } from "feature/exercisePlan/views/PracticeSession/components/TablatureViewer";
import type { TuningGutterString } from "feature/exercisePlan/views/PracticeSession/components/useTablatureWorkerBridge";
import { guitarSkills } from "feature/skills/data/guitarSkills";
import { useTranslation } from "hooks/useTranslation";
import { Clock, Play } from "lucide-react";
import { useMemo } from "react";
import { findTuningPreset, getStandardTuningId, getTuningPreset } from "utils/audio/tunings";
import { convertMsToHMS } from "utils/converter";

import { ExercisePreviewActions } from "./ExercisePreviewActions";

interface ExercisePreviewDialogProps {
  exercise: Exercise | null;
  onClose: () => void;
  onStart?: () => void;
  /** Hides "Add to plan" and the heart — e.g. while the player is already
   *  building a plan and picking exercises for it. */
  hidePlanActions?: boolean;
}

// Same size the settings preview draws the tab at.
const PREVIEW_HEIGHT = 340;

export function ExercisePreviewDialog({
  exercise,
  onClose,
  onStart,
  hidePlanActions = false,
}: ExercisePreviewDialogProps) {
  const { t } = useTranslation(["common", "exercises", "plans"]);
  const localizeExercise = useLocalizeExercise();
  // The player's own look (palette, pills, board) plus the string names, so the
  // preview reads exactly like the tab they get in the session.
  const { settings, palette, isLightBoard, style } = useTablatureStyle();

  // The tuning the tab is written in: its own (a seven-string Drop A tab, say),
  // else standard — a bass's when it's for bass.
  const instrument = exercise?.instrument ?? "guitar";
  const written = findTuningPreset(exercise?.tuningId);
  const tuning = written?.instrument === instrument
    ? written
    : getTuningPreset(getStandardTuningId(instrument));
  const tuningStrings = useMemo<TuningGutterString[]>(() => {
    if (!settings.showTuningGutter) return [];
    return tuningGutterStrings(tuning.notation, tuning.stringCount, palette);
  }, [tuning, palette, settings.showTuningGutter]);

  if (!exercise) return null;

  const skills = exercise.relatedSkills
    .map((skillId) => guitarSkills.find((s) => s.id === skillId))
    .filter(Boolean);

  return (
    <Dialog
      open={!!exercise}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}>
      <DialogContent className='flex max-h-[85vh] flex-col gap-0 overflow-hidden bg-zinc-950 p-0 sm:max-w-4xl lg:max-w-5xl'>
        <div className='scrollbar-premium min-h-0 flex-1 overflow-y-auto'>
          {/* Header */}
          <div className='p-6 pt-8'>
            <DialogHeader>
              <DialogTitle className='text-2xl font-semibold leading-tight text-zinc-100'>
                {localizeExercise(exercise).title}
              </DialogTitle>
              <p className='mt-2 max-w-xl text-sm leading-relaxed text-zinc-400'>
                {localizeExercise(exercise).description}
              </p>

              <div className='mt-5 hidden flex-wrap items-center gap-2 sm:flex'>
                <Chip color='gray'>
                  <Clock className='h-3 w-3 text-zinc-500' />
                  {/* Same m:ss clock the session timer shows. */}
                  {convertMsToHMS(Math.round(exercise.timeInMinutes * 60) * 1000)}
                </Chip>

                <Chip color='gray'>
                  {t(`common:difficulty.${exercise.difficulty}` as any)}
                </Chip>

                <Chip color={getCategoryChipColor(exercise.category)}>
                  {t(`common:categories.${exercise.category}` as any)}
                </Chip>

                {skills.map((skill) => {
                  if (!skill) return null;
                  const Icon = skill.icon;
                  return (
                    <Chip key={skill.id} color='gray'>
                      {Icon && <Icon className='h-3 w-3 text-zinc-500' />}
                      {t(`common:skills.${skill.id}` as any)}
                    </Chip>
                  );
                })}
              </div>
            </DialogHeader>
          </div>

          {/* Content */}
          <div className='space-y-10 p-6 pt-2'>
            {exercise.tablature && exercise.tablature.length > 0 && (
              <div className='space-y-3'>
                <h4 className='text-sm font-medium text-zinc-400'>{t("plans:tablature")}</h4>
                <div className='overflow-hidden rounded-lg'>
                  <TablatureViewer
                    measures={exercise.tablature}
                    bpm={exercise.metronomeSpeed?.recommended || 100}
                    isPlaying={false}
                    startTime={null}
                    heightPx={PREVIEW_HEIGHT}
                    zoom={settings.noteSpacing}
                    style={style}
                    palette={palette}
                    tuningStrings={tuningStrings}
                    stringCount={tuning.stringCount}
                    ambientGlow={false}
                    isLightBoard={isLightBoard}
                  />
                </div>
              </div>
            )}

            {/* The board is in sight before the exercise is ever played. Not while
                picking exercises for a plan, where every preview would read it. */}
            {!hidePlanActions && showsLeaderboard(exercise) && (
              <ExerciseLeaderboardPreview
                exerciseId={exercise.id}
                exerciseTitle={localizeExercise(exercise).title}
              />
            )}

            {exercise.instructions && exercise.instructions.length > 0 && (
              <div className='space-y-3'>
                <h4 className='text-sm font-medium text-zinc-400'>
                  {t("plans:instructions")}
                </h4>
                <ul className='space-y-2.5'>
                  {localizeExercise(exercise).instructions.map((inst, i) => (
                    <li
                      key={i}
                      className='flex items-start gap-3 text-sm text-zinc-200'>
                      <span className='mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-800/60 text-[11px] font-semibold text-zinc-400'>
                        {i + 1}
                      </span>
                      <span className='leading-relaxed'>{inst}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {exercise.tips && exercise.tips.length > 0 && (
              <div className='space-y-3 rounded-lg bg-zinc-900/40 p-5'>
                <h4 className='text-sm font-medium text-zinc-400'>{t("plans:pro_tips")}</h4>
                <ul className='space-y-2'>
                  {localizeExercise(exercise).tips.map((tip, i) => (
                    <li
                      key={i}
                      className='flex items-start gap-2.5 text-sm leading-relaxed text-zinc-300'>
                      <span className='mt-2 h-1 w-1 shrink-0 rounded-full bg-zinc-500' />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {exercise.metronomeSpeed && (
              <div className='space-y-3'>
                <h4 className='text-sm font-medium text-zinc-400'>
                  {t("plans:metronome_speeds")}
                </h4>
                <div className='flex gap-4'>
                  <div className='flex-1 rounded-lg bg-zinc-900/40 p-4 text-center'>
                    <div className='text-xs text-zinc-500'>{t("plans:minimum")}</div>
                    <div className='mt-1 text-lg font-semibold text-zinc-200'>
                      {exercise.metronomeSpeed.min}{" "}
                      <span className='text-xs font-normal text-zinc-500'>
                        BPM
                      </span>
                    </div>
                  </div>
                  <div className='flex-1 rounded-lg bg-cyan-500/10 p-4 text-center'>
                    <div className='text-xs text-cyan-400/80'>{t("plans:recommended")}</div>
                    <div className='mt-1 text-lg font-semibold text-cyan-400'>
                      {exercise.metronomeSpeed.recommended}{" "}
                      <span className='text-xs font-normal text-cyan-400/60'>
                        BPM
                      </span>
                    </div>
                  </div>
                  <div className='flex-1 rounded-lg bg-zinc-900/40 p-4 text-center'>
                    <div className='text-xs text-zinc-500'>{t("plans:maximum")}</div>
                    <div className='mt-1 text-lg font-semibold text-zinc-200'>
                      {exercise.metronomeSpeed.max}{" "}
                      <span className='text-xs font-normal text-zinc-500'>
                        BPM
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer — always visible, outside the scroll area */}
        <div className='flex shrink-0 flex-wrap items-center justify-end gap-3 p-6 pb-8 pt-4 sm:pb-6'>
          {!hidePlanActions && <ExercisePreviewActions exercise={exercise} />}
          <Button
            variant='ghost'
            onClick={onClose}
            className='text-zinc-400 hover:bg-white/5 hover:text-zinc-100'>
            {t("plans:close")}
          </Button>
          {onStart && (
            <Button onClick={onStart} className='gap-1.5'>
              <Play className='fill-current' />
              {t("plans:start")}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
