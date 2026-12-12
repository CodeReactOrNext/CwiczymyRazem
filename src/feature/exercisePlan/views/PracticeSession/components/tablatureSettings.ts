import {
  DEFAULT_METRONOME_SOUND,
  type MetronomeSoundKey,
  normalizeMetronomeSound,
} from "feature/exercisePlan/components/Metronome/utils/clickTones";
import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { PillPresetKey } from "./tablaturePillPresets";
import { DEFAULT_PILL_PRESET, PILL_PRESETS } from "./tablaturePillPresets";
import type { TablatureStylePatch } from "./useTablatureWorkerBridge";

export type PaletteKey =
  | "rainbow"
  | "stringCode"
  | "ocean"
  | "sunset"
  | "forest"
  | "neon"
  | "pastel"
  | "poster"
  | "vintage"
  | "colorblind"
  | "mono";
export type HitColorKey =
  | "emerald"
  | "cyan"
  | "amber"
  | "white"
  | "magenta"
  | "lime";
export type BackgroundKey =
  | "midnight"
  | "black"
  | "charcoal"
  | "navy"
  | "plum"
  | "paper"
  | "white"
  | "sepia";

export interface StringPalette {
  label: string;
  desc: string;
  /** String 1 (high e) → string 6 (low E). */
  colors: readonly string[];
  /** The same on a light board, for a palette that would go into the paper. */
  colorsOnLight?: readonly string[];
}

/** Fret-pill colour sets. `rainbow` is the palette the tab shipped with. */
export const STRING_PALETTES: Record<PaletteKey, StringPalette> = {
  rainbow: {
    label: "Rainbow",
    desc: "One hue per string",
    colors: ["#f87171", "#fb923c", "#facc15", "#4ade80", "#60a5fa", "#c084fc"],
  },
  stringCode: {
    label: "String code",
    desc: "Low E red, high e purple",
    // The six-colour string code shared by colour-coded string sets and the
    // note highways players arrive from: low E red, then yellow, blue, orange,
    // green, purple up to the high e. Listed high e first like every other
    // palette here, so it reads reversed against that.
    colors: ["#a855f7", "#22c55e", "#f97316", "#3b82f6", "#facc15", "#ef4444"],
  },
  ocean: {
    label: "Ocean",
    desc: "Cool blues and violets",
    colors: ["#22d3ee", "#38bdf8", "#60a5fa", "#818cf8", "#a78bfa", "#c084fc"],
  },
  sunset: {
    label: "Sunset",
    desc: "Warm reds through to gold",
    colors: ["#fb7185", "#f97316", "#fbbf24", "#f472b6", "#e11d48", "#c2410c"],
  },
  forest: {
    label: "Forest",
    desc: "Greens and teals",
    colors: ["#a3e635", "#4ade80", "#2dd4bf", "#22d3ee", "#15803d", "#0f766e"],
  },
  neon: {
    label: "Neon",
    desc: "Maximum contrast on a dark board",
    colors: ["#ff2d95", "#00e5ff", "#c4ff00", "#ff8a00", "#7c4dff", "#00ff9d"],
  },
  pastel: {
    label: "Pastel",
    desc: "Softer tones, easier on long sessions",
    colors: ["#fca5a5", "#fdba74", "#fde68a", "#a7f3d0", "#a5b4fc", "#d8b4fe"],
  },
  poster: {
    label: "Poster",
    desc: "Flat print colours, matte and bold",
    colors: ["#e05252", "#ef8a3c", "#e8b73a", "#3f9e63", "#4aa3df", "#8a63c9"],
  },
  vintage: {
    label: "Vintage",
    desc: "Dusty faded tones, old-poster feel",
    colors: ["#c8a24a", "#b56a4e", "#a3a08b", "#7a9e7e", "#6e86a0", "#9a7bb5"],
  },
  colorblind: {
    label: "Colourblind-safe",
    desc: "Okabe–Ito, distinct for most types",
    colors: ["#e69f00", "#56b4e9", "#009e73", "#f0e442", "#0072b2", "#d55e00"],
  },
  mono: {
    label: "Mono",
    desc: "Greyscale — rely on position, not colour",
    colors: ["#fafafa", "#e4e4e7", "#d4d4d8", "#a1a1aa", "#8b8b93", "#71717a"],
    colorsOnLight: ["#b4b4bb", "#a1a1aa", "#94949c", "#8b8b93", "#7d7d86", "#71717a"],
  },
};

