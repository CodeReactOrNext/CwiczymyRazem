import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { SegmentedControl, type SegmentOption } from "components/SegmentedControl/SegmentedControl";
import { useScaleHuntStore } from "feature/exercisePlan/data/exerises/scaleHunt/scaleHuntStore";
import { playGuitarNotePreview, preloadGuitarNotePreview } from "feature/exercisePlan/hooks/useTablatureAudio/notePreview";
import {
  buildScaleBox,
  SCALE_HUNT_BOXES,
  SCALE_HUNT_SCALES,
  scaleBoxFrets,
  type ScaleBoxNote,
  type ScaleHuntBox,
} from "feature/exercisePlan/logic/scaleHunt/scaleBox";
import {
  answerScaleHunt,
  formatScaleHuntTime,
  isScaleHuntDone,
  newScaleHuntRun,
  SCALE_HUNT_HINT_PAY,
  SCALE_HUNT_HINTS,
  SCALE_HUNT_ORDERS,
  scaleHuntExpected,
  type ScaleHuntRun,
  scaleHuntTotal,
} from "feature/exercisePlan/logic/scaleHunt/scaleHuntRun";
import { useTranslation } from "hooks/useTranslation";
import { ArrowRight, Eye, Mic, RotateCcw, Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { NOTES } from "utils/audio/noteUtils";

import { useNoteMatchingContext } from "../contexts/NoteMatchingContext";
import {
  loadClickHuntNoteSoundPreference,
  midiForPosition,
  saveClickHuntNoteSoundPreference,
} from "../helpers/clickHuntNoteSound";
import { useScaleHuntMic } from "../hooks/useScaleHuntMic";
import { ClickableFretboard, useShowFullNeck } from "./ClickableFretboard";
import { HuntAsk, HuntStage, HuntStats, HuntViewMenu } from "./HuntStage";

interface ScaleHuntPanelProps {
  input: "click" | "mic";
  /** Whether the session clock runs. While it doesn't, the board sits under the
   *  Start gate and nothing on it answers. */
  isPlaying: boolean;
  onStart: () => void;
  isMicEnabled?: boolean;
}

type View = "learn" | "practice";

interface Round {
  /** The box, order, view and attempt this round belongs to; a change of any of
   *  them starts a fresh one. */
  key: string;
  run: ScaleHuntRun;
  lastClick: { string: number; fret: number; correct: boolean; id: number } | null;
  alert: { kind: "wrong"; note: string } | { kind: "early"; lower: boolean } | null;
}

const FRESH_RUN = newScaleHuntRun();
/** Gap between the notes of "Hear the box". */
const HEAR_STEP_MS = 280;

/**
 * Scale Note Hunt: one pentatonic box, found note by note at the player's own
 * speed. First the whole box with its names ("learn"), then the same neck with
 * fewer hints and, if the player wants, in an order. Clicked on the diagram or
 * played into the mic, by the exercise's `input`.
 */
export function ScaleHuntPanel({ input, isPlaying, onStart, isMicEnabled }: ScaleHuntPanelProps) {
  const { t } = useTranslation("session");
  const { frequencyRef, volumeRef, onEnableMic } = useNoteMatchingContext();
  const { scale, root, box, order, hints, set: setSettings } = useScaleHuntStore();
  const [showFullNeck, setShowFullNeck] = useShowFullNeck();
  const [noteSound, setNoteSound] = useState(loadClickHuntNoteSoundPreference);
  const [view, setView] = useState<View>("learn");
  const [attempt, setAttempt] = useState(0);
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const hearTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const notes = useMemo(() => buildScaleBox(scale, root, box), [scale, root, box]);
  const { startFret, endFret } = scaleBoxFrets(notes);
  const byKey = useMemo(() => new Map(notes.map((note) => [note.key, note])), [notes]);
  const cellLabels = useMemo(() => Object.fromEntries(notes.map((note) => [note.key, note.name])), [notes]);

  const roundKey = `${scale}|${root}|${box}|${order}|${view}|${attempt}`;
  const [round, setRound] = useState<Round>(() => ({ key: roundKey, run: FRESH_RUN, lastClick: null, alert: null }));
  const current: Round = round.key === roundKey ? round : { key: roundKey, run: FRESH_RUN, lastClick: null, alert: null };
  const { run } = current;

  const learning = view === "learn";
  const total = scaleHuntTotal(order, notes.length);
  const complete = !learning && isScaleHuntDone(run, order, notes.length);
  const expected = learning ? null : scaleHuntExpected(run, order, notes.length);
  const expectedNote = expected === null ? null : notes[expected];

  useEffect(() => { preloadGuitarNotePreview(); }, []);
  useEffect(() => () => hearTimers.current.forEach(clearTimeout), []);

  const stopHearing = () => {
    hearTimers.current.forEach(clearTimeout);
    hearTimers.current = [];
    setPlayingIndex(null);
  };

  const hearBox = () => {
    stopHearing();
    hearTimers.current = [
      ...notes.map((note, i) =>
        setTimeout(() => {
          playGuitarNotePreview(note.midi);
          setPlayingIndex(note.pitchIndex);
        }, i * HEAR_STEP_MS),
      ),
      setTimeout(() => setPlayingIndex(null), notes.length * HEAR_STEP_MS + 300),
    ];
  };

  /** One answer, clicked or played. `at` is the clicked cell, for the flash. */
  const answer = (note: ScaleBoxNote | null, at?: { string: number; fret: number }) => {
    const result = answerScaleHunt(run, {
      pitchIndex: note?.pitchIndex ?? null,
      order,
      hints,
      boxSize: notes.length,
      now: Date.now(),
    });
    const id = (current.lastClick?.id ?? 0) + 1;
    const flash = (correct: boolean) => (at ? { ...at, correct, id } : current.lastClick);
    if (result.outcome === "found") {
      if (noteSound && note) playGuitarNotePreview(note.midi);
      setRound({ key: roundKey, run: result.run, lastClick: flash(true), alert: null });
    } else if (result.outcome === "wrong" && at) {
      const name = NOTES[midiForPosition(at.string, at.fret) % 12];
      setRound({ key: roundKey, run: result.run, lastClick: flash(false), alert: { kind: "wrong", note: name } });
    } else if (result.outcome === "early" && note && expectedNote) {
      setRound({ key: roundKey, run: result.run, lastClick: current.lastClick, alert: { kind: "early", lower: expectedNote.midi < note.midi } });
    }
  };

  const handleCellClick = (string: number, fret: number) => {
    // The gate covers the board while stopped; this keeps a stray click out.
    if (!isPlaying) return;
    const note = byKey.get(`${string}-${fret}`) ?? null;
    if (learning) {
      if (note) playGuitarNotePreview(note.midi);
      return;
    }
    answer(note, { string, fret });
  };

  const micActive = input === "mic" && isPlaying && !!isMicEnabled;
  const heardMidi = useScaleHuntMic({
    active: micActive,
    frequencyRef,
    volumeRef,
    // A note outside the box is let go: the mic hears ringing strings and
    // harmonics, which mustn't count as mistakes.
    onNote: (midi) => {
      const note = notes.find((candidate) => candidate.midi === midi);
      if (note && !learning) answer(note);
    },
  });

  // ── What the neck shows ────────────────────────────────────────────────────
  const foundKeys = useMemo(() => run.found.flatMap((index) => (notes[index] ? [notes[index].key] : [])), [run.found, notes]);
  const unfound = notes.filter((note) => !run.found.includes(note.pitchIndex));
  const markedKeys = learning
    ? notes.filter((note) => note.isRoot).map((note) => note.key)
    : hints === "none" ? [] : unfound.filter((note) => note.isRoot).map((note) => note.key);
  const revealKeys = learning
    ? notes.filter((note) => !note.isRoot).map((note) => note.key)
    : hints === "all" ? unfound.filter((note) => !note.isRoot).map((note) => note.key) : [];
  // Where to go next, only while every note is shown anyway.
  const zoneKeys = !learning && hints === "all" && expectedNote ? [expectedNote.key] : undefined;
  const playingKey = playingIndex === null ? null : notes[playingIndex]?.key ?? null;
  const heardKey = heardMidi === null ? null : notes.find((note) => note.midi === heardMidi)?.key ?? null;

  // ── Words ──────────────────────────────────────────────────────────────────
  const scaleName = t(`scale_hunt.scales.${scale}`, { root });
  const rootName = notes.find((note) => note.isRoot)?.name ?? root;
  const micOff = input === "mic" && !isMicEnabled;
  const title = learning
    ? t("scale_hunt.learn_title")
    : complete
      ? t("scale_hunt.solved")
      : order === "any"
        ? t(input === "mic" ? "scale_hunt.play_all" : "scale_hunt.find_all", { count: notes.length })
        : t(`scale_hunt.title_${order}`);
  const alert = current.alert;
  const hint = alert
    ? alert.kind === "wrong"
      ? t("scale_hunt.not_in_box", { note: alert.note })
      : t(alert.lower ? "scale_hunt.early_lower" : "scale_hunt.early_higher")
    : learning
      ? t("scale_hunt.learn_hint", { count: notes.length, root: rootName })
      : complete
        ? t("scale_hunt.solved_hint", { count: total, time: formatScaleHuntTime(run) })
        : micOff
          ? t("scale_hunt.mic_off")
          : order === "upAndBack"
            ? t(run.steps < notes.length ? "scale_hunt.hint_upAndBack_up" : "scale_hunt.hint_upAndBack_down")
            : t(`scale_hunt.hint_${order}`);

  // ── Choices ────────────────────────────────────────────────────────────────
  const learnBox = (settings: Parameters<typeof setSettings>[0]) => {
    stopHearing();
    setSettings(settings);
    setView("learn");
  };
  const nextBox = ((box % SCALE_HUNT_BOXES.length) + 1) as ScaleHuntBox;
  const scaleOptions: SegmentOption[] = SCALE_HUNT_SCALES.map((value) => ({ value, label: t(`scale_hunt.scale_names.${value}`) }));
  const rootOptions: SegmentOption[] = NOTES.map((value) => ({ value, label: value }));
  const boxOptions: SegmentOption[] = SCALE_HUNT_BOXES.map((value) => ({ value: String(value), label: t("scale_hunt.box", { box: value }) }));
  const orderOptions: SegmentOption[] = SCALE_HUNT_ORDERS.map((value) => ({ value, label: t(`scale_hunt.orders.${value}`) }));
  const hintOptions: SegmentOption[] = SCALE_HUNT_HINTS.map((value) => ({ value, label: t(`scale_hunt.hints.${value}`) }));

  return (
    <HuntStage
      awaitingStart={!isPlaying}
      onStart={onStart}
      stats={
        <HuntStats
          score={learning ? undefined : run.score}
          trailing={
            <div className='flex flex-wrap items-center gap-2'>
              {!learning && hints !== "none" && (
                <span className='rounded bg-zinc-800/40 px-2.5 py-0.5 text-sm font-semibold text-zinc-400'>
                  {t("scale_hunt.pays", { percent: Math.round(SCALE_HUNT_HINT_PAY[hints] * 100) })}
                </span>
              )}
              {learning ? (
                <Button type='button' variant='ghost' size='sm' onClick={hearBox}>
                  <Volume2 aria-hidden className='text-zinc-400' /> {t("scale_hunt.hear_box")}
                </Button>
              ) : (
                <Button type='button' variant='ghost' size='sm' onClick={() => setAttempt((n) => n + 1)}>
                  <RotateCcw aria-hidden className='text-zinc-400' /> {t("scale_hunt.again")}
                </Button>
              )}
              <HuntViewMenu
                showFullNeck={showFullNeck}
                onShowFullNeckChange={setShowFullNeck}
                noteSound={noteSound}
                onNoteSoundChange={(enabled) => {
                  setNoteSound(enabled);
                  saveClickHuntNoteSoundPreference(enabled);
                }}
              />
            </div>
          }>
          {!learning && (
            <>
              <span className={cn("shrink-0 rounded bg-zinc-800/40 px-2.5 py-0.5 text-sm font-extrabold tabular-nums", complete ? "text-emerald-400" : "text-zinc-200")}>
                {run.steps}/{total}
              </span>
              {input === "click" && (
                <span className='shrink-0 rounded bg-zinc-800/40 px-2.5 py-0.5 text-sm font-extrabold tabular-nums text-zinc-400'>
                  ✕ {run.mistakes}
                </span>
              )}
            </>
          )}
        </HuntStats>
      }
      prompt={
        <div className='flex flex-col items-center gap-4 xl:items-start'>
          <HuntAsk
            step={t("scale_hunt.box_label", { scale: scaleName, box })}
            title={title}
            hint={hint}
            isAlert={!!alert}
            solved={complete}
          />
          <div className='flex flex-wrap justify-center gap-2'>
            {learning && (
              <Button type='button' onClick={() => { stopHearing(); setView("practice"); }}>
                {t("scale_hunt.practise")} <ArrowRight aria-hidden />
              </Button>
            )}
            {!learning && micOff && (
              <Button type='button' onClick={onEnableMic}>
                <Mic aria-hidden /> {t("scale_hunt.turn_on_mic")}
              </Button>
            )}
            {complete && (
              <>
                <Button type='button' onClick={() => setAttempt((n) => n + 1)}>
                  {t("scale_hunt.again")}
                </Button>
                <Button type='button' variant='ghost' onClick={() => learnBox({ box: nextBox })}>
                  {t("scale_hunt.box", { box: nextBox })} <ArrowRight aria-hidden />
                </Button>
              </>
            )}
            {!learning && !complete && (
              <Button type='button' variant='ghost' size='sm' onClick={() => setView("learn")}>
                <Eye aria-hidden className='text-zinc-400' /> {t("scale_hunt.show_box")}
              </Button>
            )}
          </div>
        </div>
      }
      board={
        <ClickableFretboard
          startFret={startFret}
          endFret={endFret}
          strings={undefined}
          foundKeys={foundKeys}
          // Green only at the end: up and back has the whole box found halfway.
          totalTargets={learning ? 0 : complete ? foundKeys.length : foundKeys.length + 1}
          lastClick={current.lastClick}
          onCellClick={input === "click" || learning ? handleCellClick : undefined}
          liveKey={playingKey ?? heardKey}
          markedKeys={markedKeys}
          cellLabels={cellLabels}
          revealKeys={revealKeys}
          wrongLabel={alert?.kind === "wrong" ? alert.note : undefined}
          zoneKeys={zoneKeys}
          showFullNeck={showFullNeck}
        />
      }
      footer={
        <div className='flex flex-col items-center gap-2'>
          <div className='flex flex-wrap items-center justify-center gap-2'>
            <SegmentedControl
              label={t("scale_hunt.picker.scale")}
              options={scaleOptions}
              selected={[scale]}
              onSelect={(value) => value !== scale && learnBox({ scale: value as typeof scale })}
            />
            <SegmentedControl
              label={t("scale_hunt.picker.box")}
              options={boxOptions}
              selected={[String(box)]}
              onSelect={(value) => Number(value) !== box && learnBox({ box: Number(value) as ScaleHuntBox })}
            />
          </div>
          <SegmentedControl
            label={t("scale_hunt.picker.key")}
            options={rootOptions}
            selected={[root]}
            onSelect={(value) => value !== root && learnBox({ root: value })}
          />
          {!learning && (
            <div className='flex flex-wrap items-center justify-center gap-2'>
              <SegmentedControl
                label={t("scale_hunt.picker.hints")}
                options={hintOptions}
                selected={[hints]}
                onSelect={(value) => setSettings({ hints: value as typeof hints })}
              />
              <SegmentedControl
                label={t("scale_hunt.picker.order")}
                options={orderOptions}
                selected={[order]}
                onSelect={(value) => setSettings({ order: value as typeof order })}
              />
            </div>
          )}
        </div>
      }
    />
  );
}
