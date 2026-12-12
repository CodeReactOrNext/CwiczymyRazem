import { Button } from "assets/components/ui/button";
import { AnimeChip, AnimeMoment } from "components/AnimeMoment/AnimeMoment";
import { Kostek } from "components/Mascot/Kostek";
import { useBossFightControls } from "feature/exercisePlan/views/PracticeSession/contexts/BossFightControlsContext";
import { AnimatePresence, m } from "framer-motion";
import { SessionTiles } from "layouts/RatingPopUpLayout/components/SessionTiles";
import { fade, popIn } from "lib/motion/motion";
import { Flag, Swords } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useBossText } from "../hooks/useBossText";
import { useBossFightStore } from "../store/bossFightStore";
import type { BossDefinition } from "../types/boss.types";
import { buildOf } from "../utils/boons";
import { artPhaseFor, legPatternFor, moodFor } from "../utils/bossArt";
import { fightAccuracy, phaseNumber, runLog, runScore } from "../utils/bossEngine";
import { BoonIcon } from "./BoonIcon";
import { BossArt } from "./BossArt";
import { RunChart } from "./RunChart";

/** A line of the run's breakdown: its name, its number. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className='flex justify-between gap-4'>
    <dt className='text-zinc-400'>{label}</dt>
    <dd className='text-zinc-200'>{children}</dd>
  </div>
);

/** Waits a beat after the last note so the bite that ended it is seen. */
const REVEAL_DELAY_MS = 900;

/**
 * The end of a run: the boss gloating over the player, how far they got,
 * whether it beat their record, and the way on. Shown over the session, which
 * has already stopped the clock.
 */
