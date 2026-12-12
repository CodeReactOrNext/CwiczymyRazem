// App page outside AppLayout: register the app-only English namespaces.
import "lib/i18n/fullCatalog";

import { Button } from "assets/components/ui/button";
import { Chip } from "assets/components/ui/chip";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { BackLink } from "components/BackLink/BackLink";
import { ConfirmDialog } from "components/ConfirmDialog/ConfirmDialog";
import { getCommunityExerciseById } from "feature/communityExercises/services/communityExerciseService";
import { TabTuningSelect } from "feature/exercisePlan/components/TabTuningSelect";
import { useTablatureAudio } from "feature/exercisePlan/hooks/useTablatureAudio";
import type {
  PickStroke,
  TablatureBeat,
  TablatureMeasure,
  TablatureNote,
} from "feature/exercisePlan/types/exercise.types";
import {
  beatOffsetsInQuarters,
  fitMeasureToTimeSignature,
  restBeatsAt,
  setBeatsDuration,
  startsCountedBeat,
} from "feature/exercisePlan/utils/beatDuration";
import { hasTablatureNotes } from "feature/exercisePlan/utils/hasTablatureNotes";
import { importedTabNote } from "feature/exercisePlan/utils/importedTabNote";
import {
  beatsDurationInQuarters,
  isMeasureComplete,
  measureDurationInQuarters,
  stepsForDuration,
} from "feature/exercisePlan/utils/measureDuration";
import {
  createMeasure,
  DEFAULT_STEPS,
  DEFAULT_TIME_SIGNATURE,
  regridMeasure,
} from "feature/exercisePlan/utils/measureGrid";
import {
  alternatePickStrokes,
  clearPickStroke,
  pickStrokeOfRefs,
  togglePickStroke,
} from "feature/exercisePlan/utils/pickStrokes";
import {
  readTabEditorDraft,
  readTabEditorDraftInstrument,
  readTabEditorDraftTuningId,
  saveTabEditorDraft,
} from "feature/exercisePlan/utils/tabEditorDraft";
import {
  resolveTabEditorTuning,
  TAB_EDITOR_STRING_COUNT,
  tabEditorTuningFromFile,
} from "feature/exercisePlan/utils/tabEditorTuning";
import {
  beatCellWidth,
  beatIndexAtX,
} from "feature/exercisePlan/utils/tabGridLayout";
import {
  beatAtScrollLeft,
  beatRangeForSpan,
} from "feature/exercisePlan/utils/tabPreviewSync";
import type { TabSelection } from "feature/exercisePlan/utils/tabSelection";
import {
  cellSelection,
  clearSelectedNotes,
  countSelectedNotes,
  isBeatInSelection,
  isCellInSelection,
  isSingleCell,
  mapSelectedNotes,
  normalizeSelection,
  selectedBeatIndices,
  selectionBeatRefs,
} from "feature/exercisePlan/utils/tabSelection";
import {
  countSelectedTies,
  importedTies,
  isRestBeat,
  settleTies,
  toggleTiesInSelection,
  withTies,
} from "feature/exercisePlan/utils/tabTies";
import { TablatureViewer } from "feature/exercisePlan/views/PracticeSession/components/TablatureViewer";
import { ImportTablature } from "feature/songs/components/ImportTablature/ImportTablature";
import { InstrumentPicker } from "feature/tuner/components/InstrumentPicker";
import { useInstrumentPreferenceStore } from "feature/tuner/store/instrumentPreferenceStore";
import { AnimatePresence, motion } from "framer-motion";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import type { Translate } from "lib/i18n/translate";
import {
  LucideChevronsRight,
  LucideCopy,
  LucideEraser,
  LucideFileMusic,
  LucideMinus,
  LucideMonitor,
  LucidePlay,
  LucidePlus,
  LucideRedo2,
  LucideSquare,
  LucideTrash2,
  LucideTriangleAlert,
  LucideUndo2,
  LucideVolume2,
  LucideVolumeX,
} from "lucide-react";
import Head from "next/head";
import { useRouter } from "next/router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { Instrument } from "utils/audio/tunings";
import { tabStringNames } from "utils/audio/tunings";

type ArticulationType =
  | "isHammerOn"
  | "isPullOff"
  | "isAccented"
  | "isDead"
  | "isVibrato"
  | "isTap"
  | "isPalmMute"
  | "isBend";

const ARTICULATIONS: {
  type: ArticulationType;
  letter: string;
  label: string;
  activeClass: string;
}[] = [
  {
    type: "isHammerOn",
    letter: "H",
    label: "Hammer-on",
    activeClass: "bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/40",
  },
  {
    type: "isPullOff",
    letter: "P",
    label: "Pull-off",
    activeClass: "bg-red-500/20 text-red-400 ring-1 ring-red-500/40",
  },
  {
    type: "isAccented",
    letter: "A",
    label: "Accent",
    activeClass: "bg-orange-500/20 text-orange-400 ring-1 ring-orange-500/40",
  },
  {
    type: "isDead",
    letter: "X",
    label: "Muted note",
    activeClass: "bg-zinc-500/20 text-zinc-200 ring-1 ring-zinc-500/40",
  },
  {
    type: "isVibrato",
    letter: "V",
    label: "Vibrato",
    activeClass:
      "bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40",
  },
  {
    type: "isTap",
    letter: "T",
    label: "Tap",
    activeClass: "bg-purple-500/20 text-purple-400 ring-1 ring-purple-500/40",
  },
  {
    type: "isPalmMute",
    letter: "M",
    label: "Palm mute",
    activeClass: "bg-amber-600/20 text-amber-500 ring-1 ring-amber-600/40",
  },
  {
    type: "isBend",
    letter: "B",
    label: "Bend",
    activeClass: "bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/40",
  },
];

/**
 * One articulation switched on or off, with the flags that can't coexist kept
 * straight — a note is either hammered on or pulled off, never both.
 */
function withArticulation(
  note: TablatureNote,
  type: ArticulationType,
  on: boolean,
): TablatureNote {
  const next: TablatureNote = { ...note, [type]: on };

  if (type === "isHammerOn" && on) next.isPullOff = false;
  if (type === "isPullOff" && on) next.isHammerOn = false;
  if (type === "isBend") {
    if (on) {
      // Manual bends are authored as a plain whole-step shift — bendCurve is
      // reserved for the richer automation captured from GP imports.
      next.bendSemitones = 2;
      next.bendCurve = undefined;
    } else {
      next.bendSemitones = undefined;
      next.bendCurve = undefined;
      next.isPreBend = false;
      next.isRelease = false;
    }
  }

  return next;
}

// bendSemitones is expressed in semitones (1 = half step); alphaTab renders
// these as the familiar "1/4", "1/2", "full" bend labels on the tab.
const BEND_AMOUNTS: { value: number; short: string; label: string }[] = [
  { value: 0.5, short: "1/4", label: "Quarter-step bend (curl)" },
  { value: 1, short: "1/2", label: "Half-step bend" },
  { value: 2, short: "Full", label: "Whole-step bend" },
  { value: 3, short: "1½", label: "Step-and-a-half bend" },
  { value: 4, short: "2", label: "Two-step bend" },
];

/** Only a real direction survives an import — anything else means "not marked". */
function importedPickStroke(raw: unknown): { pickStroke?: PickStroke } {
  return raw === "down" || raw === "up" ? { pickStroke: raw } : {};
}

// Picking direction is a property of the whole beat — a chord is struck one
// way, not per string — so these apply to every beat the selection covers.
const PICK_STROKES: { value: PickStroke; label: string }[] = [
  { value: "down", label: "Down" },
  { value: "up", label: "Up" },
];

const QUICK_FRETS = [0, 1, 2, 3, 5, 7, 9, 12, 15, 17, 19, 22];

/** Trims float noise from triplet grids: 3.9999999999999982 → "4". */
function formatQuarters(quarters: number): string {
  return String(Number(quarters.toFixed(2)));
}

const DURATIONS: { value: number; short: string; label: string }[] = [
  { value: 4, short: "1/1", label: "Whole note" },
  { value: 2, short: "1/2", label: "Half note" },
  { value: 1, short: "1/4", label: "Quarter note" },
  { value: 0.5, short: "1/8", label: "Eighth note" },
  { value: 0.25, short: "1/16", label: "Sixteenth note" },
  { value: 0.125, short: "1/32", label: "Thirty-second note" },
];

/** A dotted note lasts half again as long — 1.5 quarter notes for a dotted quarter. */
const DOT_FACTOR = 1.5;

/** True when `duration` is a plain note value with a dot on it. */
function isDotted(duration: number): boolean {
  return DURATIONS.some(
    (d) => Math.abs(d.value * DOT_FACTOR - duration) < 1e-6,
  );
}

/** Reads a duration back as the note value it's drawn with. */
function durationLabel(duration: number, t?: Translate): string {
  const base = isDotted(duration) ? duration / DOT_FACTOR : duration;
  const match = DURATIONS.find((d) => Math.abs(d.value - base) < 1e-6);
  if (!match)
    return t
      ? t("tab_editor.n_quarters", { n: formatQuarters(duration) })
      : `${formatQuarters(duration)} quarter notes`;
  const name = t
    ? t(`tab_editor.durations.d${String(match.value).replace(".", "_")}`, match.label)
    : match.label;
  return isDotted(duration)
    ? t
      ? t("tab_editor.dotted_name", { name: name.toLowerCase() })
      : `Dotted ${name.toLowerCase()}`
    : name;
}

const STEP_OPTIONS: { value: number; title: string }[] = [
  { value: 8, title: "8 steps — eighth notes" },
  { value: 12, title: "12 steps — triplets" },
  { value: 16, title: "16 steps — sixteenth notes" },
  { value: 24, title: "24 steps — sextuplets" },
  { value: 32, title: "32 steps — thirty-second notes" },
];

const TIME_SIGNATURES: [number, number][] = [
  [4, 4],
  [3, 4],
  [2, 4],
  [5, 4],
  [6, 8],
  [7, 8],
];

const FRET_MAX = 24;
const HISTORY_LIMIT = 50;

// Same range the metronome offers (see Metronome/hooks/useMetronome).
const BPM_MIN = 40;
const BPM_MAX = 208;
const BPM_FALLBACK = 80;

const clampBpm = (value: number) => Math.max(BPM_MIN, Math.min(BPM_MAX, value));

const clampFret = (fret: number) => Math.max(0, Math.min(FRET_MAX, fret));

/**
 * Where a column's mark sits. A long note owns a wide column, and tab reads the
 * note as sounding at its *start*, so anything wider than a cell or so is
 * left-aligned rather than floating in the middle of its own duration.
 */
const beatCellAlign = (width: number) =>
  width > 44 ? "justify-start pl-2" : "justify-center";

// A wheel gesture fires a tick every few ms. Ticks on the same cell within this
// window collapse into a single history entry, so one flick of the wheel costs
// one undo instead of flooding the whole buffer.
const HISTORY_COALESCE_MS = 600;

// Row height of one string in the grid — keep in sync with the h-8 cells. Cell
// *widths* come from the beat's duration instead (see tabGridLayout).
const CELL_SIZE = 32;

function NoteDurationIcon({
  duration,
  size = 14,
}: {
  duration: number;
  size?: number;
}) {
  const dotted = isDotted(duration);
  const base = dotted ? duration / DOT_FACTOR : duration;
  // A half note and longer is written with an open notehead, and a whole note
  // carries no stem at all — the two things that tell a long note apart.
  const isOpen = base >= 2;
  const hasStem = base < 4;
  const flags = base >= 1 ? 0 : base >= 0.5 ? 1 : base >= 0.25 ? 2 : 3;

  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 16 16'
      fill='none'
      aria-hidden='true'>
      <ellipse
        cx='5.7'
        cy='12.1'
        rx='3'
        ry='2.1'
        fill={isOpen ? "none" : "currentColor"}
        stroke={isOpen ? "currentColor" : "none"}
        strokeWidth='1.3'
        transform='rotate(-20 5.7 12.1)'
      />
      {hasStem && (
        <path
          d='M8.5 12.1V1.8'
          stroke='currentColor'
          strokeWidth='1.2'
          strokeLinecap='round'
        />
      )}
      {Array.from({ length: flags }, (_, i) => (
        <path
          key={i}
          d={`M8.5 ${1.8 + i * 2.4}c2.5 0.9 3.4 2.4 2.7 4.6`}
          stroke='currentColor'
          strokeWidth='1.2'
          strokeLinecap='round'
        />
      ))}
      {dotted && <circle cx='11.5' cy='12.1' r='1.1' fill='currentColor' />}
    </svg>
  );
}

/** The rest of the same length — what an empty beat is drawn as. */
function RestIcon({
  duration,
  size = 14,
}: {
  duration: number;
  size?: number;
}) {
  const dotted = isDotted(duration);
  const base = dotted ? duration / DOT_FACTOR : duration;
  const flags = base >= 0.5 ? 1 : base >= 0.25 ? 2 : 3;

  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 16 16'
      fill='none'
      aria-hidden='true'>
      {base >= 2 ? (
        // Whole rest hangs under its ledger line, half rest sits on top of it.
        <>
          <rect
            x='4'
            y={base >= 4 ? 7 : 4}
            width='8'
            height='3'
            fill='currentColor'
          />
          <path
            d='M3 7h10'
            stroke='currentColor'
            strokeWidth='1.2'
            strokeLinecap='round'
          />
        </>
      ) : base >= 1 ? (
        <path
          d='M9.6 2.5 6.2 6.6l3 2.6-3.4 3.4c1.6-.6 3-.3 3.8.8'
          stroke='currentColor'
          strokeWidth='1.3'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      ) : (
        <>
          <path
            d='M10.6 3.4 6.2 12.8'
            stroke='currentColor'
            strokeWidth='1.2'
            strokeLinecap='round'
          />
          {Array.from({ length: flags }, (_, i) => (
            <circle
              key={i}
              cx={9.8 - i * 1.5}
              cy={4.2 + i * 3.1}
              r='1.6'
              fill='currentColor'
            />
          ))}
        </>
      )}
      {dotted && <circle cx='13.4' cy='11.6' r='1.1' fill='currentColor' />}
    </svg>
  );
}

/** The tie arc, as notation draws it between two noteheads. */
function TieIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 0.55}
      viewBox='0 0 16 9'
      fill='none'
      aria-hidden='true'>
      <path
        d='M1.5 2c3 5.5 10 5.5 13 0'
        stroke='currentColor'
        strokeWidth='1.8'
        strokeLinecap='round'
      />
    </svg>
  );
}