/** A palette's colours as a board of that kind wears them. */
export const paletteColors = (palette: StringPalette, isLight: boolean | undefined): readonly string[] =>
  (isLight && palette.colorsOnLight) || palette.colors;

export interface TablatureBackground {
  label: string;
  desc: string;
  /** Board colour. Also tints the tuning gutter and the played-notes fade. */
  color: string;
  /**
   * Colour of everything drawn *on* the board — staff lines, bar lines, rhythm
   * notation, time signatures, chord pills. It has to invert for light boards,
   * otherwise the white-on-white staff simply vanishes.
   */
  ink: string;
  /** Light boards also flip the small HTML overlays sitting over the canvas. */
  isLight?: boolean;
}

/** Board backgrounds. `midnight` is the colour the tab shipped with. */
export const BACKGROUNDS: Record<BackgroundKey, TablatureBackground> = {
  midnight: {
    label: "Midnight",
    desc: "Default near-black",
    color: "#09090b",
    ink: "#ffffff",
  },
  black: {
    label: "True black",
    desc: "Deepest contrast, OLED friendly",
    color: "#000000",
    ink: "#ffffff",
  },
  charcoal: {
    label: "Charcoal",
    desc: "Lifted grey, softer glare",
    color: "#18181b",
    ink: "#ffffff",
  },
  navy: {
    label: "Navy",
    desc: "Cool blue-black",
    color: "#0b1220",
    ink: "#ffffff",
  },
  plum: {
    label: "Plum",
    desc: "Warm violet-black",
    color: "#140f1c",
    ink: "#ffffff",
  },
  paper: {
    label: "Paper",
    desc: "Warm white, print-like",
    color: "#faf7f2",
    ink: "#18181b",
    isLight: true,
  },
  white: {
    label: "White",
    desc: "Plain white sheet",
    color: "#ffffff",
    ink: "#18181b",
    isLight: true,
  },
  sepia: {
    label: "Sepia",
    desc: "Aged paper, low glare",
    color: "#f2e8d5",
    ink: "#3f2d1c",
    isLight: true,
  },
};

export interface HitColor {
  label: string;
  /** Solid fill painted over a sustained note. */
  fill: string;
  /** Brighter tone used for the glow and shockwave rings. */
  glow: string;
}

/** Colour the scoring feedback paints hit notes with. */
export const HIT_COLORS: Record<HitColorKey, HitColor> = {
  emerald: { label: "Emerald", fill: "#10b981", glow: "#34d399" },
  cyan: { label: "Cyan", fill: "#06b6d4", glow: "#22d3ee" },
  amber: { label: "Amber", fill: "#f59e0b", glow: "#fbbf24" },
  white: { label: "White", fill: "#e4e4e7", glow: "#ffffff" },
  magenta: { label: "Magenta", fill: "#d946ef", glow: "#f0abfc" },
  lime: { label: "Lime", fill: "#84cc16", glow: "#bef264" },
};

/**
 * Which viewer opens automatically when a practice session starts.
 *
 * Builds up to v2 of the store also offered `"highway"` (the 3D note highway,
 * since removed). The persist migration below heals that stored value back to
 * `"tab"`, and every read site falls through to the flat tab anyway.
 */
export type DefaultViewMode = "tab" | "notation";

/** Guards the value read out of localStorage — anything unknown means flat tab. */
export function normalizeDefaultViewMode(value: unknown): DefaultViewMode {
  return value === "notation" ? "notation" : "tab";
}

export type FretTextKey = "black" | "white" | "auto";

export interface FretTextColor {
  label: string;
  desc: string;
  /** Fixed colour, or undefined for the per-pill automatic choice. */
  color?: string;
}

/** Colour of the fret number printed inside each pill. */
export const FRET_TEXT_COLORS: Record<FretTextKey, FretTextColor> = {
  black: { label: "Black", desc: "Ink on bright pills", color: "#000000" },
  white: { label: "White", desc: "For darker palettes", color: "#ffffff" },
  auto: { label: "Auto", desc: "Follows each pill's brightness" },
};

export type NoteStyleKey = "headTail" | "bar";

