import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useNoteLearnerStore } from "feature/exercisePlan/data/exerises/noteLearner/noteLearnerStore";
import { useTranslation } from "hooks/useTranslation";
import { ArrowRight, Mic } from "lucide-react";
import { useMemo } from "react";
import { getUniformTuningShift } from "utils/audio/tunings";

import { useNoteMatchingContext } from "../contexts/NoteMatchingContext";
import { huntPositions, isPromptAnswered } from "../hooks/useNoteHunt";
import { ClickableFretboard, useShowFullNeck } from "./ClickableFretboard";
import { DetectionWave } from "./DetectionWave";
import { HuntOctaveLabel, HuntOctaves } from "./HuntOctaves";
import { HuntAsk, HuntPromptCard, HuntStage, HuntStats, HuntSteps, HuntTargetCard, HuntViewMenu } from "./HuntStage";
import { NoteLearnerPicker } from "./NoteLearnerPicker";

interface NoteHuntDetectorProps {
  targetNote: string;
  description?: string;
  isMicEnabled: boolean;
  isListening: boolean;
  /** Session timer running. The standing instruction under the card is written
   *  to be read before starting, so it drops away once the round is live and
   *  leaves the target sitting on its own. */
  isPlaying?: boolean;
  /** Dev-only (non-production): fast-tracks the WHOLE EXAM finish flow instantly.
   *  Undefined outside exam mode. */
  onDevPassExam?: () => void;
  /** Off where the session's own readout shows the score beside the hunt. */
  showScore?: boolean;
  /** The string and note-pool picker under the neck (noteHuntConfig.pickTargets). */
  pickTargets?: boolean;
}

// Index = string number (1 = high e … 6 = low E).
const STRING_NAMES = ["", "high e", "B", "G", "D", "A", "low E"];
const STRING_ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th", "6th"];
/** Solved rounds in a row from which the streak is worth a word. */
const MIN_SHOWN_STREAK = 3;