/** The fretting-hand fingers a note can be marked with: 1 = index … 4 = pinky. */
const FINGERS = [1, 2, 3, 4] as const;
type Finger = (typeof FINGERS)[number];

/** Note or rest, whichever the beat is — the glyph the rhythm lane shows. */
function BeatRhythmIcon({
  beat,
  size = 14,
}: {
  beat: TablatureBeat;
  size?: number;
}) {
  return isRestBeat(beat) ? (
    <RestIcon duration={beat.duration} size={size} />
  ) : (
    <NoteDurationIcon duration={beat.duration} size={size} />
  );
}

/** ⊓ (downstroke) and ⋁ (upstroke) — the picking symbols printed above a staff. */
function PickStrokeIcon({
  stroke,
  size = 12,
  className,
}: {
  stroke: PickStroke;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 12 12'
      fill='none'
      className={className}
      aria-hidden='true'>
      <path
        d={stroke === "down" ? "M2 9.5V2.5h8v7" : "M2 2.5 6 9.5l4-7"}
        stroke='currentColor'
        strokeWidth='1.6'
        strokeLinecap='round'
        strokeLinejoin='round'
      />
    </svg>
  );
}

/** A single cell of the editor grid: which beat, on which string. */
interface GridCell {
  measureIdx: number;
  beatIdx: number;
  stringIdx: number;
}

/**
 * The block a set of hit-tested cells adds up to. The first/last beat are read
 * from the outer measures only, so a drag that crosses a bar line takes the
 * whole of everything in between — the way a text selection does.
 */
function selectionOfCells(cells: GridCell[]): TabSelection {
  const measures = cells.map((cell) => cell.measureIdx);
  const startMeasure = Math.min(...measures);
  const endMeasure = Math.max(...measures);
  const beatsIn = (measureIdx: number) =>
    cells
      .filter((cell) => cell.measureIdx === measureIdx)
      .map((cell) => cell.beatIdx);

  return {
    startMeasure,
    startBeat: Math.min(...beatsIn(startMeasure)),
    endMeasure,
    endBeat: Math.max(...beatsIn(endMeasure)),
    startString: Math.min(...cells.map((cell) => cell.stringIdx)),
    endString: Math.max(...cells.map((cell) => cell.stringIdx)),
  };
}

function ToolbarIconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  active,
  hoverClass,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** "On" state (e.g. muted) — shown by the icon's colour, not a different face. */
  active?: boolean;
  hoverClass?: string;
}) {
  return (
    <Button
      type='button'
      variant='subtle'
      size='icon-sm'
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "disabled:opacity-30",
        active && "text-amber-300 hover:text-amber-200",
        hoverClass,
      )}>
      <Icon size={14} />
    </Button>
  );
}

type HistoryState = {
  entries: string[];
  idx: number;
  /** Identifies the gesture that wrote the newest entry, for coalescing. */
  lastKey: string | null;
  lastAt: number;
};

const EMPTY_HISTORY: HistoryState = {
  entries: [],
  idx: -1,
  lastKey: null,
  lastAt: 0,
};