/** How a note's length is drawn on the tab. */
export const NOTE_STYLES: Record<NoteStyleKey, { label: string; desc: string }> =
  {
    headTail: {
      label: "Head + tail",
      desc: "Solid head, thin sustain tail",
    },
    bar: { label: "Solid bar", desc: "One block for the whole length" },
  };

/**
 * How much the board is allowed to cost. `auto` goes lite on a phone or tablet
 * that is weak on paper or was caught dropping frames; `lite` and `full` are
 * the player's own call, on any device.
 */
export type TabPerformanceMode = "auto" | "lite" | "full";
export const TAB_PERFORMANCE_MODES: readonly TabPerformanceMode[] = [
  "auto",
  "lite",
  "full",
];

/** A phone's board is drawn at no more than this many canvas pixels per CSS
 *  pixel: at a phone's pixel density a 3× board costs over twice a 2× one and
 *  can't be told from it. */
export const PHONE_MAX_DPR = 2;
/** The lite board's resolution. A whole number on purpose: at 1.5× every
 *  one-pixel line and pill edge landed on half pixels and came out uneven and
 *  soft — it read as a broken tab, not a lighter one. */
export const LITE_MAX_DPR = 2;

export const FRET_FONT_MIN = 0.8;
export const FRET_FONT_MAX = 1.4;

/** Horizontal spread — multiplier on the beat width. Mirrors the old zoom range. */
export const NOTE_SPACING_MIN = 0.3;
export const NOTE_SPACING_MAX = 1.75;

/** Vertical distance between strings, in world px (the renderer's base is 32). */
export const STRING_SPACING_MIN = 22;
export const STRING_SPACING_MAX = 46;
export const STRING_SPACING_DEFAULT = 32;

/** AlphaTab's own `display.scale` — overall size of the rendered sheet music. */
export const NOTATION_ZOOM_MIN = 0.6;
export const NOTATION_ZOOM_MAX = 1.6;

/** AlphaTab's own `display.stretchForce` — horizontal spacing between notes. */
export const NOTATION_SPACING_MIN = 0.6;
export const NOTATION_SPACING_MAX = 1.8;

export interface TablatureSettings {
  // ── Session ──
  /** View shown when a practice session opens an exercise with tablature. */
  defaultViewMode: DefaultViewMode;
  /** Which synthesised click the metronome plays (tab view and count-in). */
  metronomeSound: MetronomeSoundKey;
  // ── Shape ──
  pillPreset: PillPresetKey;
  noteStyle: NoteStyleKey;
  /** Multiplier on the fret-number type size (1 = the worker's 13px base). */
  fretFontScale: number;
  fretTextColor: FretTextKey;
  /** Horizontal spread of the score (1 = default beat width). */
  noteSpacing: number;
  /** Vertical gap between strings, in world px. */
  stringSpacing: number;
  /**
   * Turns the staff upside down — low E on the top line.
   *
   * Not a handedness setting: tab's string order is the same for both hands
   * (see `stringRow`). It is for players on a right-handed guitar strung the
   * other way round, whose lowest string sits where the tab draws the highest.
   */
  flipStrings: boolean;
  /**
   * Mirrors the board: the piece starts at the right edge and the cursor travels
   * left. Time still reads in one direction, it is just the other one — for
   * players who want the tab to face the same way as their neck.
   */
  rightToLeft: boolean;
  /**
   * The standing board: the tab holds still a page at a time and the cursor
   * travels across it, instead of the tab sliding under a fixed cursor. Notes
   * that stand still stay sharp on any screen.
   */
  pagedScroll: boolean;
  // ── Colour ──
  palette: PaletteKey;
  hitColor: HitColorKey;
  background: BackgroundKey;
  // ── Visible elements ──
  showRhythmLane: boolean;
  showChordNames: boolean;
  showTuningGutter: boolean;
  showMeasureLines: boolean;
  /** "1 e & a" under the staff — how each beat is counted out loud. */
  showCounting: boolean;
  showTechniqueLabels: boolean;
  /** The drawn hand beside the board, where the exercise carries fingering. */
  showFingeringHand: boolean;
  // ── Feedback ──
  hitAnimations: boolean;
  /** "Early"/"Late"/"+" over notes and a late note's fill starting where it was
   *  played. Visual only — timing still scores either way. */
  timingHints: boolean;
  ambientGlow: boolean;
  /** The same glow on the phone layout, off unless asked for: a screen-wide
   *  blended layer restyled every frame costs a phone's GPU far more than it
   *  costs a desktop's. */
  ambientGlowPhone: boolean;
  // ── Performance ──
  performanceMode: TabPerformanceMode;
  /** Set by the board itself the first time a phone can't hold the frame rate
   *  (framePace.ts) — `auto` then runs lite from there on. */
  slowBoardSeen: boolean;
  // ── Notation ──
  /** Renders the standard-notation (sheet music) viewer on a black board instead of white paper. */
  notationDarkMode: boolean;
  /** Overall size of the rendered sheet music (AlphaTab `display.scale`, 1 = 100%). */
  notationZoom: number;
  /** Horizontal spacing between notes (AlphaTab `display.stretchForce`, 1 = default). */
  notationSpacing: number;
}