export const BossResultOverlay = ({ boss }: { boss: BossDefinition }) => {
  const { t } = useBossText(boss);
  const { restart, finish, isFinishing } = useBossFightControls();
  const fight = useBossFightStore((s) => s.fight);
  const newRecord = useBossFightStore((s) => s.newRecord);
  const recordBefore = useBossFightStore((s) => s.recordBefore);
  const [revealed, setRevealed] = useState(false);
  const [momentDone, setMomentDone] = useState(false);

  useEffect(() => {
    if (!fight.outcome) return undefined;
    const timer = window.setTimeout(() => setRevealed(true), REVEAL_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      setRevealed(false);
      setMomentDone(false);
    };
  }, [fight.outcome]);

  if (typeof document === "undefined") return null;
  const phase = phaseNumber(fight);
  const build = buildOf(fight.boons);
  // Against the record the run set out to beat on its difficulty; nothing to compare on a first run there.
  const reachedBefore = recordBefore?.reached[fight.difficulty] ?? 0;
  const gap = recordBefore && reachedBefore > 0 ? phase - reachedBefore : null;
  const score = runScore(fight);
  const versusRecord =
    gap === null
      ? null
      : gap > 0
        ? t("result.ahead", { count: gap })
        : gap < 0
          ? t("result.behind", { count: -gap })
          : t("result.level_with");

  // A new record gets the full-screen anime moment first, then the numbers.
  const showMoment = !!fight.outcome && revealed && newRecord && !momentDone;

  return createPortal(
    <>
    <AnimatePresence>
      {showMoment && (
        <AnimeMoment
          title={t("result.new_record")}
          colors={{ a: "#f97316", b: "#22d3ee" }}
          zIndex={1000000000}
          onDone={() => setMomentDone(true)}>
          <AnimeChip className='flex-col gap-0 text-amber-400'>
            <span className='font-teko text-4xl font-bold leading-none tabular-nums'>{score.total.toLocaleString()}</span>
            <span className='text-xs text-zinc-400'>{t("result.score")}</span>
          </AnimeChip>
          <AnimeChip index={1} className='flex-col gap-0 text-zinc-100'>
            <span className='font-teko text-4xl font-bold leading-none tabular-nums'>{phase}</span>
            <span className='text-xs text-zinc-400'>{t("result.phase")}</span>
          </AnimeChip>
        </AnimeMoment>
      )}
    </AnimatePresence>
    <AnimatePresence>
      {fight.outcome && revealed && !showMoment && (
        <m.div
          key='boss-result'
          variants={fade}
          initial='hidden'
          animate='visible'
          exit='hidden'
          className='fixed inset-0 z-[999999999] overflow-y-auto bg-zinc-950/90 backdrop-blur-sm'
          role='dialog'
          aria-modal='true'
          aria-labelledby='boss-result-title'>
          {/* Centred while it fits, scrolled from the top when it doesn't. */}
          <div className='flex min-h-full items-center justify-center p-4'>
          <m.div
            variants={popIn}
            className='w-full max-w-lg space-y-6 rounded-lg bg-zinc-900 px-6 py-8 text-center sm:px-8'>
            <div className='flex items-end justify-center gap-2'>
              {/* Kostek across from the boss: a new record is worth a party,
                  anything else leaves it dizzy. */}
              <Kostek mood={newRecord ? "celebrate" : "dizzy"} short delay={0.2} className='h-32 shrink-0 sm:h-36' />
              <BossArt
                boss={boss}
                className='h-36 w-44 sm:h-40 sm:w-48'
                mood={moodFor(fight)}
                form={artPhaseFor(fight)}
                pattern={legPatternFor(fight.plan)}
                webTorn={1 - fight.bossHp / fight.bossMaxHp}
              />
            </div>

            <div className='space-y-2'>
              <h2
                id='boss-result-title'
                className='font-display text-2xl font-semibold text-zinc-100'>
                {t("result.title")}
              </h2>
              {newRecord && (
                <p className='text-sm font-medium text-amber-400'>{t("result.new_record")}</p>
              )}
              {versusRecord && <p className='text-sm tabular-nums text-zinc-400'>{versusRecord}</p>}
            </div>

            {/* The two numbers a run comes to, in the frames the session summary uses. */}
            <SessionTiles
              tiles={[
                {
                  label: t("result.phase"),
                  value: phase,
                  icon: <Flag className='h-full w-full text-zinc-400' aria-hidden />,
                },
                {
                  label: t("result.score"),
                  value: score.total.toLocaleString(),
                  icon: <Swords className='h-full w-full text-zinc-400' aria-hidden />,
                },
              ]}
            />

            <dl className='space-y-1.5 text-sm tabular-nums'>
              <Row label={t("result.best_streak")}>{fight.maxCombo}</Row>
              <Row label={t("result.accuracy")}>{`${fightAccuracy(fight)}%`}</Row>
              {fight.plan.kind === "changes" && (
                <>
                  <Row label={t("result.best_combo")}>{fight.bestCombo.toLocaleString()}</Row>
                  <Row label={t("result.tricks")}>
                    {`${fight.onTheOnes.toLocaleString()} · ${fight.smoothChanges.toLocaleString()}`}
                  </Row>
                </>
              )}
              <Row label={t("result.damage")}>{score.dealt.toLocaleString()}</Row>
              {score.skipped > 0 && (
                <div className='flex justify-between gap-4'>
                  <dt className='text-zinc-400'>{t("result.skipped", { count: fight.startPhase - 1 })}</dt>
                  <dd className={score.banked ? "text-zinc-200" : "text-zinc-600 line-through"}>
                    +{score.skipped.toLocaleString()}
                  </dd>
                </div>
              )}
              <Row label={t(`difficulty.${fight.difficulty}`)}>×{score.multiplier}</Row>
              {score.skipped > 0 && !score.banked && (
                <p className='pt-1 text-left text-xs text-zinc-500'>
                  {t("result.skipped_lost", { phase: fight.startPhase })}
                </p>
              )}
            </dl>

            <RunChart log={runLog(fight)} t={t} />

            {build.length > 0 && (
              <div className='space-y-2'>
                <p className='text-xs text-zinc-500'>{t("result.build")}</p>
                <ul className='flex flex-wrap justify-center gap-x-4 gap-y-2'>
                  {build.map(({ id, stacks }) => (
                    <li key={id} className='flex items-center gap-1.5 text-sm text-zinc-300'>
                      <BoonIcon id={id} className='h-5 w-5' />
                      {t(`boons.${id}.name`)}
                      {stacks > 1 && <span className='tabular-nums text-zinc-500'>×{stacks}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className='flex flex-col gap-2'>
              {/* The same big key a fight is started with on its poster. */}
              <Button onClick={restart} size='xl'>
                <Swords aria-hidden />
                {t("result.retry")}
              </Button>
              <Button
                onClick={finish}
                loading={isFinishing}
                variant='ghost'
                size='lg'
                className='text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'>
                {t("result.finish")}
              </Button>
            </div>
          </m.div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
    </>,
    document.body,
  );
};