export function NoteHuntDetector({
  targetNote: targetNoteProp,
  description,
  isMicEnabled,
  isListening,
  isPlaying,
  onDevPassExam,
  showScore = true,
  pickTargets = false,
}: NoteHuntDetectorProps) {
  const { t } = useTranslation("session");
  const { noteHunt, noteHuntSecondsLeft, noteHuntSecondsTotal, noteHuntRegion, noteHuntStrings, noteHuntStreak, noteHuntRoundEnd, customGoalPrompt, huntTarget, chromaticProgress, volumeRef, advanceHunt, canAdvanceHunt, markNoteHuntOctave, tuningOffsets } = useNoteMatchingContext();
  const tuningShift = getUniformTuningShift(tuningOffsets);

  // Read the live target from context (not the prop) so it updates through the
  // memoized desktop content wrapper when the target rotates. Falls back to the
  // prop on first paint.
  const targetNote = huntTarget ?? targetNoteProp;

  const detectedOctave = noteHunt?.detectedOctave ?? null;
  const isMatch        = noteHunt?.isMatch ?? false;
  const foundOctaves   = noteHunt?.foundOctaves ?? [];
  const octaves        = noteHunt?.octaves ?? [];
  const score          = noteHunt?.gameState.score ?? 0;

  const foundInRange = octaves.filter(o => foundOctaves.includes(o)).length;
  const allFound = octaves.length > 0 && foundInRange === octaves.length;

  // Prompt mode (Interval Hunt): the card shows a question (root + interval) and
  // the answer note stays hidden until the player plays it.
  const isPrompt = !!customGoalPrompt;
  // The same test that ends the round: a note outside the window gets the
  // wrong-octave line below instead of the answer.
  const solved = isPromptAnswered({ octaves, foundOctaves });
  const isRotating = noteHuntSecondsLeft !== null;

  // Unit of progress for the success bursts: octaves normally, or "solved once"
  // in interval mode; "complete" is the whole goal.
  const foundUnits = isPrompt ? (solved ? 1 : 0) : foundInRange;
  const complete = isPrompt ? solved : allFound;

  // The one string the exercise is asking for, when it asks for one — drives the
  // badge under the card and the neck's own highlighting.
  const soleString = noteHuntStrings?.length === 1 ? noteHuntStrings[0] : null;

  const [showFullNeck, setShowFullNeck] = useShowFullNeck();
  const showNotesPref = useNoteLearnerStore(state => state.showNotes);
  const setShowNotes = useNoteLearnerStore(state => state.setShowNotes);
  // Only the learning hunt offers it: everywhere else finding the spot is the drill.
  const showNotes = pickTargets && showNotesPref;

  // Every fretboard cell the target lives on inside the region (and on the
  // strings in play). Found octaves map straight back onto cells because the mic
  // reports the octave it heard; unfound ones stay blank — the neck never gives
  // the answer away.
  const regionPositions = useMemo(
    () =>
      noteHuntRegion
        ? huntPositions(targetNote, [noteHuntRegion.startFret, noteHuntRegion.endFret], noteHuntStrings ?? undefined)
        : [],
    [targetNote, noteHuntRegion, noteHuntStrings],
  );
  const foundKeys = regionPositions.filter(p => foundOctaves.includes(p.octave)).map(p => `${p.string}-${p.fret}`);
  // The spots still to play, drawn hollow under the note's name.
  const foundOctavesKey = foundOctaves.join(",");
  const hintKeys = useMemo(
    () => {
      if (!showNotes) return [];
      const foundSet = new Set(foundOctavesKey.split(",").filter(Boolean).map(Number));
      return regionPositions.filter(p => !foundSet.has(p.octave)).map(p => `${p.string}-${p.fret}`);
    },
    [showNotes, regionPositions, foundOctavesKey],
  );
  // Interval rounds that mark the root: its cells in the window, drawn like the
  // root the click lessons place, under its name. The answer is never drawn.
  const rootCells = isPrompt ? customGoalPrompt?.rootCells : undefined;
  const rootKeys = useMemo(() => rootCells?.map(cell => `${cell.string}-${cell.fret}`) ?? [], [rootCells]);
  const rootNote = customGoalPrompt?.title;
  const cellLabels = useMemo(
    () => ({
      ...Object.fromEntries(hintKeys.map(key => [key, targetNote])),
      ...(rootNote ? Object.fromEntries(rootKeys.map(key => [key, rootNote])) : {}),
    }),
    [hintKeys, targetNote, rootKeys, rootNote],
  );
  const liveCell = isMatch && detectedOctave !== null
    ? regionPositions.find(p => p.octave === detectedOctave)
    : undefined;
  // Only meaningful where the goal narrows the octaves down — in whole-neck mode
  // every octave the guitar can produce already counts, and so it does in an
  // interval round whose window is only a hint (its octaves are all of them).
  // The interval rounds show it too: the player has just played the answer, so
  // naming it gives nothing away, and without it the round silently stays up.
  const wrongOctave = !!noteHuntRegion && isMatch && detectedOctave !== null
    && octaves.length > 0 && !octaves.includes(detectedOctave);

  // The whole neck, every octave: the note, its one instruction, and an equal tile
  // per octave. Nothing here needs a diagram or a hidden answer.
  const isWholeNeck = !isPrompt && !noteHuntRegion;

  const stats = (
    <HuntStats score={isMicEnabled && showScore ? score : undefined} secondsLeft={isRotating ? noteHuntSecondsLeft : null} secondsTotal={noteHuntSecondsTotal} complete={complete}
      trailing={isWholeNeck && canAdvanceHunt && !noteHuntRoundEnd ? (
        <Button type="button" variant="ghost" size="sm" onClick={advanceHunt}>
          {t("note_hunt.skip")}
        </Button>
      ) : undefined}>
      {isWholeNeck && noteHuntStreak >= MIN_SHOWN_STREAK && (
        <span className="shrink-0 text-sm font-bold text-orange-400">{t("combo.in_a_row", { count: noteHuntStreak })}</span>
      )}
      {chromaticProgress && (
        <span
          className={cn(
            "rounded px-3 py-1 text-sm font-extrabold tabular-nums",
            chromaticProgress.found >= chromaticProgress.total
              ? "bg-emerald-500/10 text-emerald-400"
              : "bg-cyan-500/10 text-cyan-400",
          )}>
          {chromaticProgress.found}/{chromaticProgress.total} notes
        </span>
      )}
    </HuntStats>
  );

  const prompt = (
    // Sideways the tile stands beside its instructions instead of over them, so the board
    // below keeps the height for all six strings.
    <div className="flex flex-col items-center gap-3 shortwide:flex-row shortwide:gap-4">
      {isPrompt ? (
        <>
          {/* Chord (or root) and the degree asked for, side by side at the same
              size: working the degree out is the drill, so it is not a footnote
              to the chord. The answer takes the degree's tile once it's played. */}
          <HuntPromptCard
            title={customGoalPrompt!.title}
            subjectCaption={customGoalPrompt!.subjectCaption}
            label={customGoalPrompt!.subtitle}
            answerCaption={customGoalPrompt!.answerCaption}
            answer={solved ? targetNote : null}
            complete={complete}
            foundCount={foundUnits}
          />
        </>
      ) : (
        <HuntTargetCard
          value={targetNote}
          complete={complete}
          foundCount={foundUnits}
          animationKey={targetNote}
        />
      )}

      <div className="flex flex-col items-center gap-3 shortwide:items-start shortwide:gap-1.5">
        {isPrompt ? (
          <div className="flex flex-col items-center gap-2 shortwide:items-start">
            {customGoalPrompt!.steps && <HuntSteps {...customGoalPrompt!.steps} />}
            {/* The chord drills ask for a degree of the chord on the card, not an
                interval above a note, so they set their own line here. Gone once
                the round is live: by then it has been read, and the pair of tiles
                already says what to do. */}
            {!isPlaying && (
              <p className="text-center text-sm font-semibold text-zinc-400">
                {description ?? t("note_hunt.play_interval")}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 shortwide:items-start">
            {/* Says the quiet part loudly: the note alone isn't the task — the
                string is half of it. Replaces the prose description, which said
                the same thing. */}
            {soleString ? (
              <p className="text-center text-sm font-bold text-zinc-200 shortwide:text-left">
                Play it on the <span className="text-cyan-400">{STRING_NAMES[soleString]}</span> string
                <span className="ml-1 font-semibold text-zinc-500">({STRING_ORDINALS[soleString]})</span>
              </p>
            ) : (
              !isPlaying && description && (
                <p className="text-center text-sm font-semibold text-zinc-200">{description}</p>
              )
            )}
          </div>
        )}

        {/* Detection status */}
        {!isMicEnabled ? (
          isPrompt ? (
            // The prompt drills have nothing to tick off by hand: without the mic
            // the only way out of a round is Reveal answer, which is the giving-up
            // path. So the requirement is stated outright rather than offered as a
            // hint the way the octave hunts can afford to.
            <div className="flex max-w-xs flex-col items-center gap-1 rounded-lg bg-amber-500/10 px-4 py-3 text-center">
              <span className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <Mic className="h-3.5 w-3.5" aria-hidden /> {t("note_hunt.needs_pitch")}
              </span>
              <span className="text-xs font-semibold text-amber-200/70">
                {t("note_hunt.turn_on")}
              </span>
            </div>
          ) : (
            <p className="text-center text-xs text-zinc-400 shortwide:max-w-[18rem] shortwide:text-left">
              {t("note_hunt.enable_mic")}
            </p>
          )
        ) : !isListening ? (
          <p className="text-sm font-semibold text-zinc-200">{t("note_hunt.starting_mic")}</p>
        ) : (
          <DetectionWave volumeRef={volumeRef} active={isListening} isMatch={isMatch} />
        )}

        {/* The right note in an octave the goal doesn't cover — i.e. found on the
            wrong string. The waveform goes green either way (it hears the note),
            so without this the score just silently refuses to move. */}
        {isMicEnabled && wrongOctave && (
          <p className="text-center text-xs font-bold text-amber-400">
            {t("note_hunt.wrong_octave", { note: `${targetNote}${detectedOctave}` })}{" "}
            {soleString
              ? t("note_hunt.string_gives", {
                  string: t(`note_hunt.strings.${soleString}`, STRING_NAMES[soleString]),
                  note: `${targetNote}${octaves[0]}`,
                })
              : t("note_hunt.stay_inside", {
                  from: noteHuntRegion?.startFret,
                  to: noteHuntRegion?.endFret,
                })}
          </p>
        )}
      </div>
    </div>
  );

  // Octave chips — reference + (no-mic) tap-to-mark. Hidden in interval mode so
  // they don't reveal the answer.
  const octaveChips = !isPrompt && octaves.length > 0 && (
    <div className="flex flex-col items-center gap-1.5">
      {!isMicEnabled && (
        <span className="text-xs font-semibold text-zinc-400">
          {noteHuntRegion ? t("note_hunt.tap_octaves_region") : t("note_hunt.tap_octaves")}
        </span>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {octaves.map(o => {
          const found = foundOctaves.includes(o);
          const isCurrent = isMatch && detectedOctave === o && !found;
          const chipClass = cn(
            "flex h-9 min-w-[2.75rem] items-center justify-center rounded px-2 text-base font-extrabold transition-colors",
            isCurrent
              ? "bg-emerald-500/30 text-emerald-100"
              : found
              ? "bg-emerald-500/10 text-emerald-400"
              : "bg-zinc-800/60 text-zinc-300",
          );
          const label = <HuntOctaveLabel note={targetNote} octave={o} />;
          return !isMicEnabled ? (
            <button
              key={o}
              type="button"
              onClick={() => markNoteHuntOctave(o)}
              className={cn(chipClass, "cursor-pointer hover:brightness-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring")}>
              {label}
            </button>
          ) : (
            <span key={o} className={chipClass}>{label}</span>
          );
        })}
      </div>
    </div>
  );

  const devPass = onDevPassExam && (
    <button
      type="button"
      onClick={onDevPassExam}
      className="inline-flex items-center gap-2 self-center rounded-lg bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-500/20"
      title="Dev-only: ends the WHOLE EXAM right now and runs the normal finish flow">
      🏁 Pass whole exam (dev)
    </button>
  );

  const footer = (isPrompt || octaves.length > 0 || canAdvanceHunt) && (
    <div className="flex flex-row flex-wrap items-center justify-center gap-x-4 gap-y-2">
      {octaveChips}

      {/* Progress */}
      {isPrompt ? (
        <div className="flex flex-col items-center gap-2">
          <p className={cn("text-sm font-extrabold transition-colors", solved ? "text-emerald-400" : "text-zinc-300")}>
            {solved ? `★ ${t("note_hunt.correct")}` : t("note_hunt.find_target")}
          </p>
          {!isMicEnabled && !solved && octaves.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => markNoteHuntOctave(octaves[0])}>
              {t("note_hunt.reveal")}
            </Button>
          )}
        </div>
      ) : (
        octaves.length > 0 && (
          <p className={cn("text-sm font-extrabold transition-colors", allFound ? "text-emerald-400" : "text-zinc-300")}>
            {allFound
              ? (noteHuntRegion ? "★ all positions found" : "★ all octaves found")
              : `${foundInRange} / ${octaves.length} ${noteHuntRegion ? "found in region" : "octaves found"}`}
          </p>
        )
      )}

      {noteHuntRegion && <HuntViewMenu
          showFullNeck={showFullNeck}
          onShowFullNeckChange={setShowFullNeck}
          showNotes={pickTargets ? showNotesPref : undefined}
          onShowNotesChange={pickTargets ? setShowNotes : undefined}
        />}

      {/* Manual advance — works with or without the mic, and on the drills that
          wait for an answer rather than counting down (which have no timer to
          skip, but still need a way past a chord you can't crack). */}
      {canAdvanceHunt && (
        <Button type="button" variant="ghost" onClick={advanceHunt}>
          {t("hunt.next")} <ArrowRight aria-hidden />
        </Button>
      )}
      {devPass}
    </div>
  );

  if (isWholeNeck) {
    return (
      <div className="flex w-full max-w-xl flex-col gap-6 shortwide:max-w-2xl shortwide:gap-3">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6 shortwide:flex-row shortwide:gap-5">
          <HuntTargetCard value={targetNote} complete={complete} foundCount={foundUnits} animationKey={targetNote} />
          <div className="flex w-full min-w-0 flex-1 flex-col gap-1">
            <HuntAsk
              className="sm:items-start sm:text-left shortwide:max-w-none"
              title={t("note_hunt.find_every", { note: targetNote })}
              hint={!isMicEnabled ? t("note_hunt.tap_octaves") : !isListening ? t("note_hunt.starting_mic") : undefined}
              solved={complete}
            />
            {isMicEnabled && isListening && (
              <DetectionWave volumeRef={volumeRef} active={isListening} isMatch={isMatch} className="h-10 sm:justify-start shortwide:h-8 shortwide:justify-start" />
            )}
          </div>
        </div>
        {stats}
        <HuntOctaves
          note={targetNote}
          octaves={octaves}
          foundOctaves={foundOctaves}
          liveOctave={isMatch ? detectedOctave : null}
          tuningShift={tuningShift}
          onMark={isMicEnabled ? undefined : markNoteHuntOctave}
        />
        {devPass}
      </div>
    );
  }

  // No region → no neck diagram, and the side-rail layout has nothing to sit
  // beside: keep the original narrow single column.
  if (!noteHuntRegion) {
    return (
      <div className="flex w-full max-w-sm flex-col items-center gap-4">
        {stats}
        {prompt}
        {footer}
      </div>
    );
  }

  return (
    <HuntStage
      // Two tiles side by side need more than the default note-tile rail.
      railClassName={isPrompt ? "xl:w-64" : undefined}
      stats={stats}
      prompt={prompt}
      board={
        // Read-only: the neck shows WHERE to search and which string is in play,
        // and only fills in a position once the mic has actually heard it there.
        <ClickableFretboard
          startFret={noteHuntRegion.startFret}
          endFret={noteHuntRegion.endFret}
          strings={noteHuntStrings ?? undefined}
          foundKeys={foundKeys}
          totalTargets={regionPositions.length}
          lastClick={null}
          liveKey={liveCell ? `${liveCell.string}-${liveCell.fret}` : null}
          revealKeys={hintKeys}
          markedKeys={rootKeys}
          cellLabels={cellLabels}
          showFullNeck={showFullNeck}
        />
      }
      footer={
        pickTargets ? (
          <div className="flex flex-col items-center gap-4 shortwide:gap-2">
            {footer}
            <NoteLearnerPicker onChange={advanceHunt} />
          </div>
        ) : footer
      }
    />
  );
}