export const DEFAULT_SETTINGS: TablatureSettings = {
  defaultViewMode: "tab",
  metronomeSound: DEFAULT_METRONOME_SOUND,
  pillPreset: DEFAULT_PILL_PRESET,
  noteStyle: "headTail",
  fretFontScale: 1,
  fretTextColor: "black",
  noteSpacing: 1,
  stringSpacing: STRING_SPACING_DEFAULT,
  flipStrings: false,
  rightToLeft: false,
  pagedScroll: true,
  palette: "rainbow",
  hitColor: "emerald",
  background: "midnight",
  showRhythmLane: true,
  showChordNames: true,
  showTuningGutter: true,
  showMeasureLines: true,
  showCounting: true,
  showTechniqueLabels: true,
  showFingeringHand: true,
  hitAnimations: true,
  timingHints: true,
  ambientGlow: true,
  ambientGlowPhone: false,
  performanceMode: "auto",
  slowBoardSeen: false,
  notationDarkMode: false,
  notationZoom: 1,
  notationSpacing: 1,
};

/**
 * Heals whatever an older build left in localStorage into a complete, valid
 * settings object — see the persist `version` note in the store below.
 * Exported so the healing of each option can be tested without going
 * through the persist middleware.
 */
export function migrateTablatureSettings(
  persisted: unknown,
  version?: number,
): TablatureSettings {
  const s = {
    ...DEFAULT_SETTINGS,
    ...(persisted as Partial<TablatureSettings>),
  };
  // v6 made the standing board the default. Every older install stored the
  // whole settings object, so its `false` is the old default, not a choice —
  // move it over too.
  if (version !== undefined && version < 6) s.pagedScroll = true;
  s.defaultViewMode = normalizeDefaultViewMode(s.defaultViewMode);
  s.metronomeSound = normalizeMetronomeSound(s.metronomeSound);
  if (!(s.pillPreset in PILL_PRESETS))
    s.pillPreset = DEFAULT_SETTINGS.pillPreset;
  if (!(s.noteStyle in NOTE_STYLES)) s.noteStyle = DEFAULT_SETTINGS.noteStyle;
  if (!(s.palette in STRING_PALETTES)) s.palette = DEFAULT_SETTINGS.palette;
  if (!(s.hitColor in HIT_COLORS)) s.hitColor = DEFAULT_SETTINGS.hitColor;
  if (!(s.background in BACKGROUNDS))
    s.background = DEFAULT_SETTINGS.background;
  if (!(s.fretTextColor in FRET_TEXT_COLORS)) {
    s.fretTextColor = DEFAULT_SETTINGS.fretTextColor;
  }
  if (!TAB_PERFORMANCE_MODES.includes(s.performanceMode)) {
    s.performanceMode = DEFAULT_SETTINGS.performanceMode;
  }
  s.slowBoardSeen = s.slowBoardSeen === true;
  return s;
}

interface TablatureSettingsStore extends TablatureSettings {
  set: <K extends keyof TablatureSettings>(
    key: K,
    value: TablatureSettings[K],
  ) => void;
  reset: () => void;
}

/**
 * Every tablature personalisation the practice session offers, persisted under
 * one localStorage key. Zoom and viewer height stay out of here on purpose:
 * they are dragged/stepped live from the tab itself rather than configured.
 */