export default function TabEditor() {
  const router = useRouter();
  const { t } = useTranslation("library");
  const { isElectron } = useElectronWindowControls();
  const [measures, setMeasures] = useState<TablatureMeasure[]>([
    createMeasure(),
  ]);
  // What the tab is written for — a bass tab has four rows, G on top.
  const [instrument, setInstrument] = useState<Instrument>("guitar");
  // The tuning the tab is written in — names the rows and pitches the playback.
  const [tuningId, setTuningId] = useState<string | undefined>(undefined);
  const tuning = resolveTabEditorTuning(instrument, tuningId);
  // String 1 (top row) = the highest string.
  const stringLabels = useMemo(() => tabStringNames(tuning), [tuning]);
  const stringCount = stringLabels.length;
  const [bpm, setBpm] = useState(BPM_FALLBACK);
  // Holds what's literally in the BPM field while it's being typed, so the box
  // can sit empty or half-typed ("12" on the way to "120") instead of snapping
  // to a fallback on every keystroke. Null = not editing, show `bpm`.
  const [bpmDraft, setBpmDraft] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [selectedCell, setSelectedCell] = useState<{
    measureIdx: number;
    beatIdx: number;
    stringIdx: number;
  } | null>(null);
  const [isGpModalOpen, setIsGpModalOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const gridScrollRef = React.useRef<HTMLDivElement>(null);
  // Filled in by the preview: parks its viewport at a given beat.
  const previewScrollToBeatRef = React.useRef<
    ((beat: number, keepVisibleBeat?: number | null) => void) | null
  >(null);
  // Where a drag-select started, in viewport coordinates.
  const selectionStartRef = React.useRef<{ x: number; y: number } | null>(null);
  // A dragged (or shift-clicked) block of cells, which may run across bar lines.
  // Null means "just the cell in `selectedCell`" — see `selection` below.
  const [activeSelection, setActiveSelection] = useState<TabSelection | null>(
    null,
  );
  const [clipboard, setClipboard] = useState<{
    beats: TablatureBeat[];
    baseStringIdx: number;
  } | null>(null);
  const [history, setHistory] = useState<HistoryState>(EMPTY_HISTORY);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "info" | "success" | "error";
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  /**
   * What every edit applies to: the dragged block when there is one, otherwise
   * the single clicked cell. Commands don't have to care which it was — "set a
   * half note", "mark a downstroke" and "add a palm mute" all take a selection.
   */
  const selection = React.useMemo<TabSelection | null>(
    () =>
      activeSelection ?? (selectedCell ? cellSelection(selectedCell) : null),
    [activeSelection, selectedCell],
  );

  const showToast = useCallback(
    (message: string, type: "info" | "success" | "error" = "info") => {
      setToast({ message, type });
      setTimeout(() => setToast(null), 2000);
    },
    [setToast],
  );

  // Mirrors `measures` for callers that run outside React's render cycle — the
  // native wheel listener fires faster than we re-render, so consecutive ticks
  // have to build on each other's result rather than on a stale closure.
  const measuresRef = React.useRef(measures);
  useEffect(() => {
    measuresRef.current = measures;
  }, [measures]);

  /**
   * Records a snapshot. `coalesceKey` folds a burst of edits from one gesture
   * into a single entry: repeated calls with the same key inside
   * HISTORY_COALESCE_MS overwrite the newest entry instead of appending.
   */
  const saveHistory = useCallback(
    (newMeasures: TablatureMeasure[], coalesceKey?: string) => {
      const serialized = JSON.stringify(newMeasures);
      const now = Date.now();

      setHistory((prev) => {
        if (prev.entries[prev.idx] === serialized) return prev;

        const entries = prev.entries.slice(0, prev.idx + 1);
        const canCoalesce =
          coalesceKey != null &&
          coalesceKey === prev.lastKey &&
          entries.length > 1 &&
          now - prev.lastAt < HISTORY_COALESCE_MS;

        if (canCoalesce) entries[entries.length - 1] = serialized;
        else entries.push(serialized);
        if (entries.length > HISTORY_LIMIT) entries.shift();

        return {
          entries,
          idx: entries.length - 1,
          lastKey: coalesceKey ?? null,
          lastAt: now,
        };
      });
    },
    [],
  );

  /**
   * The single write path for the tablature: state, the ref mirror and history
   * always move together, so no edit can silently skip undo. Ties are settled
   * on the way in — an edit that re-frets, moves or deletes a held note takes
   * its ties along, so no command has to look after them itself.
   */
  const commit = useCallback(
    (edited: TablatureMeasure[], coalesceKey?: string) => {
      const newMeasures = settleTies(edited);
      measuresRef.current = newMeasures;
      setMeasures(newMeasures);
      saveHistory(newMeasures, coalesceKey);
    },
    [saveHistory],
  );

  const canUndo = history.idx > 0;
  const canRedo = history.idx < history.entries.length - 1;

  const undo = useCallback(() => {
    if (history.idx <= 0) return;
    const previous = JSON.parse(history.entries[history.idx - 1]);
    measuresRef.current = previous;
    setMeasures(previous);
    setHistory((prev) => ({ ...prev, idx: prev.idx - 1, lastKey: null }));
  }, [history]);

  const redo = useCallback(() => {
    if (history.idx >= history.entries.length - 1) return;
    const next = JSON.parse(history.entries[history.idx + 1]);
    measuresRef.current = next;
    setMeasures(next);
    setHistory((prev) => ({ ...prev, idx: prev.idx + 1, lastKey: null }));
  }, [history]);

  const editId =
    typeof router.query.edit === "string" ? router.query.edit : null;
  // Which exercise the editor has been seeded for — `false` until the first
  // restore lands. Holding the id rather than a "loaded yet?" flag means that
  // moving between exercises re-seeds instead of leaving the previous tab on
  // screen under the new exercise's name.
  const [seededFor, setSeededFor] = useState<string | null | false>(false);
  const isSeeded = seededFor === editId;

  // Restore whichever tab the editor should be showing, so navigating away and
  // back (e.g. a round-trip to the publish page) doesn't wipe it. A draft only
  // counts when it belongs to the exercise in `?edit=`; otherwise edit mode
  // reads the exercise's saved tablature, which is what stops "Save changes"
  // from blanking a tab after a refresh, or after a save cleared the draft.
  // Waits for the router so `editId` is settled before either one is chosen.
  useEffect(() => {
    let cancelled = false;

    const seed = (
      initial: TablatureMeasure[],
      tabInstrument: Instrument,
      tabTuningId?: string | null,
    ) => {
      if (cancelled) return;
      measuresRef.current = initial;
      setMeasures(initial);
      setInstrument(tabInstrument);
      setTuningId(tabTuningId ?? undefined);
      setHistory({
        entries: [JSON.stringify(initial)],
        idx: 0,
        lastKey: null,
        lastAt: 0,
      });
      setSeededFor(editId);
    };

    const restore = () => {
      if (!router.isReady || isSeeded) return;

      const draft = readTabEditorDraft(editId);
      if (draft && draft.length > 0) {
        seed(
          draft,
          readTabEditorDraftInstrument(editId) ?? "guitar",
          readTabEditorDraftTuningId(editId),
        );
        return;
      }
      if (!editId) {
        // A new tab starts on whatever the player plays.
        seed([createMeasure()], useInstrumentPreferenceStore.getState().instrument);
        return;
      }
      getCommunityExerciseById(editId).then((exercise) => {
        const saved = exercise?.tablature ?? [];
        seed(
          saved.length > 0 ? saved : [createMeasure()],
          exercise?.instrument ?? "guitar",
          exercise?.tuningId,
        );
      });
    };

    restore();

    return () => {
      cancelled = true;
    };
  }, [router.isReady, editId, isSeeded]);

  // Keep the draft in sync so a round-trip to the publish page (or a refresh)
  // preserves the user's work. Gated on the seeded state (state, not a ref) so
  // the initial render's run is skipped — otherwise it would overwrite the
  // saved draft with the default measures before the restore is committed.
  useEffect(() => {
    if (!isSeeded) return;
    saveTabEditorDraft(editId, measures, instrument, tuning.id);
  }, [isSeeded, editId, measures, instrument, tuning.id]);

  // One track, sounding as the instrument it's written for, in its tuning.
  const audioTracks = useMemo(
    () => [
      {
        id: "main",
        measures,
        volume: 1,
        isMuted,
        trackType: instrument,
        tuningOffsets: tuning.offsets,
      },
    ],
    [measures, isMuted, instrument, tuning.offsets],
  );
  useTablatureAudio({
    tracks: audioTracks,
    bpm,
    isPlaying,
    startTime,
  });

  /**
   * Switches what the tab is written for. Going to bass is refused while
   * strings 5–6 still hold notes: a bass tab has nowhere to draw them, and
   * dropping them here would leave undo restoring notes the grid can't show.
   */
  const changeInstrument = (next: Instrument) => {
    if (next === instrument) return;
    const outOfRange = measures.reduce(
      (count, measure) =>
        count +
        measure.beats.reduce(
          (beatCount, beat) =>
            beatCount +
            beat.notes.filter((note) => note.string > TAB_EDITOR_STRING_COUNT[next])
              .length,
          0,
        ),
      0,
    );
    if (outOfRange > 0) {
      showToast(t("tab_editor.bass_blocked", { count: outOfRange }), "error");
      return;
    }
    setInstrument(next);
    // Each instrument has its own presets — start the new one on its standard.
    setTuningId(undefined);
    setSelectedCell(null);
    setActiveSelection(null);
  };

  const startPlayback = () => {
    setStartTime(Date.now());
    setIsPlaying(true);
  };

  const commitBpmDraft = () => {
    const parsed = parseInt(bpmDraft ?? "", 10);
    if (!Number.isNaN(parsed)) setBpm(clampBpm(parsed));
    setBpmDraft(null);
  };

  const nudgeBpm = (delta: number) => {
    setBpmDraft(null);
    setBpm((current) => clampBpm(current + delta));
  };

  const processImportText = useCallback((text: string) => {
    try {
      let cleanText = text.trim();
      if (cleanText.includes("tablature:")) {
        const startIndex = cleanText.indexOf("[");
        const endIndex = cleanText.lastIndexOf("]");
        if (startIndex !== -1 && endIndex !== -1) {
          cleanText = cleanText.substring(startIndex, endIndex + 1);
        }
      }

      if (cleanText.endsWith(",")) {
        cleanText = cleanText.slice(0, -1).trim();
      }

      const parseValue = (raw: string) => {
        return new Function(`return (${raw})`)();
      };

      const parsed = parseValue(cleanText);
      if (!Array.isArray(parsed)) return null;

      let processedMeasures: TablatureMeasure[] = [];
      const isAlreadyMeasures = parsed.length > 0 && "beats" in parsed[0];

      if (isAlreadyMeasures) {
        processedMeasures = parsed.map((m) => ({
          timeSignature: m.timeSignature || [4, 4],
          beats: (m.beats || []).map((b: any) => ({
            duration: b.duration || 0.25,
            ...importedPickStroke(b.pickStroke),
            notes: (b.notes || []).map(importedTabNote),
            ...importedTies(b.ties),
          })),
        }));
      } else {
        const BEATS_PER_MEASURE = 16;
        for (let i = 0; i < parsed.length; i += BEATS_PER_MEASURE) {
          const beatsInMeasure = parsed
            .slice(i, i + BEATS_PER_MEASURE)
            .map((b: any) => ({
              duration: b.duration || 0.25,
              ...importedPickStroke(b.pickStroke),
              notes: (b.notes || []).map(importedTabNote),
              ...importedTies(b.ties),
            }));

          while (beatsInMeasure.length < BEATS_PER_MEASURE) {
            beatsInMeasure.push({ duration: 0.25, notes: [] });
          }

          processedMeasures.push({
            timeSignature: [4, 4],
            beats: beatsInMeasure,
          });
        }
      }
      return processedMeasures;
    } catch {
      return null;
    }
  }, []);

  const handleGpImported = useCallback(
    (
      importedMeasures: TablatureMeasure[],
      fileName: string,
      tempo: number,
      trackName: string,
      trackInstrument: Instrument,
      openStringMidi?: number[],
    ) => {
      if (!importedMeasures || importedMeasures.length === 0) {
        showToast(t("tab_editor.no_track_notes"), "error");
        return;
      }
      commit(importedMeasures);
      setInstrument(trackInstrument);
      setTuningId(tabEditorTuningFromFile(openStringMidi, trackInstrument).id);
      if (tempo > 0) setBpm(Math.round(tempo));
      setSelectedCell(null);
      setActiveSelection(null);
      showToast(t("tab_editor.loaded", { track: trackName, file: fileName }), "success");
    },
    [commit, showToast, t],
  );

  const stopPlayback = () => {
    setIsPlaying(false);
    setStartTime(null);
  };

  const addMeasure = () => {
    // Inherit the last measure's signature and grid — a 3/4 piece shouldn't
    // sprout a 4/4 bar at the end.
    const last = measures[measures.length - 1];
    commit([
      ...measures,
      createMeasure(
        last?.timeSignature ?? DEFAULT_TIME_SIGNATURE,
        last?.beats.length ?? DEFAULT_STEPS,
      ),
    ]);
  };

  const regridAt = (
    mIdx: number,
    timeSignature: [number, number],
    steps: number,
  ) => {
    commit(
      measures.map((m, i) =>
        i === mIdx ? regridMeasure(m, timeSignature, steps) : m,
      ),
    );
    if (selectedCell?.measureIdx === mIdx && selectedCell.beatIdx >= steps) {
      setSelectedCell({ ...selectedCell, beatIdx: steps - 1 });
    }
  };

  const updateMeasureSteps = (mIdx: number, steps: number) => {
    regridAt(mIdx, measures[mIdx].timeSignature, steps);
    showToast(t("tab_editor.measure_steps", { n: mIdx + 1, steps }), "info");
  };

  const updateTimeSignature = (
    mIdx: number,
    timeSignature: [number, number],
  ) => {
    const current = measures[mIdx].timeSignature;
    if (current[0] === timeSignature[0] && current[1] === timeSignature[1])
      return;
    regridAt(mIdx, timeSignature, measures[mIdx].beats.length);
    showToast(
      t("tab_editor.measure_ts", {
        n: mIdx + 1,
        ts: `${timeSignature[0]}/${timeSignature[1]}`,
      }),
      "info",
    );
  };

  const removeMeasure = (index: number) => {
    if (measures.length > 1) {
      commit(measures.filter((_, i) => i !== index));
      setSelectedCell(null);
      setActiveSelection(null);
    }
  };

  const clearAll = () => setIsClearConfirmOpen(true);

  const confirmClearAll = () => {
    commit([createMeasure()]);
    setSelectedCell(null);
    setActiveSelection(null);
    setIsClearConfirmOpen(false);
  };

  // Boolean articulation flags that default to false/undefined — stripped from
  // the export when unset so pasted code stays readable instead of every beat
  // spelling out every flag it doesn't use.
  const NOTE_BOOLEAN_FLAGS = new Set([
    "isAccented",
    "isHammerOn",
    "isPullOff",
    "isDead",
    "isVibrato",
    "isTap",
    "isPalmMute",
    "isBend",
    "isPreBend",
    "isRelease",
  ]);

  /**
   * Copies the tab as a `tablature: [...]` TypeScript snippet, ready to paste
   * into an Exercise's `tablature` field (or a song guide's `riffPreview.measures`).
   * Only wholly-empty measures are dropped — every beat inside a measure that
   * has at least one note is kept as-is, rests included, since each beat is a
   * fixed-duration grid slot and dropping one would shift everything after it.
   */
  const copyCode = () => {
    const cleanMeasures = measures.filter((m) =>
      m.beats.some((b) => b.notes.length > 0),
    );

    if (cleanMeasures.length === 0) {
      showToast(t("tab_editor.nothing_export"), "error");
      return;
    }

    const formattedCode = `tablature: ${JSON.stringify(
      cleanMeasures,
      (key, value) =>
        NOTE_BOOLEAN_FLAGS.has(key) ? value || undefined : value,
      2,
    )},`;

    navigator.clipboard
      .writeText(formattedCode)
      .then(() => showToast(t("tab_editor.copied_code"), "success"))
      .catch(() => showToast(t("tab_editor.copy_failed"), "error"));
  };

  /**
   * Re-times every selected beat, one measure at a time. A longer note eats the
   * beats after it and a shorter one leaves rests behind, so each bar keeps
   * filling its time signature — see setBeatsDuration.
   *
   * Beats shift around underneath, so the cursor is pulled back inside the
   * measure afterwards and the block selection is dropped.
   */
  const applyDurationToSelection = useCallback(
    (duration: number) => {
      if (!selection) return;
      const current = measuresRef.current;

      const next = current.map((measure, measureIdx) => {
        const indices = selectedBeatIndices(current, selection, measureIdx);
        return indices.length === 0
          ? measure
          : setBeatsDuration(measure, indices, duration);
      });

      commit(next);
      setActiveSelection(null);
      setSelectedCell((cell) =>
        cell
          ? {
              ...cell,
              beatIdx: Math.min(
                cell.beatIdx,
                (next[cell.measureIdx]?.beats.length ?? 1) - 1,
              ),
            }
          : cell,
      );
    },
    [commit, selection],
  );

  /** Adds or removes the dot on the selected beats (a dotted note lasts 1.5×). */
  const toggleDotOnSelection = useCallback(() => {
    if (!selection) return;
    const refs = selectionBeatRefs(measuresRef.current, selection);
    const first = refs[0]
      ? measuresRef.current[refs[0].measureIdx].beats[refs[0].beatIdx]
      : null;
    if (!first) return;

    applyDurationToSelection(
      isDotted(first.duration)
        ? first.duration / DOT_FACTOR
        : first.duration * DOT_FACTOR,
    );
  }, [applyDurationToSelection, selection]);

  /** Turns the selected beats into rests — same length, no notes. */
  const restSelection = useCallback(() => {
    if (!selection) return;
    const current = measuresRef.current;

    commit(
      current.map((measure, measureIdx) => {
        const indices = selectedBeatIndices(current, selection, measureIdx);
        return indices.length === 0 ? measure : restBeatsAt(measure, indices);
      }),
    );
  }, [commit, selection]);

  /**
   * Re-grid every measure so one step equals `duration`. The step count is
   * derived per measure from its own signature, which is what keeps each bar the
   * right length — setting the duration alone (the old behaviour) turned a
   * 16-step 4/4 bar into 16 quarter notes, i.e. four bars of material.
   */
  const applyGridResolution = (duration: number) => {
    commit(
      measures.map((m) =>
        regridMeasure(
          m,
          m.timeSignature,
          stepsForDuration(m.timeSignature, duration),
        ),
      ),
    );
  };

  /**
   * Pads one measure back out to its own time signature with rests, leaving
   * every note exactly where it sits. This is the repair for tabs written
   * before beat lengths were kept in step with the bar: their rests are too
   * short, so the bar ends early and drags everything after it along.
   *
   * A bar whose *notes* overflow can't be fixed this way — which note to lose
   * is the user's call, so it's left alone and said out loud.
   */
  const fixMeasureLength = (mIdx: number) => {
    const next = measuresRef.current.map((measure, i) =>
      i === mIdx ? fitMeasureToTimeSignature(measure) : measure,
    );
    if (!isMeasureComplete(next[mIdx])) {
      showToast(
        t("tab_editor.measure_overflow", { n: mIdx + 1 }),
        "error",
      );
      return;
    }
    commit(next);
    showToast(t("tab_editor.measure_filled", { n: mIdx + 1 }), "success");
  };

  /** The same repair across the whole tab — what an older tab usually needs,
   *  since a rest that was a beat short repeats everywhere the riff does. */
  const fixAllMeasureLengths = () => {
    const current = measuresRef.current;
    const broken = current.filter((m) => !isMeasureComplete(m)).length;
    const next = current.map((measure) => fitMeasureToTimeSignature(measure));
    const fixed = broken - next.filter((m) => !isMeasureComplete(m)).length;

    if (fixed === 0) {
      showToast(
        t("tab_editor.measures_overflow", { count: broken }),
        "error",
      );
      return;
    }

    commit(next);
    showToast(
      fixed < broken
        ? t("tab_editor.padded_some", { count: fixed, fixed, left: broken - fixed })
        : t("tab_editor.padded", { count: fixed }),
      "success",
    );
  };

  /** Writes a fret into one cell, adding the note when the cell was empty. */
  const updateFret = useCallback(
    (measureIdx: number, beatIdx: number, stringIdx: number, fret: number) => {
      const current = measuresRef.current;
      const beat = current[measureIdx]?.beats[beatIdx];
      if (!beat) return;

      const string = stringIdx + 1;
      const notes = beat.notes.some((n) => n.string === string)
        ? beat.notes.map((n) =>
            n.string === string ? { ...n, fret: clampFret(fret) } : n,
          )
        : [...beat.notes, { string, fret: clampFret(fret) }];

      commit(
        current.map((measure, mIdx) =>
          mIdx !== measureIdx
            ? measure
            : {
                ...measure,
                beats: measure.beats.map((b, bIdx) =>
                  bIdx !== beatIdx ? b : { ...b, notes },
                ),
              },
        ),
      );
    },
    [commit],
  );

  /**
   * Sets or clears one articulation on every note the selection covers. The
   * whole block moves together: if they all already carry it the press takes it
   * off, otherwise everyone gets it — the same toggle the picking buttons use,
   * so a mixed selection lands on "all on" in one press instead of flipping
   * each note against the others.
   */
  const toggleArticulationOnSelection = useCallback(
    (type: ArticulationType) => {
      if (!selection) return;
      const current = measuresRef.current;

      const { firstString, lastString } = normalizeSelection(selection);
      const notes = selectionBeatRefs(current, selection).flatMap((ref) =>
        current[ref.measureIdx].beats[ref.beatIdx].notes.filter(
          (note) =>
            note.string - 1 >= firstString && note.string - 1 <= lastString,
        ),
      );
      if (notes.length === 0) {
        // A muted note has no fret to type first, so on an empty cell the
        // press writes the x itself.
        if (type === "isDead" && selectedCell && isSingleCell(selection)) {
          const { measureIdx, beatIdx, stringIdx } = selectedCell;
          commit(
            current.map((measure, mIdx) =>
              mIdx !== measureIdx
                ? measure
                : {
                    ...measure,
                    beats: measure.beats.map((b, bIdx) =>
                      bIdx !== beatIdx
                        ? b
                        : {
                            ...b,
                            notes: [
                              ...b.notes,
                              { string: stringIdx + 1, fret: 0, isDead: true },
                            ],
                          },
                    ),
                  },
            ),
          );
        }
        return;
      }

      const enable = !notes.every((note) => note[type]);
      commit(
        mapSelectedNotes(current, selection, (note) =>
          withArticulation(note, type, enable),
        ),
      );
    },
    [commit, selection, selectedCell],
  );

  /**
   * The Tie button (and L, as in Guitar Pro): holds the note before the
   * selection on through it, or unties a selection that holds one.
   */
  const toggleTieOnSelection = useCallback(() => {
    if (!selection) return;
    const current = measuresRef.current;
    const next = toggleTiesInSelection(current, selection);
    if (next !== current) commit(next);
  }, [commit, selection]);

  // Fret nudging with the wheel. React registers `wheel` as a passive listener
  // at the root, so an onWheel prop can never preventDefault the page scroll —
  // it has to be a native listener with { passive: false }. One listener on the
  // grid container covers every cell via event delegation.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return undefined;

    const onWheel = (e: WheelEvent) => {
      // Horizontal gesture: that's the tab strip being scrolled, not a fret nudge.
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

      const cell = (e.target as HTMLElement).closest<HTMLElement>(
        "[data-bidx]",
      );
      const measureEl = cell?.closest<HTMLElement>("[data-midx]");
      if (!cell || !measureEl) return;

      const mIdx = Number(measureEl.dataset.midx);
      const bIdx = Number(cell.dataset.bidx);
      const sIdx = Number(cell.dataset.sidx);

      const current = measuresRef.current;
      const note = current[mIdx]?.beats[bIdx]?.notes.find(
        (n) => n.string === sIdx + 1,
      );
      // Empty cell: leave the wheel alone so the page still scrolls over it.
      if (!note) return;

      const fret = Math.max(
        0,
        Math.min(FRET_MAX, note.fret + (e.deltaY < 0 ? 1 : -1)),
      );
      e.preventDefault();
      if (fret === note.fret) return;

      const next = current.map((m, i) =>
        i !== mIdx
          ? m
          : {
              ...m,
              beats: m.beats.map((b, j) =>
                j !== bIdx
                  ? b
                  : {
                      ...b,
                      notes: b.notes.map((n) =>
                        n.string === sIdx + 1 ? { ...n, fret } : n,
                      ),
                    },
              ),
            },
      );
      commit(next, `wheel:${mIdx}:${bIdx}:${sIdx}`);
    };

    grid.addEventListener("wheel", onWheel, { passive: false });
    return () => grid.removeEventListener("wheel", onWheel);
  }, [commit]);

  /**
   * What the grid has selected, in the preview's coordinates — a drag selection
   * maps to its whole rectangle, a click to the single cell. The preview marks
   * this on the board, so the note being edited is findable up there too.
   */
  const previewSelection = React.useMemo(() => {
    if (!selection) return null;
    const {
      firstMeasure,
      firstBeat,
      lastMeasure,
      lastBeat,
      firstString,
      lastString,
    } = normalizeSelection(selection);

    const range = beatRangeForSpan(
      measures,
      firstMeasure,
      firstBeat,
      lastMeasure,
      lastBeat,
    );
    if (!range) return null;

    // The grid indexes strings from 0 (high e); the board numbers them 1–6.
    return {
      ...range,
      startString: firstString + 1,
      endString: lastString + 1,
    };
  }, [selection, measures]);

  /**
   * Mirrors the grid's horizontal scroll onto the live preview: whatever beat
   * sits at the left edge of the tab strip is put at the left edge of the
   * preview. Measure boxes are read from the DOM rather than recomputed from
   * cell widths, so measure separators and per-measure step counts are already
   * baked into the numbers.
   *
   * The board fits fewer beats than the grid, so the selection is passed along
   * as a "keep this on screen" hint — otherwise clicking a cell on the right of
   * the strip would mark a spot the preview isn't showing.
   */
  const syncPreviewScroll = useCallback(() => {
    const scroller = gridScrollRef.current;
    const content = gridRef.current;
    const scrollPreview = previewScrollToBeatRef.current;
    // While playing, the preview follows the playback cursor — leave it alone.
    if (!scroller || !content || !scrollPreview || isPlaying) return;

    const contentLeft = content.getBoundingClientRect().left;
    const boxes = measures.map((_, mIdx) => {
      const el = document.getElementById(`measure-grid-${mIdx}`);
      if (!el) return { left: 0, width: 0 };
      const rect = el.getBoundingClientRect();
      return { left: rect.left - contentLeft, width: rect.width };
    });

    scrollPreview(
      beatAtScrollLeft(scroller.scrollLeft, measures, boxes),
      previewSelection?.startBeat ?? null,
    );
  }, [isPlaying, measures, previewSelection]);

  // One rAF per frame at most: a scroll gesture fires far more events than the
  // preview can repaint, and each sync reads layout for every measure.
  useEffect(() => {
    const scroller = gridScrollRef.current;
    if (!scroller) return undefined;

    let frame: number | null = null;
    const onScroll = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        syncPreviewScroll();
      });
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [syncPreviewScroll]);

  // Editing the tab resets the preview's viewport, and moving the selection can
  // pull it out of view (syncPreviewScroll is rebuilt whenever either changes),
  // so re-apply the scroll position afterwards — otherwise each keystroke snaps
  // the preview back to bar 1 while the grid stays where the user left it.
  useEffect(() => {
    syncPreviewScroll();
  }, [syncPreviewScroll]);

  /** Clears the notes the selection covers — one cell, or a whole block. */
  const clearSelectedNotesInGrid = useCallback(() => {
    if (!selection) return;
    commit(clearSelectedNotes(measuresRef.current, selection));
  }, [commit, selection]);

  /**
   * Drops the clipboard in beat by beat from the cursor, running on into the
   * measures that follow. Each pasted beat is re-timed through the same rule
   * the note-value buttons use, so pasting a half note takes over the beats it
   * covers instead of stretching the bar past its time signature.
   */
  const handlePasteAtCursor = useCallback(
    (rightClickCell?: GridCell | null) => {
      const target = rightClickCell || selectedCell;
      if (!clipboard || !target) return;

      let next = measuresRef.current;
      const stringOffset = target.stringIdx - clipboard.baseStringIdx;
      let measureIdx = target.measureIdx;
      let beatIdx = target.beatIdx;

      for (const beat of clipboard.beats) {
        while (
          measureIdx < next.length &&
          beatIdx >= next[measureIdx].beats.length
        ) {
          beatIdx -= next[measureIdx].beats.length;
          measureIdx += 1;
        }
        if (measureIdx >= next.length) break;

        const targetBeat = next[measureIdx].beats[beatIdx];
        const notes = [...targetBeat.notes];
        let ties = targetBeat.ties ?? [];
        beat.notes.forEach((note) => {
          const string = note.string + stringOffset;
          if (string < 1 || string > stringCount) return;
          const existing = notes.findIndex((n) => n.string === string);
          const pasted = { ...note, string };
          if (existing > -1) notes[existing] = pasted;
          else notes.push(pasted);
          ties = ties.filter((tie) => tie.string !== string);
        });
        // A pasted tie holds whatever now rings before it — commit re-frets it.
        (beat.ties ?? []).forEach((tie) => {
          const string = tie.string + stringOffset;
          if (string < 1 || string > stringCount) return;
          const existing = notes.findIndex((n) => n.string === string);
          if (existing > -1) notes.splice(existing, 1);
          ties = [...ties.filter((held) => held.string !== string), { ...tie, string }];
        });

        // The pasted beat brings its own picking with it — copying a run of
        // alternate picking and dropping it elsewhere should keep the ⊓ / ⋁.
        const { pickStroke: _replaced, ...rest } = targetBeat;
        const written = withTies(
          beat.pickStroke
            ? { ...rest, notes, pickStroke: beat.pickStroke }
            : { ...rest, notes },
          ties,
        );

        const targetMeasure = measureIdx;
        const targetBeatIdx = beatIdx;
        next = next.map((measure, mIdx) =>
          mIdx !== targetMeasure
            ? measure
            : setBeatsDuration(
                {
                  ...measure,
                  beats: measure.beats.map((b, bIdx) =>
                    bIdx === targetBeatIdx ? written : b,
                  ),
                },
                [targetBeatIdx],
                beat.duration,
              ),
        );
        beatIdx += 1;
      }

      commit(next);
      showToast(t("tab_editor.pattern_applied"), "success");
    },
    [clipboard, selectedCell, stringCount, commit, showToast, t],
  );

  const handleCopySelection = useCallback(() => {
    if (!selection) return;
    const { firstString, lastString } = normalizeSelection(selection);

    // Beats are flattened in playing order, so a selection that runs over a bar
    // line pastes back as one continuous run.
    const inRange = (item: { string: number }) =>
      item.string - 1 >= firstString && item.string - 1 <= lastString;
    const beats = selectionBeatRefs(measures, selection).map((ref) => {
      const beat = measures[ref.measureIdx].beats[ref.beatIdx];
      return withTies(
        { ...beat, notes: beat.notes.filter(inRange) },
        (beat.ties ?? []).filter(inRange),
      );
    });
    if (beats.length === 0) return;

    setClipboard({
      beats: JSON.parse(JSON.stringify(beats)),
      baseStringIdx: firstString,
    });
    showToast(
      t("tab_editor.copied_beats", { count: beats.length }),
      "success",
    );
    setContextMenu(null);
  }, [selection, measures, showToast, setClipboard, setContextMenu, t]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    commit(clearSelectedNotes(measuresRef.current, selection));
    showToast(t("tab_editor.selection_cleared"), "info");
    setContextMenu(null);
  }, [selection, commit, showToast, setContextMenu, t]);

  /**
   * What a picking command applies to: every beat the selection covers, which
   * for a plain click is the one beat under the cursor. Strings don't matter —
   * a pick stroke belongs to the beat, not to one note in it.
   */
  const pickStrokeRefs = React.useMemo(
    () => selectionBeatRefs(measures, selection),
    [measures, selection],
  );

  const selectedPickStroke = React.useMemo(
    () => pickStrokeOfRefs(measures, pickStrokeRefs),
    [measures, pickStrokeRefs],
  );

  const applyPickStroke = useCallback(
    (stroke: PickStroke) => {
      if (pickStrokeRefs.length === 0) return;
      commit(togglePickStroke(measuresRef.current, pickStrokeRefs, stroke));
    },
    [commit, pickStrokeRefs],
  );

  const removePickStroke = useCallback(() => {
    if (pickStrokeRefs.length === 0) return;
    commit(clearPickStroke(measuresRef.current, pickStrokeRefs));
  }, [commit, pickStrokeRefs]);

  /** Cycles one beat through ⊓ → ⋁ → nothing — what the lane above the grid does. */
  const cycleBeatPickStroke = useCallback(
    (mIdx: number, bIdx: number) => {
      const refs = [{ measureIdx: mIdx, beatIdx: bIdx }];
      const current = measuresRef.current[mIdx]?.beats[bIdx]?.pickStroke;
      commit(
        current === "up"
          ? clearPickStroke(measuresRef.current, refs)
          : togglePickStroke(
              measuresRef.current,
              refs,
              current === "down" ? "up" : "down",
            ),
      );
    },
    [commit],
  );

  /**
   * Fills the selection with alternate picking. A single selected beat means
   * "no range picked yet", so the whole measure gets the treatment — that's the
   * common case: mark a bar as alternate picked and move on.
   */
  const applyAlternatePicking = useCallback(() => {
    if (!selection || pickStrokeRefs.length === 0) return;
    const current = measuresRef.current;
    const singleBeat = pickStrokeRefs.length === 1;
    const measureIdx = pickStrokeRefs[0].measureIdx;

    const refs = singleBeat
      ? (current[measureIdx]?.beats ?? []).map((_, beatIdx) => ({
          measureIdx,
          beatIdx,
        }))
      : pickStrokeRefs;

    commit(alternatePickStrokes(current, refs));
    showToast(
      singleBeat
        ? t("tab_editor.alt_measure", { n: measureIdx + 1 })
        : t("tab_editor.alt_selection"),
      "info",
    );
  }, [commit, selection, pickStrokeRefs, showToast, t]);

  /**
   * Grows (or shrinks) the block by `delta` beats from its far end, walking
   * over bar lines — Shift + ← / →, and what a shift-click lands on.
   */
  const extendSelection = useCallback(
    (delta: number) => {
      if (!selectedCell) return;

      setActiveSelection((previous) => {
        const base = previous ?? cellSelection(selectedCell);
        const current = measuresRef.current;
        let measureIdx = base.endMeasure;
        let beatIdx = base.endBeat + delta;

        while (beatIdx < 0 && measureIdx > 0) {
          measureIdx -= 1;
          beatIdx += current[measureIdx].beats.length;
        }
        while (
          beatIdx >= (current[measureIdx]?.beats.length ?? 0) &&
          measureIdx + 1 < current.length
        ) {
          beatIdx -= current[measureIdx].beats.length;
          measureIdx += 1;
        }

        return {
          ...base,
          endMeasure: measureIdx,
          endBeat: Math.max(
            0,
            Math.min(beatIdx, (current[measureIdx]?.beats.length ?? 1) - 1),
          ),
        };
      });
    },
    [selectedCell],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (isGpModalOpen || isClearConfirmOpen) return;

      // Text fields own their keystrokes. This listener lives on window, so
      // without the guard the digits typed into BPM (or the fret box) would
      // *also* be written into the selected cell, and Backspace would wipe the
      // note instead of a character.
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable
      )
        return;

      // Every Ctrl/Cmd chord is handled here and nowhere else. Without this
      // gate the single-letter branches below would swallow them — Ctrl+V used
      // to toggle vibrato instead of pasting, Ctrl+A set an accent while the
      // browser selected the page, and so on for Ctrl+P/D/T.
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case "z":
            e.preventDefault();
            if (e.shiftKey) redo();
            else undo();
            return;
          case "y":
            e.preventDefault();
            redo();
            return;
          case "x":
            e.preventDefault();
            handleCopySelection();
            handleDeleteSelection();
            return;
          case "c":
            handleCopySelection();
            return;
          case "v":
            // No preventDefault: the window `paste` listener still needs the
            // event to import tablature sitting in the system clipboard.
            handlePasteAtCursor();
            return;
          default:
            // Leave the rest to the browser (Ctrl+A, Ctrl+P, Ctrl+T, …).
            return;
        }
      }

      if (e.key === "Escape") {
        setSelectedCell(null);
        setActiveSelection(null);
        setContextMenu(null);
        return;
      }

      if (!selectedCell) return;
      const { measureIdx, beatIdx, stringIdx } = selectedCell;

      // Picking direction, mapped onto the direction it means: Shift + ↓ marks a
      // downstroke, Shift + ↑ an upstroke, Shift + A fills alternate picking.
      // Plain arrows keep moving the cursor.
      if (
        e.shiftKey &&
        ["arrowdown", "arrowup", "a"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        if (e.key === "ArrowDown") applyPickStroke("down");
        else if (e.key === "ArrowUp") applyPickStroke("up");
        else applyAlternatePicking();
        return;
      }

      // Shift + ← / → stretches the selection a beat at a time, over bar lines
      // included, so a run can be marked without reaching for the mouse.
      if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        extendSelection(e.key === "ArrowRight" ? 1 : -1);
        return;
      }

      if (e.key >= "0" && e.key <= "9") {
        const beat = measures[measureIdx].beats[beatIdx];
        const note = beat.notes.find((n) => n.string === stringIdx + 1);
        let newFret = parseInt(e.key);

        if (note && note.fret < 10 && note.fret > 0) {
          const combined = parseInt(`${note.fret}${e.key}`);
          if (combined <= FRET_MAX) newFret = combined;
        }

        updateFret(measureIdx, beatIdx, stringIdx, newFret);

        if (autoAdvance) {
          const nextBeat = beatIdx + 1;
          if (nextBeat < measures[measureIdx].beats.length) {
            setSelectedCell({ ...selectedCell, beatIdx: nextBeat });
          } else if (measureIdx + 1 < measures.length) {
            setSelectedCell({
              measureIdx: measureIdx + 1,
              beatIdx: 0,
              stringIdx,
            });
          }
        }
      } else if (e.key === "Backspace" || e.key === "Delete") {
        clearSelectedNotesInGrid();
      } else if (e.key.toLowerCase() === "r") {
        restSelection();
      } else if (e.key.toLowerCase() === "x") {
        // Written as in any tab: x on an empty cell is a muted note, and the
        // cursor moves on like it does after a fret.
        const beat = measures[measureIdx].beats[beatIdx];
        const wasEmpty = !beat.notes.some((n) => n.string === stringIdx + 1);
        toggleArticulationOnSelection("isDead");
        if (wasEmpty && autoAdvance) {
          const nextBeat = beatIdx + 1;
          if (nextBeat < measures[measureIdx].beats.length) {
            setSelectedCell({ ...selectedCell, beatIdx: nextBeat });
          } else if (measureIdx + 1 < measures.length) {
            setSelectedCell({ measureIdx: measureIdx + 1, beatIdx: 0, stringIdx });
          }
        }
      } else if (e.key.toLowerCase() === "l") {
        toggleTieOnSelection();
      } else if (
        ["h", "p", "a", "d", "v", "t", "m", "b"].includes(e.key.toLowerCase())
      ) {
        const typeMap: Record<string, ArticulationType> = {
          h: "isHammerOn",
          p: "isPullOff",
          a: "isAccented",
          d: "isDead",
          v: "isVibrato",
          t: "isTap",
          m: "isPalmMute",
          b: "isBend",
        };
        toggleArticulationOnSelection(typeMap[e.key.toLowerCase()]);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        // Moving the cursor ends the block — the arrows navigate, Shift+arrows
        // select.
        setActiveSelection(null);
        const nextBeat = beatIdx + 1;
        if (nextBeat < measures[measureIdx].beats.length)
          setSelectedCell({ ...selectedCell, beatIdx: nextBeat });
        else if (measureIdx + 1 < measures.length)
          setSelectedCell({
            measureIdx: measureIdx + 1,
            beatIdx: 0,
            stringIdx,
          });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveSelection(null);
        const prevBeat = beatIdx - 1;
        if (prevBeat >= 0)
          setSelectedCell({ ...selectedCell, beatIdx: prevBeat });
        else if (measureIdx > 0)
          setSelectedCell({
            measureIdx: measureIdx - 1,
            beatIdx: measures[measureIdx - 1].beats.length - 1,
            stringIdx,
          });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveSelection(null);
        if (stringIdx > 0)
          setSelectedCell({ ...selectedCell, stringIdx: stringIdx - 1 });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveSelection(null);
        if (stringIdx < stringCount - 1)
          setSelectedCell({ ...selectedCell, stringIdx: stringIdx + 1 });
      }
    },
    [
      selectedCell,
      measures,
      stringCount,
      handlePasteAtCursor,
      handleCopySelection,
      handleDeleteSelection,
      isGpModalOpen,
      isClearConfirmOpen,
      undo,
      redo,
      applyPickStroke,
      applyAlternatePicking,
      clearSelectedNotesInGrid,
      restSelection,
      toggleArticulationOnSelection,
      toggleTieOnSelection,
      extendSelection,
      updateFret,
      autoAdvance,
      setSelectedCell,
    ],
  );

  const handlePaste = useCallback(
    (e: ClipboardEvent) => {
      if (isGpModalOpen) return;
      const text = e.clipboardData?.getData("text");
      if (text) {
        const processed = processImportText(text);
        if (processed) {
          e.preventDefault();
          const isSnippet = !text.includes("timeSignature");

          if (isSnippet && selectedCell) {
            const newMeasures = [...measures];
            const flatBeats = processed.flatMap((m) => m.beats);

            let currentM = selectedCell.measureIdx;
            let currentB = selectedCell.beatIdx;

            flatBeats.forEach((beat) => {
              if (currentM < newMeasures.length) {
                newMeasures[currentM].beats[currentB] = JSON.parse(
                  JSON.stringify(beat),
                );
                currentB++;
                if (currentB >= newMeasures[currentM].beats.length) {
                  currentB = 0;
                  currentM++;
                }
              }
            });
            commit(newMeasures);
            showToast(t("tab_editor.snippet_imported"), "success");
          } else {
            commit(processed);
            showToast(t("tab_editor.tab_imported"), "success");
          }
        }
      }
    },
    [
      isGpModalOpen,
      commit,
      selectedCell,
      measures,
      showToast,
      processImportText,
      t,
    ],
  );

  useEffect(() => {
    const selectionBox = () => document.getElementById("tab-selection-box");

    const handleMouseMove = (e: MouseEvent) => {
      const start = selectionStartRef.current;
      const box = selectionBox();
      if (!isDragging || !start || !box) return;

      box.style.display = "block";
      box.style.left = `${Math.min(start.x, e.clientX)}px`;
      box.style.top = `${Math.min(start.y, e.clientY)}px`;
      box.style.width = `${Math.abs(e.clientX - start.x)}px`;
      box.style.height = `${Math.abs(e.clientY - start.y)}px`;
    };

    const handleMouseUp = (e: MouseEvent) => {
      const start = selectionStartRef.current;

      if (isDragging && start) {
        // Every cell in the strip is hit-tested, not just the measure the drag
        // started in, so a selection can run across bar lines.
        const left = Math.min(start.x, e.clientX);
        const right = Math.max(start.x, e.clientX);
        const top = Math.min(start.y, e.clientY);
        const bottom = Math.max(start.y, e.clientY);
        const BUFFER = 2;

        const cells: GridCell[] = [];
        gridRef.current
          ?.querySelectorAll<HTMLElement>(".group-cell")
          .forEach((cell) => {
            const rect = cell.getBoundingClientRect();
            if (
              Math.max(left + BUFFER, rect.left) <
                Math.min(right - BUFFER, rect.right) &&
              Math.max(top + BUFFER, rect.top) <
                Math.min(bottom - BUFFER, rect.bottom)
            )
              cells.push({
                measureIdx: Number(cell.dataset.midx),
                beatIdx: Number(cell.dataset.bidx),
                stringIdx: Number(cell.dataset.sidx),
              });
          });

        setActiveSelection(cells.length > 0 ? selectionOfCells(cells) : null);
      }

      const box = selectionBox();
      if (box) box.style.display = "none";
      setIsDragging(false);
      selectionStartRef.current = null;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("paste", handlePaste);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    const handleGlobalClick = () => setContextMenu(null);
    window.addEventListener("click", handleGlobalClick);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("paste", handlePaste);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("click", handleGlobalClick);
    };
  }, [handleKeyDown, handlePaste, isDragging]);

  // The grid resolution only counts as "active" when every beat in the piece
  // actually sits on it. Reading measures[0].beats[0] used to light a button up
  // even after the rest of the tab had been re-gridded by hand.
  const uniformDuration = React.useMemo(() => {
    const durations = new Set(
      measures.flatMap((m) => m.beats.map((b) => b.duration)),
    );
    return durations.size === 1 ? [...durations][0] : null;
  }, [measures]);

  const incompleteMeasures = React.useMemo(
    () => measures.map((m) => !isMeasureComplete(m)),
    [measures],
  );
  const incompleteCount = incompleteMeasures.filter(Boolean).length;

  // An untouched grid is still a full set of measures, so the CTA leans on the
  // notes: nothing written means the user is after an instruction-only
  // exercise, not a tab they forgot to fill in.
  const hasNotes = React.useMemo(() => hasTablatureNotes(measures), [measures]);

  const selectedMeasure = selectedCell
    ? measures[selectedCell.measureIdx]
    : undefined;
  const selectedBeat = selectedCell
    ? measures[selectedCell.measureIdx]?.beats[selectedCell.beatIdx]
    : undefined;
  const selectedNote = selectedCell
    ? selectedBeat?.notes.find((n) => n.string === selectedCell.stringIdx + 1)
    : undefined;

  // How much of the tab the inspector is acting on — the header says so, and
  // the buttons switch between "this note" and "all of them".
  const selectedBeatCount = React.useMemo(
    () => selectionBeatRefs(measures, selection).length,
    [measures, selection],
  );
  const selectedNoteCount = React.useMemo(
    () => countSelectedNotes(measures, selection),
    [measures, selection],
  );
  const isBlockSelection = !!selection && !isSingleCell(selection);

  /** Every note the selection covers — what the articulation buttons light up on. */
  const selectedNotes = React.useMemo(() => {
    if (!selection) return [];
    const { firstString, lastString } = normalizeSelection(selection);
    return selectionBeatRefs(measures, selection).flatMap((ref) =>
      measures[ref.measureIdx].beats[ref.beatIdx].notes.filter(
        (note) =>
          note.string - 1 >= firstString && note.string - 1 <= lastString,
      ),
    );
  }, [measures, selection]);

  const bentNotes = React.useMemo(
    () => selectedNotes.filter((note) => note.isBend),
    [selectedNotes],
  );

  /** Ties the selection covers, and whether the Tie button would change anything. */
  const selectedTieCount = React.useMemo(
    () => countSelectedTies(measures, selection),
    [measures, selection],
  );
  const canToggleTie = React.useMemo(
    () =>
      selectedTieCount > 0 ||
      toggleTiesInSelection(measures, selection) !== measures,
    [measures, selection, selectedTieCount],
  );

  /** The notes a finger can go on — not an open string or a muted note. */
  const frettedNotes = React.useMemo(
    () => selectedNotes.filter((note) => note.fret > 0 && !note.isDead),
    [selectedNotes],
  );
  /** The finger every fretted note in the selection shares, or null. */
  const selectedFinger: Finger | null =
    frettedNotes.length > 0 &&
    frettedNotes.every((note) => note.finger === frettedNotes[0].finger)
      ? (frettedNotes[0].finger ?? null)
      : null;

  /** Marks the fretted notes with a finger; pressing the one they share clears it. */
  const applyFinger = (finger: Finger) => {
    if (!selection) return;
    const clear = selectedFinger === finger;
    commit(
      mapSelectedNotes(measuresRef.current, selection, (note) => {
        if (note.fret === 0 || note.isDead) return null;
        if (!clear) return { ...note, finger };
        const { finger: _cleared, ...rest } = note;
        return rest;
      }),
    );
  };

  /** True when every selected note already carries the articulation. */
  const hasArticulation = (type: ArticulationType) =>
    selectedNotes.length > 0 && selectedNotes.every((note) => note[type]);

  /** The duration the selection agrees on, or null when its beats differ. */
  const selectedDuration = React.useMemo(() => {
    const durations = selectionBeatRefs(measures, selection).map(
      (ref) => measures[ref.measureIdx].beats[ref.beatIdx].duration,
    );
    if (durations.length === 0) return null;
    return durations.every((d) => Math.abs(d - durations[0]) < 1e-6)
      ? durations[0]
      : null;
  }, [measures, selection]);

  /**
   * Writes a fret. On a single cell it creates the note if the cell is empty;
   * on a block it re-frets every note already in it, so a whole run can be
   * moved onto one fret at once.
   */
  const setSelectedFret = (fret: number) => {
    if (!selection) return;
    if (!isBlockSelection && selectedCell) {
      updateFret(
        selectedCell.measureIdx,
        selectedCell.beatIdx,
        selectedCell.stringIdx,
        fret,
      );
      return;
    }
    commit(
      mapSelectedNotes(measuresRef.current, selection, (note) => ({
        ...note,
        fret: clampFret(fret),
      })),
    );
  };

  /** Fret +/- — transposes the whole block when there is one. */
  const nudgeSelectedFret = (delta: number) => {
    if (!selection) return;
    if (!isBlockSelection && selectedCell) {
      // An empty cell starts at 0 when nudged up, and stays put when nudged down.
      const base = selectedNote?.fret ?? (delta > 0 ? -1 : 0);
      updateFret(
        selectedCell.measureIdx,
        selectedCell.beatIdx,
        selectedCell.stringIdx,
        base + delta,
      );
      return;
    }
    commit(
      mapSelectedNotes(measuresRef.current, selection, (note) => ({
        ...note,
        fret: clampFret(note.fret + delta),
      })),
    );
  };

  const setSelectedBendAmount = (semitones: number) => {
    if (!selection) return;
    commit(
      mapSelectedNotes(measuresRef.current, selection, (note) =>
        note.isBend
          ? {
              ...note,
              bendSemitones: semitones,
              bendCurve: undefined,
            }
          : null,
      ),
    );
  };

  /** Fallback for a click that lands between cells (on a separator, say). */
  const cellFromPointer = (e: React.MouseEvent, mIdx: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const bIdx = beatIndexAtX(measures[mIdx].beats, e.clientX - rect.left);
    const sIdx = Math.max(
      0,
      Math.min(stringCount - 1, Math.floor((e.clientY - rect.top) / CELL_SIZE)),
    );
    return { bIdx, sIdx };
  };

  return (
    <>
      {/* Drag-select rectangle. Pinned to the viewport rather than to a measure
          so a drag can run across bar lines and still draw in one piece. */}
      <div
        id='tab-selection-box'
        className='pointer-events-none fixed z-[120] hidden bg-cyan-400/20 ring-1 ring-cyan-400'
      />

      {/* Mobile blocker */}
      <div className='fixed inset-0 z-[200] flex flex-col items-center justify-center gap-6 bg-zinc-950 p-8 text-center md:hidden'>
        <div className='flex h-16 w-16 items-center justify-center rounded-lg bg-zinc-900'>
          <LucideMonitor className='text-zinc-500' size={32} />
        </div>
        <div className='space-y-3'>
          <h2 className='text-xl font-black tracking-tight text-zinc-100'>
            {t("tab_editor.desktop_only")}
          </h2>
          <p className='max-w-xs text-sm leading-relaxed text-zinc-500'>
            {t("tab_editor.desktop_hint")}
          </p>
        </div>
      </div>

      <div className='min-h-screen bg-zinc-950 font-sans text-zinc-100 selection:bg-cyan-500/30'>
        <Head>
          <title>{`${t("tab_editor.title")} | Riff Quest`}</title>
        </Head>

        {/* Fixed Header/Toolbar */}
        {/* Under the desktop shell's own titlebar (h-10, see ElectronTitleBar),
            which is drawn over everything at the top of the window. */}
        <div className={cn("fixed left-0 right-0 z-[60] border-b border-zinc-800 bg-zinc-950/85 p-4 backdrop-blur-2xl md:px-8", isElectron ? "top-10" : "top-0")}>
          <div className='mx-auto flex max-w-[1700px] flex-col gap-4 lg:flex-row lg:items-center lg:justify-between'>
            <div className='flex items-center gap-4'>
              <BackLink label={t("tab_editor.back")} onClick={() => router.back()} />
              <div>
                <h1 className='text-xl font-bold text-zinc-100'>
                  {t("tab_editor.title")}
                </h1>
                <p className='text-[11px] font-bold text-zinc-500'>
                  {t("tab_editor.measures", { count: measures.length })} ·{" "}
                  {editId ? t("tab_editor.editing") : t("tab_editor.new")}
                </p>
              </div>
            </div>

            <div className='flex flex-wrap items-center gap-3'>
              <InstrumentPicker
                value={instrument}
                onChange={changeInstrument}
                size='sm'
                className='w-44'
              />
              <TabTuningSelect
                instrument={instrument}
                value={tuning.id}
                onChange={setTuningId}
                label={t("tab_editor.tuning")}
                className='w-56 bg-zinc-900/60'
                contentClassName='z-[70]'
              />
              <div className='flex items-center gap-1 rounded-lg bg-zinc-900/60 p-1'>
                <Button
                  type='button'
                  variant='subtle'
                  size='sm'
                  onClick={() => setIsGpModalOpen(true)}>
                  <LucideFileMusic size={13} className='text-zinc-400' />
                  <span>{t("tab_editor.import_gp")}</span>
                </Button>
                <Button
                  type='button'
                  variant='subtle'
                  size='sm'
                  onClick={copyCode}>
                  <LucideCopy size={13} className='text-zinc-400' />
                  <span>{t("tab_editor.copy_code")}</span>
                </Button>
                <div aria-hidden className='w-2' />
                <ToolbarIconButton
                  icon={LucideUndo2}
                  label={t("tab_editor.undo")}
                  onClick={undo}
                  disabled={!canUndo}
                />
                <ToolbarIconButton
                  icon={LucideRedo2}
                  label={t("tab_editor.redo")}
                  onClick={redo}
                  disabled={!canRedo}
                />
                <div aria-hidden className='w-2' />
                <ToolbarIconButton
                  icon={LucideEraser}
                  label={t("tab_editor.clear_all")}
                  onClick={clearAll}
                  hoverClass='hover:text-red-400'
                />
              </div>

              <div className='flex items-center gap-1 rounded-lg bg-zinc-900/60 p-1'>
                <Button
                  variant='subtle'
                  size='icon-sm'
                  onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
                  aria-label={isPlaying ? t("tab_editor.stop") : t("tab_editor.play")}
                  className={cn(
                    isPlaying
                      ? "text-red-400 hover:text-red-300"
                      : "text-zinc-100",
                  )}>
                  {isPlaying ? (
                    <LucideSquare size={13} fill='currentColor' />
                  ) : (
                    <LucidePlay size={13} fill='currentColor' />
                  )}
                </Button>
                <ToolbarIconButton
                  icon={isMuted ? LucideVolumeX : LucideVolume2}
                  label={isMuted ? t("tab_editor.unmute") : t("tab_editor.mute")}
                  onClick={() => setIsMuted(!isMuted)}
                  active={isMuted}
                />
                <div aria-hidden className='w-2' />
                <ToolbarIconButton
                  icon={LucideMinus}
                  label={t("tab_editor.tempo_down")}
                  onClick={() => nudgeBpm(-1)}
                  disabled={bpm <= BPM_MIN}
                />
                <label
                  className='flex items-baseline gap-1 px-1'
                  title={t("tab_editor.tempo_title", { min: BPM_MIN, max: BPM_MAX })}>
                  <input
                    type='text'
                    inputMode='numeric'
                    value={bpmDraft ?? String(bpm)}
                    aria-label={t("tab_editor.tempo_aria")}
                    onChange={(e) =>
                      setBpmDraft(e.target.value.replace(/\D/g, "").slice(0, 3))
                    }
                    onFocus={(e) => e.target.select()}
                    onBlur={commitBpmDraft}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        setBpmDraft(null);
                        e.currentTarget.blur();
                      }
                    }}
                    className='w-10 rounded bg-transparent text-right text-lg font-bold tabular-nums text-zinc-100 outline-none transition-colors focus-visible:bg-zinc-800/60'
                  />
                  <span className='text-[11px] font-bold text-zinc-500'>
                    BPM
                  </span>
                </label>
                <ToolbarIconButton
                  icon={LucidePlus}
                  label={t("tab_editor.tempo_up")}
                  onClick={() => nudgeBpm(1)}
                  disabled={bpm >= BPM_MAX}
                />
              </div>

              <div className='flex items-center gap-1 rounded-lg bg-zinc-900/60 p-1'>
                {DURATIONS.map((d) => (
                  <Button
                    key={d.value}
                    variant='subtle'
                    size='icon-sm'
                    onClick={() => applyGridResolution(d.value)}
                    title={t("tab_editor.grid_title", {
                      short: d.short,
                      name: t(`tab_editor.durations.d${String(d.value).replace(".", "_")}`, d.label).toLowerCase(),
                    })}
                    aria-label={t("tab_editor.grid_aria", {
                      name: t(`tab_editor.durations.d${String(d.value).replace(".", "_")}`, d.label),
                    })}
                    className={cn(
                      uniformDuration === d.value
                        ? "text-white"
                        : "text-zinc-500 hover:text-zinc-200",
                    )}>
                    <NoteDurationIcon duration={d.value} size={15} />
                  </Button>
                ))}
                <div aria-hidden className='w-2' />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => setAutoAdvance(!autoAdvance)}
                      aria-pressed={autoAdvance}
                      className={cn(
                        "flex h-8 items-center justify-center gap-2 rounded px-2.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                        autoAdvance
                          ? "bg-zinc-700 text-zinc-100"
                          : "text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200",
                      )}>
                      <div
                        className={cn(
                          "h-1 w-1 rounded-full",
                          autoAdvance
                            ? "animate-pulse bg-emerald-400"
                            : "bg-zinc-600",
                        )}
                      />
                      {t("tab_editor.auto_next")}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side='bottom' className='max-w-[260px]'>
                    <p className='font-bold'>
                      {autoAdvance
                        ? t("tab_editor.auto_next_on")
                        : t("tab_editor.auto_next_off")}
                    </p>
                    <p className='mt-1 font-normal leading-relaxed'>
                      {t("tab_editor.auto_next_hint")}
                    </p>
                    <p className='mt-1.5 font-normal leading-relaxed'>
                      {t("tab_editor.auto_next_hint2")}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>

              <Button
                onClick={() => {
                  saveTabEditorDraft(editId, measures, instrument, tuning.id);
                  router.push(
                    editId
                      ? `/tab-editor/publish?edit=${editId}`
                      : "/tab-editor/publish",
                  );
                }}>
                <span>
                  {editId
                    ? t("tab_editor.save_changes")
                    : hasNotes
                      ? t("tab_editor.publish")
                      : t("tab_editor.add_without_tab")}
                </span>
                <LucideChevronsRight size={14} />
              </Button>
            </div>
          </div>
        </div>

        <div className='mx-auto max-w-[1700px] space-y-8 px-4 pb-24 pt-36 md:px-8 lg:pr-80'>
          <ConfirmDialog
            open={isClearConfirmOpen}
            onOpenChange={setIsClearConfirmOpen}
            title={t("tab_editor.confirm_clear")}
            cancelLabel={t("cancel")}
            confirmLabel={t("tab_editor.clear_all")}
            destructive
            onConfirm={confirmClearAll}
          />

          {/* GP Import Modal */}
          <AnimatePresence>
            {isGpModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className='fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md'>
                <motion.div
                  initial={{ scale: 0.9, y: 20 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.9, y: 20 }}
                  className='custom-scrollbar max-h-[90vh] w-full max-w-2xl space-y-6 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900 p-8'>
                  <div className='flex items-start justify-between gap-4'>
                    <div className='space-y-2'>
                      <h3 className='text-xl font-black italic tracking-tighter text-zinc-100'>
                        {t("tab_editor.import_gp_title")}
                      </h3>
                      <p className='text-sm font-medium text-zinc-500'>
                        {t("tab_editor.import_gp_hint")}
                      </p>
                    </div>
                    <button
                      onClick={() => setIsGpModalOpen(false)}
                      className='shrink-0 rounded-lg bg-zinc-800 px-3 py-1.5 text-[11px] font-bold text-zinc-300 transition-colors hover:bg-zinc-700'>
                      Done
                    </button>
                  </div>

                  <ImportTablature
                    onImported={(
                      importedMeasures,
                      fileName,
                      tempo,
                      trackName,
                      _backingTracks,
                      _rawFile,
                      trackInstrument,
                      openStringMidi,
                    ) =>
                      handleGpImported(
                        importedMeasures,
                        fileName,
                        tempo,
                        trackName,
                        trackInstrument,
                        openStringMidi,
                      )
                    }
                  />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Live Preview Section */}
          <section className='space-y-4 overflow-hidden rounded-lg bg-zinc-800/40 p-5 sm:p-6'>
            <div className='flex items-center gap-2'>
              <div className='h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-500' />
              <h2 className='text-xs font-bold text-zinc-300'>
                {t("tab_editor.live_preview")}
              </h2>
            </div>
            <div className='relative'>
              <TablatureViewer
                measures={measures}
                stringCount={stringCount}
                bpm={bpm}
                isPlaying={isPlaying}
                startTime={startTime}
                selection={previewSelection}
                scrollToBeatRef={previewScrollToBeatRef}
                className='relative z-10 h-[280px] rounded-lg backdrop-blur-3xl'
              />
            </div>
          </section>

          {/* Editor Grid — all measures side by side in one continuous tab strip */}
          <section className='space-y-4 overflow-hidden rounded-lg bg-zinc-800/40 p-5 sm:p-6'>
            <div className='flex items-center gap-3'>
              <h2 className='text-xs font-bold text-zinc-300'>
                {t("tab_editor.tablature")}
              </h2>
              <span className='text-[11px] font-semibold text-zinc-500'>
                {t("tab_editor.measures", { count: measures.length })}
              </span>
              {incompleteCount > 0 && (
                <>
                  <Chip color='amber' size='sm'>
                    <LucideTriangleAlert size={11} />
                    {t("tab_editor.incomplete", { count: incompleteCount })}
                  </Chip>
                  <button
                    onClick={fixAllMeasureLengths}
                    title={t("tab_editor.fix_all_hint")}
                    className='rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-rose-500/30'>
                    {t("tab_editor.fix_all")}
                  </button>
                </>
              )}
            </div>
            <div>
              <div className='flex'>
                {/* String labels (the tab's tuning, highest string on top) */}
                <div className='mr-2 flex flex-col pt-[25px]'>
                  {/* Lane legend — lines up with the picking row above the strings. */}
                  <span
                    className='flex h-6 w-5 items-center justify-end pr-1 text-zinc-600'
                    title={t("tab_editor.picking_direction")}>
                    <PickStrokeIcon stroke='down' size={10} />
                  </span>
                  {stringLabels.map((label, sIdx) => (
                    <span
                      key={sIdx}
                      className='flex h-8 w-5 items-center justify-end pr-1 text-[10px] font-bold text-zinc-500'>
                      {label}
                    </span>
                  ))}
                  {/* …and the rhythm row under them. */}
                  <span
                    className='flex h-7 w-5 items-center justify-end pr-1 text-zinc-600'
                    title={t("tab_editor.note_values")}>
                    <NoteDurationIcon duration={1} size={11} />
                  </span>
                </div>

                <div
                  ref={gridScrollRef}
                  className='custom-scrollbar flex-1 overflow-x-auto pb-2'>
                  <div className='flex min-w-max' ref={gridRef}>
                    <div className='flex overflow-hidden rounded-lg border border-zinc-800'>
                      {measures.map((measure, mIdx) => {
                        // Columns are as wide as the beat is long, and the
                        // separators land wherever a counted beat starts — so a
                        // bar that mixes a half note with sixteenths still reads
                        // "1 2 3 4" in the right places.
                        const offsets = beatOffsetsInQuarters(measure.beats);
                        const widths = measure.beats.map((beat) =>
                          beatCellWidth(beat.duration),
                        );
                        const startsGroup = (bIdx: number) =>
                          bIdx > 0 &&
                          startsCountedBeat(
                            offsets[bIdx],
                            measure.timeSignature,
                          );
                        const isSelectedMeasure =
                          selectedCell?.measureIdx === mIdx;
                        const isIncomplete = incompleteMeasures[mIdx];
                        // Show the signature on the first bar and wherever it changes.
                        const showSignature =
                          mIdx === 0 ||
                          measures[mIdx - 1].timeSignature[0] !==
                            measure.timeSignature[0] ||
                          measures[mIdx - 1].timeSignature[1] !==
                            measure.timeSignature[1];

                        return (
                          <div
                            key={mIdx}
                            className={cn(
                              "flex flex-col",
                              mIdx > 0 && "border-l-2 border-zinc-600",
                            )}>
                            <div className='flex h-6 items-center gap-1.5 border-b border-zinc-800 bg-zinc-900/60 px-1.5'>
                              <span
                                className={cn(
                                  "text-[10px] font-bold",
                                  isSelectedMeasure
                                    ? "text-zinc-200"
                                    : "text-zinc-500",
                                )}>
                                {mIdx + 1}
                              </span>
                              {showSignature && (
                                <span className='text-[10px] font-bold text-cyan-400'>
                                  {measure.timeSignature[0]}/
                                  {measure.timeSignature[1]}
                                </span>
                              )}
                              {isIncomplete && (
                                <LucideTriangleAlert
                                  size={10}
                                  className='text-rose-400'
                                  aria-label={t("tab_editor.not_filled", {
                                    n: mIdx + 1,
                                    ts: `${measure.timeSignature[0]}/${measure.timeSignature[1]}`,
                                  })}
                                />
                              )}
                            </div>
                            {/* Picking lane — one cell per beat, sitting right
                                above the strings so a ⊓/⋁ lines up with the
                                note it belongs to. Click cycles ⊓ → ⋁ → none.
                                Kept outside the note grid so it stays clear of
                                the drag-selection and wheel handlers below. */}
                            <div className='flex select-none'>
                              {measure.beats.map((beat, bIdx) => {
                                const isBeatSelected =
                                  selectedCell?.measureIdx === mIdx &&
                                  selectedCell?.beatIdx === bIdx;
                                const isBeatInBlock =
                                  !isDragging &&
                                  !!activeSelection &&
                                  isBeatInSelection(
                                    activeSelection,
                                    mIdx,
                                    bIdx,
                                  );

                                return (
                                  <button
                                    key={bIdx}
                                    type='button'
                                    style={{ width: widths[bIdx] }}
                                    onClick={() =>
                                      cycleBeatPickStroke(mIdx, bIdx)
                                    }
                                    title={t("tab_editor.pick_beat_title", {
                                      beat: bIdx + 1,
                                      state:
                                        beat.pickStroke === "down"
                                          ? t("tab_editor.downstroke")
                                          : beat.pickStroke === "up"
                                            ? t("tab_editor.upstroke")
                                            : t("tab_editor.not_marked"),
                                    })}
                                    aria-label={t("tab_editor.pick_beat_aria", {
                                      measure: mIdx + 1,
                                      beat: bIdx + 1,
                                    })}
                                    className={cn(
                                      "group flex h-6 items-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                                      beatCellAlign(widths[bIdx]),
                                      // Invisible stand-in for the beat-group
                                      // separator below, so a marker stays over
                                      // its own column instead of drifting a
                                      // pixel per group across the bar.
                                      startsGroup(bIdx) &&
                                        "border-l border-transparent",
                                      isBeatSelected
                                        ? "bg-cyan-500/20"
                                        : isBeatInBlock
                                          ? "bg-cyan-500/10"
                                          : "hover:bg-zinc-800/50",
                                    )}>
                                    <PickStrokeIcon
                                      stroke={beat.pickStroke ?? "down"}
                                      className={cn(
                                        beat.pickStroke
                                          ? "text-cyan-400"
                                          : "text-transparent group-hover:text-zinc-600",
                                      )}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                            <div
                              id={`measure-grid-${mIdx}`}
                              data-midx={mIdx}
                              className='relative flex'
                              onMouseDown={(e) => {
                                if (e.button !== 0) return;
                                const target = (
                                  e.target as HTMLElement
                                ).closest(".group-cell");
                                let bIdx, sIdx;

                                if (target) {
                                  bIdx = parseInt(
                                    target.getAttribute("data-bidx") || "0",
                                  );
                                  sIdx = parseInt(
                                    target.getAttribute("data-sidx") || "0",
                                  );
                                } else {
                                  ({ bIdx, sIdx } = cellFromPointer(e, mIdx));
                                }

                                // Shift keeps the cell the cursor is on as the
                                // anchor and stretches the block to here — the
                                // way a shift-click extends a text selection,
                                // bar lines included.
                                if (e.shiftKey && selectedCell) {
                                  setActiveSelection((previous) => ({
                                    ...(previous ??
                                      cellSelection(selectedCell)),
                                    endMeasure: mIdx,
                                    endBeat: bIdx,
                                    endString: sIdx,
                                  }));
                                  setContextMenu(null);
                                  return;
                                }

                                setSelectedCell({
                                  measureIdx: mIdx,
                                  beatIdx: bIdx,
                                  stringIdx: sIdx,
                                });
                                selectionStartRef.current = {
                                  x: e.clientX,
                                  y: e.clientY,
                                };
                                setActiveSelection(null);
                                setIsDragging(true);
                                setContextMenu(null);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                const target = (
                                  e.target as HTMLElement
                                ).closest(".group-cell");
                                let bIdx, sIdx;

                                if (target) {
                                  bIdx = parseInt(
                                    target.getAttribute("data-bidx") || "0",
                                  );
                                  sIdx = parseInt(
                                    target.getAttribute("data-sidx") || "0",
                                  );
                                } else {
                                  ({ bIdx, sIdx } = cellFromPointer(e, mIdx));
                                }

                                if (
                                  !activeSelection ||
                                  !isCellInSelection(
                                    activeSelection,
                                    mIdx,
                                    bIdx,
                                    sIdx,
                                  )
                                ) {
                                  setSelectedCell({
                                    measureIdx: mIdx,
                                    beatIdx: bIdx,
                                    stringIdx: sIdx,
                                  });
                                  setActiveSelection(null);
                                }

                                let x = e.clientX;
                                let y = e.clientY;
                                const menuWidth = 160;
                                const menuHeight = 220;
                                if (x + menuWidth > window.innerWidth)
                                  x -= menuWidth;
                                if (y + menuHeight > window.innerHeight)
                                  y -= menuHeight;
                                setContextMenu({ x, y });
                              }}>
                              <div className='flex'>
                                {measure.beats.map((beat, bIdx) => (
                                  <div
                                    key={bIdx}
                                    style={{ width: widths[bIdx] }}
                                    className={cn(
                                      "flex flex-col",
                                      startsGroup(bIdx) &&
                                        "border-l border-zinc-800",
                                    )}>
                                    {stringLabels.map((_, sIdx) => {
                                      const note = beat.notes.find(
                                        (n) => n.string === sIdx + 1,
                                      );
                                      const tie = note
                                        ? undefined
                                        : beat.ties?.find(
                                            (held) => held.string === sIdx + 1,
                                          );
                                      const isSelected =
                                        selectedCell?.measureIdx === mIdx &&
                                        selectedCell?.beatIdx === bIdx &&
                                        selectedCell?.stringIdx === sIdx;
                                      const isInActiveSelection =
                                        !isDragging &&
                                        !!activeSelection &&
                                        isCellInSelection(
                                          activeSelection,
                                          mIdx,
                                          bIdx,
                                          sIdx,
                                        );
                                      const isCrosshair =
                                        selectedCell?.measureIdx === mIdx &&
                                        (selectedCell?.beatIdx === bIdx ||
                                          selectedCell?.stringIdx === sIdx);

                                      return (
                                        <button
                                          key={sIdx}
                                          data-midx={mIdx}
                                          data-bidx={bIdx}
                                          data-sidx={sIdx}
                                          className={cn(
                                            "group-cell relative flex h-8 w-full cursor-pointer items-center transition-colors",
                                            beatCellAlign(widths[bIdx]),
                                            isSelected
                                              ? "bg-cyan-500/20"
                                              : isInActiveSelection
                                                ? "bg-cyan-500/10"
                                                : isCrosshair
                                                  ? "bg-zinc-800/40 hover:bg-zinc-800/60"
                                                  : "hover:bg-zinc-800/50",
                                          )}>
                                          {/* Tab string line running through the cell */}
                                          <div className='pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-zinc-800' />
                                          {isSelected && (
                                            <div className='pointer-events-none absolute inset-0 z-20 ring-1 ring-inset ring-cyan-500' />
                                          )}
                                          {note && (
                                            <>
                                              <span
                                                className={cn(
                                                  "relative z-10 flex min-w-[18px] items-center justify-center rounded bg-zinc-800 px-1 text-xs font-bold",
                                                  note.isDead
                                                    ? "text-zinc-400"
                                                    : "text-zinc-100",
                                                )}>
                                                {note.isDead ? "×" : note.fret}
                                              </span>
                                              {(note.isHammerOn ||
                                                note.isPullOff ||
                                                note.isTap ||
                                                note.isVibrato ||
                                                note.isBend) && (
                                                <span className='pointer-events-none absolute right-0 top-0 z-10 flex gap-px text-[8px] font-black leading-none'>
                                                  {note.isHammerOn && (
                                                    <span className='text-amber-400'>
                                                      H
                                                    </span>
                                                  )}
                                                  {note.isPullOff && (
                                                    <span className='text-red-400'>
                                                      P
                                                    </span>
                                                  )}
                                                  {note.isTap && (
                                                    <span className='text-purple-400'>
                                                      T
                                                    </span>
                                                  )}
                                                  {note.isVibrato && (
                                                    <span className='text-emerald-400'>
                                                      ~
                                                    </span>
                                                  )}
                                                  {note.isBend && (
                                                    <span className='text-cyan-400'>
                                                      B
                                                    </span>
                                                  )}
                                                </span>
                                              )}
                                              {note.isAccented && (
                                                <div className='pointer-events-none absolute left-0.5 top-0.5 z-10 h-1 w-1 rounded-full bg-orange-400' />
                                              )}
                                              {note.isPalmMute && (
                                                <div className='pointer-events-none absolute inset-x-1.5 bottom-0.5 z-10 h-0.5 rounded-full bg-amber-500/70' />
                                              )}
                                              {note.finger && (
                                                <span className='pointer-events-none absolute bottom-0 right-0.5 z-10 text-[8px] font-black leading-none text-zinc-400'>
                                                  {note.finger}
                                                </span>
                                              )}
                                            </>
                                          )}
                                          {tie && (
                                            <span className='relative z-10 flex min-w-[18px] items-center justify-center px-0.5 text-xs font-bold text-zinc-500'>
                                              ({tie.fret})
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                ))}
                              </div>
                            </div>
                            {/* Rhythm lane — what each beat is worth, note or
                                rest. Clicking one takes the whole beat (all six
                                strings), which is the quickest way to grab a
                                chord or a run and re-time it in one go. */}
                            <div className='flex select-none border-t border-zinc-800/60'>
                              {measure.beats.map((beat, bIdx) => {
                                const isBeatSelected =
                                  selectedCell?.measureIdx === mIdx &&
                                  selectedCell?.beatIdx === bIdx;
                                const isBeatInBlock =
                                  !isDragging &&
                                  !!activeSelection &&
                                  isBeatInSelection(
                                    activeSelection,
                                    mIdx,
                                    bIdx,
                                  );
                                const isRest = beat.notes.length === 0;

                                return (
                                  <button
                                    key={bIdx}
                                    type='button'
                                    style={{ width: widths[bIdx] }}
                                    onClick={(e) => {
                                      if (e.shiftKey && selectedCell) {
                                        setActiveSelection((previous) => ({
                                          ...(previous ??
                                            cellSelection(selectedCell)),
                                          endMeasure: mIdx,
                                          endBeat: bIdx,
                                          startString: 0,
                                          endString: stringCount - 1,
                                        }));
                                        return;
                                      }
                                      setSelectedCell({
                                        measureIdx: mIdx,
                                        beatIdx: bIdx,
                                        stringIdx: 0,
                                      });
                                      setActiveSelection({
                                        startMeasure: mIdx,
                                        startBeat: bIdx,
                                        endMeasure: mIdx,
                                        endBeat: bIdx,
                                        startString: 0,
                                        endString: stringCount - 1,
                                      });
                                    }}
                                    title={t(
                                      isRest
                                        ? "tab_editor.beat_title_rest"
                                        : "tab_editor.beat_title",
                                      { name: durationLabel(beat.duration, t) },
                                    )}
                                    aria-label={t(
                                      isRest
                                        ? "tab_editor.beat_aria_rest"
                                        : "tab_editor.beat_aria",
                                      {
                                        beat: bIdx + 1,
                                        measure: mIdx + 1,
                                        name: durationLabel(beat.duration, t),
                                      },
                                    )}
                                    className={cn(
                                      "flex h-7 items-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                                      beatCellAlign(widths[bIdx]),
                                      startsGroup(bIdx) &&
                                        "border-l border-zinc-800",
                                      isBeatSelected
                                        ? "bg-cyan-500/20 text-cyan-300"
                                        : isBeatInBlock
                                          ? "bg-cyan-500/10 text-zinc-300"
                                          : isRest
                                            ? "text-zinc-600 hover:bg-zinc-800/50"
                                            : "text-zinc-400 hover:bg-zinc-800/50",
                                    )}>
                                    <BeatRhythmIcon beat={beat} size={13} />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={addMeasure}
                      title={t("tab_editor.add_measure")}
                      aria-label={t("tab_editor.add_measure")}
                      className='ml-3 mt-[49px] flex h-48 w-10 items-center justify-center rounded border border-dashed border-zinc-700 bg-zinc-800/40 text-zinc-500 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-zinc-800 hover:text-zinc-200'>
                      <LucidePlus size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Note Inspector — mouse-friendly fret & articulation editor for the selected cell */}
        <div className='custom-scrollbar fixed right-6 top-1/2 z-40 hidden max-h-[calc(100vh-8rem)] w-72 -translate-y-1/2 flex-col gap-8 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 backdrop-blur-xl lg:flex'>
          {selectedCell ? (
            <>
              <div className='space-y-1'>
                <span className='text-xs font-bold text-zinc-200'>
                  {isBlockSelection ? t("tab_editor.selection") : t("tab_editor.note_editor")}
                </span>
                <p className='text-[11px] font-semibold text-zinc-500'>
                  {isBlockSelection ? (
                    <>
                      {t("tab_editor.selection_summary", {
                        beats: selectedBeatCount,
                        notes: selectedNoteCount,
                      })}
                    </>
                  ) : (
                    <>
                      {t("tab_editor.cell_summary", {
                        measure: selectedCell.measureIdx + 1,
                        beat: selectedCell.beatIdx + 1,
                        string: stringLabels[selectedCell.stringIdx],
                      })}
                    </>
                  )}
                </p>
              </div>

              <div className='space-y-2'>
                <span className='text-[11px] font-semibold text-zinc-500'>
                  {isBlockSelection ? t("tab_editor.frets") : t("tab_editor.fret")}
                </span>
                <div className='flex items-center gap-2'>
                  <Button
                    variant='subtle'
                    size='icon'
                    onClick={() => nudgeSelectedFret(-1)}
                    disabled={
                      isBlockSelection ? selectedNoteCount === 0 : !selectedNote
                    }
                    aria-label={
                      isBlockSelection
                        ? t("tab_editor.transpose_down")
                        : t("tab_editor.fret_down")
                    }
                    className='h-10 w-10 shrink-0 disabled:opacity-30'>
                    <LucideMinus size={16} />
                  </Button>
                  <input
                    type='number'
                    min={0}
                    max={FRET_MAX}
                    value={isBlockSelection ? "" : (selectedNote?.fret ?? "")}
                    placeholder={isBlockSelection ? t("tab_editor.all") : "—"}
                    onChange={(e) =>
                      setSelectedFret(clampFret(parseInt(e.target.value) || 0))
                    }
                    className='h-10 w-full rounded border border-zinc-800 bg-zinc-950/60 text-center text-xl font-black text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-ring'
                  />
                  <Button
                    variant='subtle'
                    size='icon'
                    onClick={() => nudgeSelectedFret(1)}
                    disabled={isBlockSelection && selectedNoteCount === 0}
                    aria-label={
                      isBlockSelection
                        ? t("tab_editor.transpose_up")
                        : t("tab_editor.fret_up")
                    }
                    className='h-10 w-10 shrink-0 disabled:opacity-30'>
                    <LucidePlus size={16} />
                  </Button>
                </div>
                <div className='grid grid-cols-6 gap-1.5'>
                  {QUICK_FRETS.map((f) => (
                    <Button
                      key={f}
                      type='button'
                      variant='subtle'
                      size='sm'
                      onClick={() => setSelectedFret(f)}
                      aria-pressed={!isBlockSelection && selectedNote?.fret === f}
                      className={cn(
                        "px-0",
                        !isBlockSelection && selectedNote?.fret === f && "bg-white/25 text-white hover:bg-white/25",
                      )}>
                      {f}
                    </Button>
                  ))}
                </div>
              </div>

              <div className='space-y-2'>
                <div className='flex items-baseline justify-between gap-2'>
                  <span className='text-[11px] font-semibold text-zinc-500'>
                    {t("tab_editor.note_value")}
                  </span>
                  <span className='text-[11px] font-semibold text-zinc-400'>
                    {selectedDuration === null
                      ? t("tab_editor.mixed")
                      : durationLabel(selectedDuration, t)}
                  </span>
                </div>
                <div className='grid grid-cols-6 gap-1'>
                  {DURATIONS.map((d) => (
                    <Button
                      key={d.value}
                      type='button'
                      variant='subtle'
                      size='icon'
                      onClick={() => applyDurationToSelection(d.value)}
                      aria-pressed={selectedDuration === d.value}
                      title={t("tab_editor.duration_title", {
                        name: t(`tab_editor.durations.d${String(d.value).replace(".", "_")}`, d.label),
                        short: d.short,
                      })}
                      aria-label={t(`tab_editor.durations.d${String(d.value).replace(".", "_")}`, d.label)}
                      className={cn(
                        "w-auto",
                        selectedDuration === d.value && "bg-white/25 text-white hover:bg-white/25",
                      )}>
                      <NoteDurationIcon duration={d.value} size={16} />
                    </Button>
                  ))}
                </div>
                <div className='flex gap-1.5'>
                  <button
                    onClick={toggleDotOnSelection}
                    title={t("tab_editor.dotted_title")}
                    className={cn(
                      "flex h-8 flex-1 items-center justify-center gap-2 rounded text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      selectedDuration !== null && isDotted(selectedDuration)
                        ? "bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/40"
                        : "bg-zinc-800/40 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200",
                    )}>
                    <span className='text-sm font-black leading-none'>·</span>
                    {t("tab_editor.dotted")}
                  </button>
                  <button
                    onClick={toggleTieOnSelection}
                    disabled={!canToggleTie}
                    aria-pressed={selectedTieCount > 0}
                    title={t("tab_editor.tie_title")}
                    className={cn(
                      "flex h-8 flex-1 items-center justify-center gap-2 rounded text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                      selectedTieCount > 0
                        ? "bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/40"
                        : "bg-zinc-800/40 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200",
                    )}>
                    <TieIcon size={14} />
                    {t("tab_editor.tie")}
                  </button>
                  <Button
                    type='button'
                    variant='subtle'
                    size='sm'
                    onClick={restSelection}
                    title={t(
                      isBlockSelection
                        ? "tab_editor.rest_title_block"
                        : "tab_editor.rest_title",
                    )}
                    className='flex-1'>
                    <RestIcon duration={selectedDuration ?? 1} size={13} />
                    {t("tab_editor.rest")}
                  </Button>
                </div>
              </div>

              <div className='space-y-2'>
                <span className='text-[11px] font-semibold text-zinc-500'>
                  {t("tab_editor.articulation")}
                </span>
                <div className='grid grid-cols-2 gap-1.5'>
                  {ARTICULATIONS.map((a) => (
                    <button
                      key={a.type}
                      onClick={() => toggleArticulationOnSelection(a.type)}
                      disabled={
                        selectedNotes.length === 0 &&
                        !(a.type === "isDead" && !isBlockSelection && selectedCell)
                      }
                      title={
                        t(`tab_editor.articulations.${a.type}`, a.label) +
                        (isBlockSelection ? ` — ${t("tab_editor.on_every_note")}` : "")
                      }
                      className={cn(
                        "flex items-center gap-2 rounded px-2 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                        hasArticulation(a.type)
                          ? a.activeClass
                          : "border border-zinc-800 bg-zinc-800/40 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200",
                      )}>
                      <span className='flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-950/60 text-[11px] font-bold'>
                        {a.letter}
                      </span>
                      {t(`tab_editor.articulations.${a.type}`, a.label)}
                    </button>
                  ))}
                </div>
                <AnimatePresence initial={false}>
                  {bentNotes.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className='overflow-hidden'>
                      <div className='flex gap-1 pt-1.5'>
                        {BEND_AMOUNTS.map((b) => (
                          <Button
                            key={b.value}
                            type='button'
                            variant='subtle'
                            size='sm'
                            title={t(`tab_editor.bends.b${String(b.value).replace(".", "_")}`, b.label)}
                            onClick={() => setSelectedBendAmount(b.value)}
                            className={cn(
                              "flex-1 px-0",
                              bentNotes.every(
                                (note) => (note.bendSemitones ?? 2) === b.value,
                              ) && "bg-white/25 text-white hover:bg-white/25",
                            )}>
                            {b.short}
                          </Button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className='space-y-2'>
                <div className='flex items-baseline justify-between gap-2'>
                  <span className='text-[11px] font-semibold text-zinc-500'>
                    {t("tab_editor.finger")}
                  </span>
                  {selectedFinger !== null && (
                    <span className='text-[11px] font-semibold text-zinc-400'>
                      {t(`tab_editor.fingers.f${selectedFinger}`)}
                    </span>
                  )}
                </div>
                <div className='flex gap-1.5'>
                  {FINGERS.map((finger) => (
                    <button
                      key={finger}
                      onClick={() => applyFinger(finger)}
                      disabled={frettedNotes.length === 0}
                      aria-pressed={selectedFinger === finger}
                      title={t(`tab_editor.fingers.f${finger}`)}
                      className={cn(
                        "flex h-8 flex-1 items-center justify-center rounded text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                        selectedFinger === finger
                          ? "bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/40"
                          : "bg-zinc-800/40 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200",
                      )}>
                      {finger}
                    </button>
                  ))}
                </div>
              </div>

              <div className='space-y-2'>
                <div className='flex items-baseline justify-between gap-2'>
                  <span className='text-[11px] font-semibold text-zinc-500'>
                    {t("tab_editor.picking")}
                  </span>
                  <span className='text-[11px] font-semibold text-zinc-500'>
                    Shift + ↓ / ↑
                  </span>
                </div>
                <div className='flex gap-1.5'>
                  {PICK_STROKES.map((p) => (
                    <button
                      key={p.value}
                      onClick={() => applyPickStroke(p.value)}
                      title={
                        isBlockSelection
                          ? t("tab_editor.pick_marks_block", {
                              name: t(`tab_editor.pick.${p.value}`, p.label),
                              count: selectedBeatCount,
                            })
                          : t("tab_editor.pick_marks_beat", {
                              name: t(`tab_editor.pick.${p.value}`, p.label),
                            })
                      }
                      className={cn(
                        "flex h-9 flex-1 items-center justify-center gap-2 rounded text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                        selectedPickStroke === p.value
                          ? "bg-cyan-500/20 text-cyan-400 ring-1 ring-cyan-500/40"
                          : "bg-zinc-800/40 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200",
                      )}>
                      <PickStrokeIcon stroke={p.value} size={13} />
                      {t(`tab_editor.pick.${p.value}`, p.label)}
                    </button>
                  ))}
                  <Button
                    variant='subtle'
                    size='icon'
                    onClick={removePickStroke}
                    disabled={!selectedPickStroke}
                    title={t("tab_editor.remove_pick")}
                    aria-label={t("tab_editor.remove_pick")}
                    className='shrink-0 text-zinc-400 disabled:opacity-30'>
                    <LucideEraser size={13} />
                  </Button>
                </div>
                <Button
                  type='button'
                  variant='subtle'
                  size='sm'
                  onClick={applyAlternatePicking}
                  className='w-full'>
                  <PickStrokeIcon stroke='down' size={13} />
                  <PickStrokeIcon stroke='up' size={13} />
                  {isBlockSelection
                    ? t("tab_editor.alternate_selection")
                    : t("tab_editor.alternate_measure")}
                </Button>
              </div>

              <div className='space-y-2'>
                <span className='text-[11px] font-semibold text-zinc-500'>
                  {t("tab_editor.time_signature")}
                </span>
                <div className='grid grid-cols-6 gap-1'>
                  {TIME_SIGNATURES.map((ts) => (
                    <Button
                      key={`${ts[0]}/${ts[1]}`}
                      type='button'
                      variant='subtle'
                      size='sm'
                      onClick={() =>
                        updateTimeSignature(selectedCell.measureIdx, ts)
                      }
                      title={t("tab_editor.ts_title", {
                        ts: `${ts[0]}/${ts[1]}`,
                        n: selectedCell.measureIdx + 1,
                      })}
                      className={cn(
                        "px-0",
                        selectedMeasure?.timeSignature[0] === ts[0] &&
                          selectedMeasure?.timeSignature[1] === ts[1] &&
                          "bg-white/25 text-white hover:bg-white/25",
                      )}>
                      {ts[0]}/{ts[1]}
                    </Button>
                  ))}
                </div>
              </div>

              <div className='space-y-2'>
                <span className='text-[11px] font-semibold text-zinc-500'>
                  {t("tab_editor.measure_steps_label")}
                </span>
                <div className='flex gap-1'>
                  {STEP_OPTIONS.map((s) => (
                    <Button
                      key={s.value}
                      type='button'
                      variant='subtle'
                      size='sm'
                      onClick={() =>
                        updateMeasureSteps(selectedCell.measureIdx, s.value)
                      }
                      title={t(`tab_editor.steps.${s.value}`, s.title)}
                      className={cn(
                        "flex-1 px-0",
                        measures[selectedCell.measureIdx]?.beats.length ===
                          s.value && "bg-white/25 text-white hover:bg-white/25",
                      )}>
                      {s.value}
                    </Button>
                  ))}
                </div>
                {selectedMeasure && !isMeasureComplete(selectedMeasure) && (
                  <div className='space-y-2 rounded-lg bg-rose-500/10 p-2'>
                    <p className='flex items-start gap-2 text-[11px] font-semibold leading-relaxed text-rose-400'>
                      <LucideTriangleAlert
                        size={13}
                        className='mt-px shrink-0'
                      />
                      <span>
                        {t("tab_editor.beats_add_up", {
                          sum: formatQuarters(
                            beatsDurationInQuarters(selectedMeasure.beats),
                          ),
                          total: formatQuarters(
                            measureDurationInQuarters(
                              selectedMeasure.timeSignature,
                            ),
                          ),
                          ts: `${selectedMeasure.timeSignature[0]}/${selectedMeasure.timeSignature[1]}`,
                        })}
                      </span>
                    </p>
                    <Button
                      type='button'
                      variant='subtle'
                      size='sm'
                      onClick={() => fixMeasureLength(selectedCell.measureIdx)}
                      title={t("tab_editor.fill_hint")}
                      className='w-full bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 hover:text-rose-200'>
                      {t("tab_editor.fill_with_rests")}
                    </Button>
                  </div>
                )}
              </div>

              <div className='flex flex-col gap-2'>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={clearSelectedNotesInGrid}
                  disabled={selectedNoteCount === 0}
                  className='w-full'>
                  <LucideEraser size={13} />
                  {t("tab_editor.clear_notes", { count: selectedNoteCount })}
                </Button>
                <Button
                  type='button'
                  variant='destructive'
                  size='sm'
                  onClick={() => removeMeasure(selectedCell.measureIdx)}
                  disabled={measures.length === 1}
                  className='w-full'>
                  <LucideTrash2 size={13} />
                  {t("tab_editor.delete_measure")}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className='space-y-1'>
                <span className='text-xs font-bold text-zinc-200'>
                  {t("tab_editor.note_editor")}
                </span>
                <p className='text-[11px] font-semibold leading-relaxed text-zinc-500'>
                  {t("tab_editor.empty_hint")}
                </p>
              </div>
              <div className='space-y-3 text-[11px] font-semibold text-zinc-500'>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.navigate")}</span>
                  <span className='text-zinc-300'>↑ ↓ ← →</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.set_fret")}</span>
                  <span className='text-zinc-300'>0–9</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.fret_step")}</span>
                  <span className='text-zinc-300'>{t("tab_editor.keys.scroll")}</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.articulations")}</span>
                  <span className='text-zinc-300'>H P A X V T M</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.rest")}</span>
                  <span className='text-zinc-300'>R</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.tie")}</span>
                  <span className='text-zinc-300'>L</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.select_run")}</span>
                  <span className='text-zinc-300'>Shift + ← / →</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.picking_keys")}</span>
                  <span className='text-zinc-300'>Shift + ↓ / ↑</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.alt_picking")}</span>
                  <span className='text-zinc-300'>Shift + A</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.clear_keys")}</span>
                  <span className='text-zinc-300'>{t("tab_editor.keys.del")}</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.copy_paste")}</span>
                  <span className='text-zinc-300'>Ctrl+C / Ctrl+V</span>
                </div>
                <div className='flex items-center justify-between'>
                  <span>{t("tab_editor.keys.undo_redo")}</span>
                  <span className='text-zinc-300'>Ctrl+Z / Ctrl+Y</span>
                </div>
              </div>
            </>
          )}
        </div>

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 50, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={cn(
                "fixed bottom-8 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-lg px-6 py-3 text-xs font-bold backdrop-blur-xl",
                toast.type === "success"
                  ? "bg-emerald-500 text-zinc-950"
                  : toast.type === "error"
                    ? "bg-red-500 text-white"
                    : "bg-zinc-800 text-zinc-100",
              )}>
              {toast.message}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {contextMenu && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              style={{ left: contextMenu.x, top: contextMenu.y }}
              className='fixed z-[110] min-w-[140px] overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 p-1'
              onClick={(e) => e.stopPropagation()}>
              <button
                onClick={handleCopySelection}
                className='flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs font-semibold text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100'>
                <span>{t("tab_editor.copy")}</span>
                <span className='text-[11px] text-zinc-500'>Ctrl+C</span>
              </button>
              <button
                onClick={() => {
                  handlePasteAtCursor();
                  setContextMenu(null);
                }}
                className='flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs font-semibold text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100'>
                <span>{t("tab_editor.paste")}</span>
                <span className='text-[11px] text-zinc-500'>Ctrl+V</span>
              </button>
              <button
                onClick={() => {
                  handleCopySelection();
                  handleDeleteSelection();
                }}
                className='flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs font-semibold text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100'>
                <span>{t("tab_editor.cut")}</span>
                <span className='text-[11px] text-zinc-500'>Ctrl+X</span>
              </button>
              <button
                onClick={handleDeleteSelection}
                className='flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/10'>
                <span>{t("tab_editor.clear_area")}</span>
                <span className='text-[11px] opacity-60'>Del</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <style jsx global>{`
          .custom-scrollbar::-webkit-scrollbar {
            height: 8px;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: rgba(255, 255, 255, 0.02);
            border-radius: 4px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 4px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.2);
          }
        `}</style>
      </div>
    </>
  );
}
