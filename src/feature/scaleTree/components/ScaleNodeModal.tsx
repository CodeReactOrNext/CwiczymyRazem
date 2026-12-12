import { buttonVariants } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { TablaturePreview } from "feature/exercisePlan/components/CreatePlanDialog/steps/SelectExercisesStep/components/TablaturePreview";
import { generateScaleExercise, generateSingleStringScaleExercise } from "feature/exercisePlan/scales/scaleExerciseGenerator";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import { ArrowRight, Flame, Lock, Minus, Play, Plus, Target, Trophy, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { transposeFret } from "../data/scaleTreeKeys";
import { nextRecordTarget, RECORD_MAX_BPM, RECORD_MIN_BPM, stepRecordBpm } from "../data/scaleTreeRecords";
import type { NodeStatus, ScaleRecord, ScaleTreeNodeDef } from "../types/scaleTree.types";
import { ScaleNodeFace } from "./ScaleTreeGridNode";


interface ScaleNodeModalProps {
  node: ScaleTreeNodeDef | null;
  status: NodeStatus | null;
  /** Key the tree is currently played in — moves every shape along the neck. */
  rootNote: string;
  /** Fastest clean run above the exam tempo, shared across keys. */
  record: ScaleRecord | null;
  onClose: () => void;
  /** Timed exam at the required BPM — passing it unlocks the next node. */
  onStartExam: () => void;
  /** Free run of the same exercise, with the usual session controls. */
  onStartPractice: () => void;
  /** The same exam, run faster than the tree asks for, chasing a personal best. */
  onStartRecord: (bpm: number) => void;
  /**
   * For a locked node: the prerequisite still to pass, by name, and the nearest
   * node down that chain the player can open now (null when there is none).
   */
  unlock?: {
    requirement: string;
    target: { id: string; scaleType: string; name: string } | null;
  } | null;
  /** Switches the sheet to another node, in whichever tree it sits. */
  onOpenNode?: (nodeId: string, scaleType: string) => void;
}

export function ScaleNodeModal({
  node,
  status,
  rootNote,
  record,
  onClose,
  onStartExam,
  onStartPractice,
  onStartRecord,
  unlock = null,
  onOpenNode,
}: ScaleNodeModalProps) {
  const { t } = useTranslation("scale_tree");
  const req = node?.requiredExercises[0];
  const isLocked = status === "locked";
  const isCompleted = status === "completed";
  const unlockTarget = unlock?.target ?? null;
  const fret = req ? transposeFret(req.position, rootNote) : 0;

  // Stepper for the record run. It resets whenever the sheet moves to another
  // node (or that node's record changes) so it always opens one step past the
  // best that node has seen — adjusted during render rather than in an effect.
  const [lastRecordBaseline, setLastRecordBaseline] = useState("");
  const [recordTarget, setRecordTarget] = useState(() => nextRecordTarget(record?.bpm));
  // Held steady while the sheet animates out (node is already null by then).
  const recordBaseline = node ? `${node.id}:${record?.bpm ?? 0}` : lastRecordBaseline;
  if (recordBaseline !== lastRecordBaseline) {
    setLastRecordBaseline(recordBaseline);
    setRecordTarget(nextRecordTarget(record?.bpm));
  }

  // Escape closes, and the page behind stays put while the sheet is open.
  useEffect(() => {
    if (!node) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [node, onClose]);

  const tablature = useMemo(() => {
    if (!req) return null;
    try {
      if (req.stringNum != null) {
        const exercise = generateSingleStringScaleExercise({
          rootNote,
          scaleType: req.scaleType,
          stringNum: req.stringNum,
        });
        return exercise.tablature ?? null;
      } else {
        const exercise = generateScaleExercise({
          rootNote,
          scaleType: req.scaleType,
          patternType: req.patternType,
          position: fret,
        });
        return exercise.tablature ?? null;
      }
    } catch {
      return null;
    }
  }, [req, rootNote, fret]);

  // The frets the shape really covers. It is anchored on a scale note rather than
  // on the fret it is named after, and a three-notes-per-string shape reaches
  // past five frets — so the name is a starting point, not the span.
  const fretRange = useMemo(() => {
    const frets = (tablature ?? [])
      .flatMap((measure) => measure.beats)
      .flatMap((beat) => beat.notes)
      .map((note) => note.fret);
    return frets.length > 0 ? { low: Math.min(...frets), high: Math.max(...frets) } : null;
  }, [tablature]);

  // The node's name is built from what it is rather than read off the data,
  // so it can be said in any language. The title is what you are about to
  // play — the shape and its pattern; the scale is already the page's title,
  // so it steps down to the line underneath with the key, frets and tempo.
  const title = !req
    ? node?.subtitle ?? ""
    : req.stringNum != null
      ? t("node.single_string_cap")
      : `${
          req.boxNumber != null
            ? t("shape.box", { n: req.boxNumber })
            : t("shape.fret", { n: fret })
        } · ${t(`patterns.${req.patternType}`, req.patternType)}`;
  const details: string[] = [];
  if (node) {
    details.push(
      t("grid.title", { root: rootNote, scale: t(`scales.${node.scaleType}`, node.label) }),
    );
  }
  if (req) {
    if (req.stringNum != null) details.push(t("modal.string", { n: req.stringNum }));
    else if (fretRange) details.push(t("modal.frets", { low: fretRange.low, high: fretRange.high }));
    details.push(`${req.requiredBpm} BPM`);
  }

  return (
    <AnimatePresence>
      {node && (
        <div
          key='scale-node-modal'
          className='fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4'>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className='absolute inset-0 bg-black/70 backdrop-blur-sm'
            onClick={onClose}
          />

          {/* Bottom sheet on phones, centered card from sm up */}
          <motion.div
            role='dialog'
            aria-modal='true'
            aria-label={title}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className='relative flex max-h-[88dvh] w-full flex-col gap-5 overflow-y-auto overscroll-contain rounded-lg bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-w-md sm:pb-5'>
            {/* Header */}
            <div className='flex items-start gap-4'>
              {/* The node it was opened from, in the state it is in. */}
              <div className='relative flex h-12 w-12 shrink-0 items-center justify-center'>
                <ScaleNodeFace
                  id={node.id}
                  scaleType={node.scaleType}
                  scaleFamily={node.scaleFamily}
                  requiredExercises={node.requiredExercises}
                  status={status ?? "locked"}
                  rootNote={rootNote}
                  size='badge'
                />
              </div>
              <div className='min-w-0 flex-1'>
                <h2 className='font-display text-xl font-bold leading-tight text-zinc-100'>
                  {title}
                </h2>
                {details.length > 0 && (
                  <p className='mt-1 text-sm tabular-nums text-zinc-400'>
                    {details.join(" · ")}
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                aria-label={t("modal.close")}
                className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-mr-1 -mt-1 shrink-0")}>
                <X />
              </button>
            </div>

            {/* Tablature preview — no inner card, the sheet is the only surface */}
            {tablature && tablature.length > 0 && (
              <TablaturePreview measures={tablature} />
            )}

            {/* Actions */}
            {isLocked ? (
              // Says what opens this node, and goes there in one press —
              // straight to the nearest step that can be played now.
              <div className='flex flex-col gap-3.5'>
                <p className='flex items-center gap-2.5 text-sm text-zinc-400'>
                  <Lock className='h-4 w-4 shrink-0 text-zinc-400' />
                  {unlock
                    ? t("tooltip.unlock", { name: unlock.requirement })
                    : t("modal.locked")}
                </p>
                {unlockTarget && onOpenNode && (
                  <button
                    type='button'
                    onClick={() => onOpenNode(unlockTarget.id, unlockTarget.scaleType)}
                    className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "w-full")}>
                    {t("modal.open_node", { name: unlockTarget.name })}
                    <ArrowRight />
                  </button>
                )}
              </div>
            ) : (
              <div className='grid grid-cols-2 gap-3'>
                <button
                  onClick={onStartPractice}
                  className={buttonVariants({ variant: "ghost", size: "lg" })}>
                  <Play fill='currentColor' />
                  {t("modal.practice")}
                </button>
                <button
                  onClick={onStartExam}
                  className={buttonVariants({ size: "lg" })}>
                  <Target />
                  {isCompleted ? t("modal.retake") : t("modal.exam")}
                </button>
              </div>
            )}

            {/* Record run — the same exam above the tree's tempo. Opens up once the
                node itself is cleared, so the exam stays the way in. */}
            {!isLocked && isCompleted && (
                <div className='flex flex-col gap-4 rounded-lg bg-zinc-800/40 p-4'>
                  <div className='flex items-center gap-3'>
                    <Flame className='h-4 w-4 shrink-0 text-orange-400' />
                    <span className='flex-1 text-sm font-bold text-zinc-100'>
                      {t("modal.record_run")}
                    </span>
                    {record ? (
                      <span className='flex items-center gap-1.5 text-sm font-bold tabular-nums text-orange-400'>
                        <Trophy className='h-3.5 w-3.5' />
                        {record.bpm} BPM
                        {record.rootNote && (
                          <span className='font-medium text-zinc-500'>· {record.rootNote}</span>
                        )}
                      </span>
                    ) : (
                      <span className='text-xs text-zinc-500'>
                        {t("modal.no_record")}
                      </span>
                    )}
                  </div>

                  <div className='flex items-center gap-3'>
                    <div className='flex flex-1 items-center justify-between gap-2'>
                      <button
                        onClick={() => setRecordTarget((bpm) => stepRecordBpm(bpm, -1))}
                        disabled={recordTarget <= RECORD_MIN_BPM}
                        aria-label={t("modal.lower_tempo")}
                        className={buttonVariants({ variant: "ghost", size: "icon" })}>
                        <Minus />
                      </button>
                      <span className='text-sm font-bold tabular-nums text-zinc-100'>
                        {recordTarget} BPM
                      </span>
                      <button
                        onClick={() => setRecordTarget((bpm) => stepRecordBpm(bpm, 1))}
                        disabled={recordTarget >= RECORD_MAX_BPM}
                        aria-label={t("modal.raise_tempo")}
                        className={buttonVariants({ variant: "ghost", size: "icon" })}>
                        <Plus />
                      </button>
                    </div>
                    <button
                      onClick={() => onStartRecord(recordTarget)}
                      title={t("modal.clean_run")}
                      className={cn(
                        buttonVariants(),
                        "shrink-0 bg-orange-500 text-zinc-950 hover:bg-orange-400",
                      )}>
                      <Flame />
                      {record ? t("modal.beat_it") : t("modal.set_record")}
                    </button>
                  </div>
                </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