export const useTablatureSettings = create<TablatureSettingsStore>()(
  persist(
    (setState) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) =>
        setState({ [key]: value } as Partial<TablatureSettings>),
      reset: () => setState({ ...DEFAULT_SETTINGS }),
    }),
    {
      name: "practice-tab-settings",
      // v3 dropped the 3D highway; anyone who had it as their default view is
      // migrated back to the flat tab below. v4 added the flipped-string staff,
      // which the defaults spread in the migration fills in as "off". v5 added
      // the metronome sound picker, filled in as the classic beep the same way.
      // v6 switched everyone onto the standing (paged) board.
      version: 6,
      /**
       * Drops stored choices that no longer exist (an option removed between
       * builds) back to their default, so the pickers show a real selection
       * instead of nothing. The lookups in `useTablatureStyle` guard the same
       * case at read time; this just heals the stored value once.
       */
      migrate: migrateTablatureSettings,
    },
  ),
);

/** The settings that make up the board's look. */
type TablatureLookSettings = Pick<
  TablatureSettings,
  | "pillPreset"
  | "noteStyle"
  | "hitColor"
  | "fretFontScale"
  | "fretTextColor"
  | "stringSpacing"
  | "flipStrings"
  | "rightToLeft"
  | "pagedScroll"
  | "showRhythmLane"
  | "showChordNames"
  | "showMeasureLines"
  | "showCounting"
  | "showTechniqueLabels"
  | "hitAnimations"
  | "timingHints"
>;

/**
 * The worker STYLE patch for these settings on this palette and board. Pure,
 * so places without the settings store (the MCP tab preview, on the server)
 * get the very same look from `DEFAULT_SETTINGS`.
 */
export function tablatureStylePatch(
  settings: TablatureLookSettings,
  board: TablatureBackground,
): TablatureStylePatch {
  const pill =
    PILL_PRESETS[settings.pillPreset] ??
    PILL_PRESETS[DEFAULT_SETTINGS.pillPreset];
  const hit =
    HIT_COLORS[settings.hitColor] ?? HIT_COLORS[DEFAULT_SETTINGS.hitColor];
  const fretText =
    FRET_TEXT_COLORS[settings.fretTextColor] ??
    FRET_TEXT_COLORS[DEFAULT_SETTINGS.fretTextColor];
  return {
    pillHeight: pill.height,
    pillCorner: pill.corner,
    noteTails: settings.noteStyle !== "bar",
    fretFontScale: settings.fretFontScale,
    hitFill: hit.fill,
    hitGlow: hit.glow,
    background: board.color,
    ink: board.ink,
    stringSpacing: settings.stringSpacing,
    flipStrings: settings.flipStrings,
    rightToLeft: settings.rightToLeft,
    pagedScroll: settings.pagedScroll,
    // "auto" is resolved per pill inside the worker, which knows each note's colour.
    fretText: fretText.color ?? "auto",
    showRhythmLane: settings.showRhythmLane,
    showChordNames: settings.showChordNames,
    showMeasureLines: settings.showMeasureLines,
    showCounting: settings.showCounting,
    showTechniqueLabels: settings.showTechniqueLabels,
    hitAnimations: settings.hitAnimations,
    timingHints: settings.timingHints,
  };
}

interface DeviceHints {
  /** Chrome's rounded-down RAM in GB (0.25–8); absent in Safari and Firefox. */
  deviceMemory?: number;
}

/**
 * A device that is weak on paper: 2–3 GB of RAM. Deliberately narrow — most
 * phones that struggle don't say so, and are caught by how their frames
 * actually run instead (framePace.ts). The core count is no help: Safari
 * reports a handful of cores for every iPhone, the fastest included.
 */
export function isWeakDevice(hints: DeviceHints | undefined): boolean {
  return typeof hints?.deviceMemory === "number" && hints.deviceMemory <= 2;
}

/**
 * Whether the board runs lite: the player's choice, or `auto` deciding for a
 * handheld — the phone board, or any board on a touch-first device (a tablet
 * gets the desktop board, but a phone's hardware).
 */
export function resolveTabLite(
  mode: TabPerformanceMode,
  handheld: boolean,
  slowBoardSeen: boolean,
  weakDevice: boolean,
): boolean {
  if (mode === "lite") return true;
  if (mode === "full") return false;
  return handheld && (slowBoardSeen || weakDevice);
}

/** A device whose main pointer is a finger: phones and tablets, not a laptop with a touchscreen. */
export const TOUCH_PRIMARY_QUERY = "(pointer: coarse)";

/**
 * The look the lite board is sent instead of the player's: no hit animations
 * and the standing page (nothing scrolls, so nearly every frame is the cursor
 * and the notes under it), plus the worker's own `lite` switch.
 */
export function liteTablatureStyle(
  style: TablatureStylePatch,
): TablatureStylePatch {
  return { ...style, lite: true, hitAnimations: false, pagedScroll: true };
}

/** The stage is read from a guitar's length away: its notes and the gaps between its strings grow by this. */
const STAGE_GROWTH = 1.125;
/** Six strings' gaps and half a note may take this much of the board (world px): past it the counting row falls off its bottom. */
const STAGE_NECK_ROOM = 202;

function stageSizes({ pillHeight, pillCorner, fretFontScale, stringSpacing }: TablatureStylePatch): TablatureStylePatch {
  if (pillHeight === undefined || stringSpacing === undefined) return {};
  const growth = Math.max(1, Math.min(STAGE_GROWTH, STAGE_NECK_ROOM / (stringSpacing * 5 + pillHeight / 2)));
  return {
    pillHeight: Math.round(pillHeight * growth),
    ...(pillCorner !== undefined && { pillCorner: Math.round(pillCorner * growth) }),
    fretFontScale: (fretFontScale ?? 1) * growth,
    stringSpacing: Math.round(stringSpacing * growth),
  };
}

/**
 * The player's board as the stage wears it: larger, and on the room's dark glass,
 * which no light board's dark ink would be seen on — so there it takes the default
 * dark board's colours, and keeps everything else the player chose.
 */
export function stageTablatureStyle(
  style: TablatureStylePatch,
  isLightBoard: boolean,
): TablatureStylePatch {
  const { color, ink } = BACKGROUNDS.midnight;
  return {
    ...style,
    ...stageSizes(style),
    ...(isLightBoard && { background: color, ink }),
    seeThrough: true,
    showCounting: false,
    // The stage's effects need to know where the cursor stands; nothing else does.
    reportCursor: true,
  };
}

/**
 * Resolves the stored settings into what the renderers actually consume: the
 * worker STYLE patch plus the raw palette (which has to reach the render data
 * separately, since pill colours are baked into each note there).
 */
export function useTablatureStyle(): {
  settings: TablatureSettings;
  palette: readonly string[];
  /** Board colour — also needed on the viewer's own container element. */
  background: string;
  /** True for light boards, so HTML overlays over the canvas can flip too. */
  isLightBoard: boolean;
  style: TablatureStylePatch;
} {
  const settings = useTablatureSettings();
  // Every lookup below falls back to the default, because these keys come from
  // localStorage: a value saved by an older build (an option since renamed or
  // dropped) would otherwise resolve to undefined and crash the whole session.
  const board =
    BACKGROUNDS[settings.background] ??
    BACKGROUNDS[DEFAULT_SETTINGS.background];
  const palette = paletteColors(
    STRING_PALETTES[settings.palette] ??
      STRING_PALETTES[DEFAULT_SETTINGS.palette],
    board.isLight,
  );

  const {
    pillPreset,
    noteStyle,
    hitColor,
    fretFontScale,
    fretTextColor,
    stringSpacing,
    flipStrings,
    rightToLeft,
    pagedScroll,
    showRhythmLane,
    showChordNames,
    showMeasureLines,
    showCounting,
    showTechniqueLabels,
    hitAnimations,
    timingHints,
  } = settings;
  const style = useMemo<TablatureStylePatch>(
    () =>
      tablatureStylePatch(
        {
          pillPreset,
          noteStyle,
          hitColor,
          fretFontScale,
          fretTextColor,
          stringSpacing,
          flipStrings,
          rightToLeft,
          pagedScroll,
          showRhythmLane,
          showChordNames,
          showMeasureLines,
          showCounting,
          showTechniqueLabels,
          hitAnimations,
          timingHints,
        },
        board,
      ),
    [
      board,
      pillPreset,
      noteStyle,
      hitColor,
      fretFontScale,
      fretTextColor,
      stringSpacing,
      flipStrings,
      rightToLeft,
      pagedScroll,
      showRhythmLane,
      showChordNames,
      showMeasureLines,
      showCounting,
      showTechniqueLabels,
      hitAnimations,
      timingHints,
    ],
  );

  return {
    settings,
    palette,
    background: board.color,
    isLightBoard: !!board.isLight,
    style,
  };
}
