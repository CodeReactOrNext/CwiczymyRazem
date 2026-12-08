import { Button } from "assets/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "assets/components/ui/dropdown-menu";
import { Slider } from "assets/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import type {
  RecordingTempoMap,
  TempoAnchor,
} from "feature/backingTrack/utils/tempoMap";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { useTranslation } from "hooks/useTranslation";
import {
  AudioLines,
  ChevronLeft,
  Loader2,
  Minus,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  Undo2,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import type { RecordingData } from "../services/recordingAnalysis";
import { stretchRecording } from "../services/recordingAnalysis";
import {
  SyncPlayer,
  type SyncSound,
  type SyncVideo,
} from "../services/syncPlayer";
import {
  drawSongMap,
  drawTimeline,
  GUTTER_W,
  hitLine,
  RULER_H,
  secToX,
  songOutline,
  type TimelineView,
  xToSec,
} from "../utils/drawTimeline";
import { nearestOnset } from "../utils/recordingFeatures";
import { type BarFit, barHealth, followBars } from "../utils/syncFit";
import {
  isPinned,
  neighboursOf,
  placeByEar,
  shiftedBy,
  syncMap,
  type SyncState,
  withoutPin,
  withPoint,
} from "../utils/syncState";
import {
  barAtBeat,
  firstNoteFrom,
  type TabTimeline,
} from "../utils/tabTimeline";
import { ShortcutsMenu } from "./ShortcutsMenu";

const RATES = ["0.5", "0.75", "1"] as const;
type Rate = (typeof RATES)[number];

/** Once someone has pinned a bar, the tool stops teaching. */
const TAUGHT_KEY = "rq_tab_sync_taught";

type Hint =
  | { kind: "start" }
  | { kind: "drift"; bar: number }
  | { kind: "grab"; bar: number };

interface Drag {
  beat: number;
  startX: number;
  grabDx: number;
  moved: boolean;
  snapped: boolean;
  all: boolean;
  base: SyncState;
  baseSec: number;
  before: string;
  lastX: number;
  alt: boolean;
}

export interface TabSyncSummary {
  good: number;
  total: number;
  /** Track of the part on screen, which a song it is pinned to opens on. */
  trackIndex: number;
}

/** A video that plays the music instead of the recording's own file. */
export interface SyncToolVideo {
  /** Null until the player has loaded. */
  source: SyncVideo | null;
  /** How much later a moment of the recording comes in the video, in seconds. */
  shiftSec: number;
}

interface TabSyncToolProps {
  title: string;
  timeline: TabTimeline;
  recording: RecordingData;
  recordingName: string;
  initialState: SyncState;
  /** Where the tool started on this recording — "Start over" goes back here. */
  guess: SyncState;
  /** Beats a person put in place; without it, every pin counts as one. */
  initialPlaced?: readonly number[];
  /** Every change, as it settles, with the beats a person placed. The caller saves it. */
  onChange: (state: SyncState, placed: number[]) => void;
  onDone: (summary: TabSyncSummary) => void;
  onBack: () => void;
  /** Where Back leads, when it isn't My Tabs. */
  backLabel?: string;
  onChangeRecording?: () => void;
  onRemoveRecording?: () => void;
  /** Set to hear a video in place of the recording. */
  video?: SyncToolVideo | null;
  /** Replaces following bar by bar: the whole song through the beats a person placed. */
  onAutoSync?: (placed: TempoAnchor[]) => Promise<SyncState>;
  /** Beside the lane. */
  aside?: ReactNode;
  /** The caller is playing the video itself: the tool keeps quiet. */
  locked?: boolean;
}

const readTaught = () => {
  try {
    return localStorage.getItem(TAUGHT_KEY) === "1";
  } catch {
    return false;
  }
};

const fmtTime = (sec: number, locale: string) => {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const tenths = rest.toLocaleString(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    minimumIntegerDigits: 2,
  });
  return `${m}:${tenths}`;
};

const pinnedSetOf = (state: SyncState) =>
  new Set<number>([0, ...state.anchors.map((anchor) => anchor.beat)]);

function barRanges(bars: number[]): string {
  const out: [number, number][] = [];
  for (const bar of bars) {
    const last = out[out.length - 1];
    if (last && bar === last[1] + 1) last[1] = bar;
    else out.push([bar, bar]);
  }
  const text = out
    .slice(0, 4)
    .map(([a, b]) => (a === b ? String(a) : `${a}–${b}`));
  return out.length > 4 ? `${text.join(", ")}…` : text.join(", ");
}

export function TabSyncTool({
  title,
  timeline,
  recording,
  recordingName,
  initialState,
  guess,
  initialPlaced,
  onChange,
  onDone,
  onBack,
  backLabel,
  onChangeRecording,
  onRemoveRecording,
  video = null,
  onAutoSync,
  aside,
  locked = false,
}: TabSyncToolProps) {
  const { t, i18n } = useTranslation("backing_track");
  const locale = i18n?.language ?? "en";
  // The desktop title bar sits above everything, 40px tall.
  const { isElectron } = useElectronWindowControls();
  // No hits known (a video nobody listened to yet): nothing to see or to
  // measure, the bars go in by ear.
  const byEar = recording.buffer === null && !recording.onsets.length;

  // ── Sync state: refs for the frame loop and the pointer, React for the chrome
  const [health, setHealth] = useState<BarFit[]>(() =>
    barHealth(timeline, syncMap(initialState), recording.onsets),
  );
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const syncRef = useRef(initialState);
  const mapRef = useRef<RecordingTempoMap>(syncMap(initialState));
  const pinnedRef = useRef(pinnedSetOf(initialState));
  const healthRef = useRef<BarFit[]>(health);
  const manualRef = useRef(
    new Set(initialPlaced ?? initialState.anchors.map((anchor) => anchor.beat)),
  );
  const undoRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);

  // ── View, transport, pointer
  const viewRef = useRef<TimelineView>({ start: 0, pps: 80 });
  const sizeRef = useRef({ w: 0, h: 0, ow: 0, oh: 0, dpr: 1 });
  const posRef = useRef(Math.max(0, initialState.offsetSec - 2));
  const dragRef = useRef<Drag | null>(null);
  const panRef = useRef<{
    startX: number;
    start: number;
    moved: boolean;
  } | null>(null);
  const hoverRef = useRef<number | null>(null);
  const selectedRef = useRef<number | null>(null);
  const followPausedUntil = useRef(0);
  const dirtyRef = useRef(true);
  const outlineRef = useRef<Float32Array | null>(null);
  const playerRef = useRef<SyncPlayer | null>(null);
  const driftShownRef = useRef(false);
  const viewReadyRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<Rate>("1");
  const [preparingRate, setPreparingRate] = useState<Rate | null>(null);
  const [clickOn, setClickOn] = useState(true);
  const [notesOn, setNotesOn] = useState(true);
  const [recordingVolume, setRecordingVolume] = useState(0.9);
  const [partIndex, setPartIndex] = useState(0);
  const [hint, setHint] = useState<Hint | null>(() =>
    byEar || readTaught() ? null : { kind: "start" },
  );
  const soundRef = useRef({ click: true, notes: true, part: 0, rate: 1 });

  const mainRef = useRef<HTMLCanvasElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const songMapBoxRef = useRef<HTMLDivElement>(null);
  const dragTipRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const whereRef = useRef<HTMLDivElement>(null);
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const part = timeline.parts[partIndex] ?? null;
  const totalBars = timeline.bars.length;
  const judged = health.filter((fit) => fit !== null).length;
  const good = health.filter((fit) => fit === "ok").length;
  const dirty = () => {
    dirtyRef.current = true;
  };

  // ── Applying a change ─────────────────────────────────────────────────────
  const snapshot = () =>
    JSON.stringify({ sync: syncRef.current, manual: [...manualRef.current] });

  /** Live: refs only, and the health of the bars in view, so a drag never waits on React. */
  const applyLive = (next: SyncState) => {
    syncRef.current = next;
    mapRef.current = syncMap(next);
    pinnedRef.current = pinnedSetOf(next);
    const { w } = sizeRef.current;
    const view = viewRef.current;
    const from = barAtBeat(
      timeline.bars,
      mapRef.current.beatForSec(xToSec(view, GUTTER_W)),
    );
    const to = barAtBeat(
      timeline.bars,
      mapRef.current.beatForSec(xToSec(view, w)),
    );
    healthRef.current = barHealth(timeline, mapRef.current, recording.onsets, {
      from: from - 1,
      to: to + 1,
      previous: healthRef.current,
    });
    dirty();
  };

  const allGreenSaid = useRef(false);
  /** Settled: everything recomputed, the chrome updated and the caller told. */
  const commit = (next: SyncState, before: string | null, quiet = false) => {
    applyLive(next);
    const full = barHealth(timeline, mapRef.current, recording.onsets);
    healthRef.current = full;
    setHealth(full);
    if (before !== null && before !== snapshot()) {
      undoRef.current.push(before);
      if (undoRef.current.length > 300) undoRef.current.shift();
      redoRef.current = [];
      setHistory({ undo: undoRef.current.length, redo: 0 });
    }
    onChange(next, [...manualRef.current]);
    const judgedNow = full.filter((fit) => fit !== null).length;
    if (
      judgedNow > 0 &&
      full.every((fit) => fit !== "off") &&
      before !== null &&
      !allGreenSaid.current
    ) {
      allGreenSaid.current = true;
      // Automatic sync says it in its own words.
      if (!quiet) toast.success(t("sync.toast_all_green"));
    }
  };

  const restore = (json: string) => {
    const parsed = JSON.parse(json) as { sync: SyncState; manual: number[] };
    manualRef.current = new Set(parsed.manual);
    commit(parsed.sync, null);
  };
  const undo = () => {
    const previous = undoRef.current.pop();
    if (!previous) return;
    redoRef.current.push(snapshot());
    restore(previous);
    setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });
  };
  const redo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(snapshot());
    restore(next);
    setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });
  };

  const markTaught = (beat: number) => {
    if (beat === 0 || byEar) return;
    try {
      if (localStorage.getItem(TAUGHT_KEY) !== "1") {
        localStorage.setItem(TAUGHT_KEY, "1");
        const bar = barAtBeat(timeline.bars, beat) + 1;
        toast(t("sync.toast_first_pin", { bar }));
      }
    } catch {
      /* private mode — the tool just keeps its hints */
    }
    setHint(null);
  };

  // ── View ──────────────────────────────────────────────────────────────────
  const visibleSec = () =>
    Math.max(0.1, (sizeRef.current.w - GUTTER_W) / viewRef.current.pps);
  const clampView = () => {
    const view = viewRef.current;
    const minPps = (sizeRef.current.w - GUTTER_W) / (recording.duration + 2);
    view.pps = Math.min(1600, Math.max(minPps, view.pps));
    view.start = Math.min(
      Math.max(-1.5, recording.duration + 1 - visibleSec()),
      Math.max(-1.5, view.start),
    );
  };
  const showBeat = (beat: number) => {
    const map = mapRef.current;
    const sec = map.secForBeat(beat);
    const barSec = (4 * 60) / map.bpmAtBeat(beat);
    viewRef.current.pps = Math.max(
      viewRef.current.pps,
      (sizeRef.current.w - GUTTER_W) / (barSec * 6),
    );
    viewRef.current.start = sec - visibleSec() * 0.3;
    clampView();
    followPausedUntil.current = performance.now() + 1500;
    dirty();
  };
  const zoomBy = (factor: number) => {
    const view = viewRef.current;
    const px = secToX(view, posRef.current);
    const anchorX =
      px > GUTTER_W && px < sizeRef.current.w
        ? px
        : GUTTER_W + (sizeRef.current.w - GUTTER_W) / 2;
    const at = xToSec(view, anchorX);
    view.pps *= factor;
    clampView();
    view.start = at - (anchorX - GUTTER_W) / view.pps;
    clampView();
    dirty();
  };

  // ── Transport ─────────────────────────────────────────────────────────────
  const sounds = useCallback(
    (from: number, to: number): SyncSound[] => {
      const map = mapRef.current;
      const out: SyncSound[] = [];
      const { click, notes, part: partAt } = soundRef.current;
      if (click) {
        let beat = Math.max(0, Math.ceil(map.beatForSec(from) - 1e-6));
        for (; beat <= timeline.totalBeats; beat++) {
          const sec = map.secForBeat(beat);
          if (sec >= to) break;
          if (sec < from) continue;
          const bar = timeline.bars[barAtBeat(timeline.bars, beat)];
          out.push({
            sec,
            kind: "click",
            accent: !!bar && Math.abs(bar.startBeat - beat) < 1e-6,
          });
        }
      }
      const tabPart = timeline.parts[partAt];
      if (notes && tabPart) {
        const lastBeat = map.beatForSec(to);
        let previousBeat = -1;
        for (
          let i = firstNoteFrom(tabPart.notes, map.beatForSec(from) - 1e-6);
          i < tabPart.notes.length;
          i++
        ) {
          const note = tabPart.notes[i];
          if (note.beat >= lastBeat) break;
          const sec = map.secForBeat(note.beat);
          if (sec < from) continue;
          // One pluck per chord is enough to hear where it lands.
          if (note.beat === previousBeat) continue;
          previousBeat = note.beat;
          const midi =
            note.midi ?? (tabPart.kind === "bass" ? 40 : 52) + note.fret;
          out.push({
            sec,
            kind: "note",
            midi,
            short: !!(note.palmMute || note.dead),
            low: tabPart.kind === "bass",
          });
        }
      }
      return out;
    },
    [timeline],
  );

  const pause = () => {
    const player = playerRef.current;
    if (!player?.playing) return;
    posRef.current = player.stop();
    setPlaying(false);
    dirty();
  };
  /** From the playhead, the file or the video; false while the video isn't there yet. */
  const startPlayer = (player: SyncPlayer, atRate: number): boolean => {
    const onEnded = () => {
      posRef.current = recording.duration;
      setPlaying(false);
      dirty();
    };
    if (!video) {
      player.play(posRef.current, atRate, sounds, onEnded);
      return true;
    }
    if (!video.source) return false;
    player.playVideo(
      video.source,
      {
        fromSec: posRef.current,
        rate: atRate,
        shiftSec: video.shiftSec,
        durationSec: recording.duration,
      },
      sounds,
      onEnded,
    );
    return true;
  };
  const play = () => {
    const player = playerRef.current;
    if (!player || locked) return;
    if (posRef.current >= recording.duration - 0.05) posRef.current = 0;
    if (!startPlayer(player, Number(rate))) return;
    setPlaying(true);
    if (hint?.kind === "start" || hint?.kind === "grab") setHint(null);
  };
  const togglePlay = () => (playerRef.current?.playing ? pause() : play());
  const seek = (sec: number) => {
    const wasPlaying = !!playerRef.current?.playing;
    if (wasPlaying) pause();
    posRef.current = Math.min(recording.duration, Math.max(0, sec));
    if (wasPlaying) play();
    dirty();
  };

  useEffect(() => {
    const player = new SyncPlayer(recording.buffer);
    player.onStalled = () => setPlaying(false);
    playerRef.current = player;
    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, [recording.buffer]);

  const videoSource = video?.source ?? null;
  useEffect(() => {
    playerRef.current?.setRecordingVolume(recordingVolume);
    videoSource?.setVolume(recordingVolume);
  }, [recordingVolume, videoSource]);

  const pickRate = (next: Rate) => {
    const value = Number(next);
    const player = playerRef.current;
    if (!player) return;
    const start = () => {
      setRate(next);
      soundRef.current.rate = value;
      if (player.playing) {
        posRef.current = player.stop();
        startPlayer(player, value);
      }
    };
    // A video slows down by itself; a file needs a stretched copy first.
    if (value === 1 || video || !recording.buffer || player.hasRate(value))
      return start();
    setPreparingRate(next);
    stretchRecording(recording.buffer, value)
      .then((buffer) => {
        player.addRate(value, buffer);
        start();
      })
      .catch(() => toast.error(t("sync.slow_failed")))
      .finally(() => setPreparingRate(null));
  };

  // Another source, or the video lined up anew: what is playing starts again
  // from the same spot, so a nudge is heard at once.
  const hasVideo = !!video;
  const shiftSec = video?.shiftSec ?? 0;
  const heardRef = useRef({ hasVideo, shiftSec });
  const restartRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    restartRef.current = () => {
      const player = playerRef.current;
      if (!player) return;
      if (player.playing) {
        posRef.current = player.stop();
        if (!startPlayer(player, Number(rate))) setPlaying(false);
      }
      // The file has no copy at this speed yet (a video needed none).
      if (!hasVideo && rate !== "1" && !player.hasRate(Number(rate)))
        pickRate(rate);
    };
  });
  useEffect(() => {
    const heard = heardRef.current;
    if (heard.hasVideo === hasVideo && heard.shiftSec === shiftSec) return;
    heardRef.current = { hasVideo, shiftSec };
    restartRef.current?.();
  }, [hasVideo, shiftSec]);

  // ── Pointer on the lane ───────────────────────────────────────────────────
  /** One beat to one moment. By ear, the bars nobody placed yet move along. */
  const placed = (base: SyncState, beat: number, sec: number) =>
    byEar
      ? placeByEar(base, beat, sec, manualRef.current)
      : withPoint(base, beat, sec);

  const sceneFor = () => ({
    view: viewRef.current,
    map: mapRef.current,
    width: sizeRef.current.w,
    timeline,
    pinned: pinnedRef.current,
  });

  const localX = (event: { clientX: number }) =>
    event.clientX - (mainRef.current?.getBoundingClientRect().left ?? 0);

  const showDragTip = (drag: Drag) => {
    const tip = dragTipRef.current;
    if (!tip) return;
    const state = syncRef.current;
    const map = mapRef.current;
    const barIndex = barAtBeat(timeline.bars, drag.beat);
    const bar = timeline.bars[barIndex];
    const isBar = !bar || Math.abs(bar.startBeat - drag.beat) < 1e-6;
    const name = drag.all
      ? t("sync.drag_all")
      : drag.beat >= timeline.totalBeats
        ? t("sync.drag_end")
        : isBar
          ? t("sync.drag_bar", { bar: barIndex + 1 })
          : t("sync.drag_beat", {
              bar: barIndex + 1,
              beat: Math.round(drag.beat - bar.startBeat) + 1,
            });
    let detail: string;
    if (drag.all) {
      const delta = (state.offsetSec - drag.base.offsetSec) * 1000;
      detail = `${delta >= 0 ? "+" : "−"}${Math.abs(Math.round(delta))} ms`;
    } else {
      const sec = map.secForBeat(drag.beat);
      const { prev, next } = neighboursOf(state, drag.beat);
      const parts: string[] = [];
      const bpm = (value: number) =>
        value.toLocaleString(locale, {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
        });
      if (prev)
        parts.push(
          `← ${bpm(((drag.beat - prev.beat) * 60) / (sec - prev.sec))} BPM`,
        );
      if (next)
        parts.push(
          `${bpm(((next.beat - drag.beat) * 60) / (next.sec - sec))} BPM →`,
        );
      if (!prev && !next) parts.push(fmtTime(sec, locale));
      detail = parts.join("   ");
    }
    tip.replaceChildren();
    const strong = document.createElement("b");
    strong.textContent = name;
    tip.append(strong);
    if (drag.snapped) {
      const span = document.createElement("span");
      span.className = "text-black/60";
      span.textContent = ` · ${t("sync.on_hit")}`;
      tip.append(span);
    }
    const line = document.createElement("div");
    line.className = "text-black/60";
    line.textContent = detail;
    tip.append(line);
    tip.hidden = false;
    const x = secToX(viewRef.current, map.secForBeat(drag.beat));
    const flip = x > sizeRef.current.w - 220;
    tip.style.top = `${RULER_H + 10}px`;
    tip.style.left = `${flip ? x - 12 - tip.offsetWidth : x + 12}px`;
  };

  const applyDrag = (x: number, alt: boolean) => {
    const drag = dragRef.current;
    if (!drag) return;
    let sec = xToSec(viewRef.current, x - drag.grabDx);
    drag.snapped = false;
    if (!alt) {
      const hit = nearestOnset(recording.onsets, sec, 10 / viewRef.current.pps);
      if (hit) {
        sec = hit.t;
        drag.snapped = true;
      }
    }
    if (drag.all) {
      const delta = Math.max(-30 - drag.base.offsetSec, sec - drag.baseSec);
      applyLive(shiftedBy(drag.base, delta));
    } else {
      applyLive(placed(byEar ? drag.base : syncRef.current, drag.beat, sec));
    }
    showDragTip(drag);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const x = localX(event);
    const hit = hitLine(sceneFor(), x);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (hit) {
      const sec = mapRef.current.secForBeat(hit.beat);
      dragRef.current = {
        beat: hit.beat,
        startX: x,
        grabDx: x - secToX(viewRef.current, sec),
        moved: false,
        snapped: false,
        all: event.shiftKey,
        base: syncRef.current,
        baseSec: sec,
        before: snapshot(),
        lastX: x,
        alt: event.altKey,
      };
      selectedRef.current = hit.beat;
    } else {
      panRef.current = {
        startX: x,
        start: viewRef.current.start,
        moved: false,
      };
    }
    dirty();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const x = localX(event);
    const drag = dragRef.current;
    if (drag) {
      if (!drag.moved && Math.abs(x - drag.startX) > 2) drag.moved = true;
      if (drag.moved) {
        drag.lastX = x;
        drag.alt = event.altKey;
        applyDrag(x, event.altKey);
      }
      return;
    }
    const pan = panRef.current;
    if (pan) {
      if (!pan.moved && Math.abs(x - pan.startX) > 4) {
        pan.moved = true;
        event.currentTarget.style.cursor = "grabbing";
      }
      if (pan.moved) {
        viewRef.current.start =
          pan.start - (x - pan.startX) / viewRef.current.pps;
        followPausedUntil.current = performance.now() + 2500;
        clampView();
        dirty();
      }
      return;
    }
    const hit = hitLine(sceneFor(), x);
    const hover = hit ? hit.beat : null;
    if (hover !== hoverRef.current) {
      hoverRef.current = hover;
      dirty();
    }
    event.currentTarget.style.cursor = hit ? "ew-resize" : "default";
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag) {
      dragRef.current = null;
      if (dragTipRef.current) dragTipRef.current.hidden = true;
      if (drag.moved) {
        // Where bar 1 was put matters to a sync that starts from nothing else.
        if (byEar || onAutoSync || (!drag.all && drag.beat !== 0))
          manualRef.current.add(drag.all ? 0 : drag.beat);
        commit(syncRef.current, drag.before);
        if (!drag.all) markTaught(drag.beat);
        if (hint?.kind === "start") setHint(null);
      }
      dirty();
      return;
    }
    const pan = panRef.current;
    if (pan) {
      if (!pan.moved) {
        seek(xToSec(viewRef.current, localX(event)));
        selectedRef.current = null;
      }
      panRef.current = null;
      event.currentTarget.style.cursor = "default";
      dirty();
    }
  };

  const unpin = (beat: number) => {
    if (beat === 0 || !isPinned(syncRef.current, beat)) return;
    const before = snapshot();
    manualRef.current.delete(beat);
    if (selectedRef.current === beat) selectedRef.current = null;
    commit(withoutPin(syncRef.current, beat), before);
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitLine(sceneFor(), localX(event));
    if (hit) unpin(hit.beat);
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const view = viewRef.current;
    const x = localX(event);
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      const delta = event.shiftKey
        ? event.deltaY || event.deltaX
        : event.deltaX;
      view.start += delta / view.pps;
      followPausedUntil.current = performance.now() + 2500;
    } else {
      const at = xToSec(view, x);
      view.pps *= Math.exp(-event.deltaY * 0.0018);
      clampView();
      view.start = at - (x - GUTTER_W) / view.pps;
      if (playerRef.current?.playing)
        followPausedUntil.current = performance.now() + 1200;
    }
    clampView();
    dirty();
  };

  const nudge = (beat: number, deltaSec: number) => {
    const before = snapshot();
    const next = placed(
      syncRef.current,
      beat,
      mapRef.current.secForBeat(beat) + deltaSec,
    );
    if (beat !== 0 || byEar || onAutoSync) manualRef.current.add(beat);
    commit(next, before);
  };

  /** While listening: the bar nearest the playhead goes right here, on the hit. */
  const pinHere = () => {
    const player = playerRef.current;
    const pos = player ? player.position(posRef.current) : posRef.current;
    const beat = mapRef.current.beatForSec(pos);
    const index = barAtBeat(timeline.bars, beat);
    const candidates = [
      timeline.bars[index]?.startBeat,
      timeline.bars[index + 1]?.startBeat ?? timeline.totalBeats,
    ];
    const nearest = candidates
      .filter((value): value is number => value !== undefined)
      .reduce((a, b) => (Math.abs(b - beat) < Math.abs(a - beat) ? b : a));
    // By ear nothing says where the song starts, so the first press is bar 1.
    const target = byEar && !manualRef.current.size ? 0 : nearest;
    const hit = nearestOnset(recording.onsets, pos, 0.09);
    const before = snapshot();
    const next = placed(syncRef.current, target, hit ? hit.t : pos);
    if (target !== 0 || byEar || onAutoSync) manualRef.current.add(target);
    commit(next, before);
    selectedRef.current = target;
    markTaught(target);
  };

  const [isSyncing, setIsSyncing] = useState(false);
  const runAuto = async () => {
    pause();
    let found = true;
    if (onAutoSync) {
      const map = mapRef.current;
      setIsSyncing(true);
      const state = await onAutoSync(
        [...manualRef.current].map((beat) => ({
          beat,
          sec: map.secForBeat(beat),
        })),
      )
        .catch(() => null)
        .finally(() => setIsSyncing(false));
      if (!state) {
        toast(t("sync.toast_auto_none"));
        return;
      }
      commit(state, snapshot(), true);
    } else {
      const result = followBars(
        timeline,
        recording.onsets,
        syncRef.current,
        manualRef.current,
      );
      found = result.pinned > 0 || result.stoppedAt !== 0;
      commit(result.state, snapshot(), true);
    }
    setHint(null);
    const fits = healthRef.current;
    const off: number[] = [];
    fits.forEach((fit, i) => fit === "off" && off.push(i + 1));
    const okCount = fits.filter((fit) => fit === "ok").length;
    if (!found) {
      toast(t("sync.toast_auto_none"));
    } else if (!off.length) {
      toast.success(t("sync.toast_auto_all"));
    } else {
      toast(
        t("sync.toast_auto_some", {
          good: okCount,
          total: totalBars,
          bars: barRanges(off),
        }),
        {
          action: {
            label: t("sync.show_bar", { bar: off[0] }),
            onClick: () => showBeat(timeline.bars[off[0] - 1].startBeat),
          },
        },
      );
    }
  };

  const startOver = () => {
    pause();
    manualRef.current = new Set();
    commit(guess, snapshot());
    showBeat(0);
  };

  const onWheelRef = useRef<((event: WheelEvent) => void) | null>(null);
  const keysRef = useRef<((event: KeyboardEvent) => void) | null>(null);
  const frameRef = useRef<(() => void) | null>(null);

  // ── Size, frame loop, keys ────────────────────────────────────────────────
  useEffect(() => {
    const lane = laneRef.current;
    const box = songMapBoxRef.current;
    const main = mainRef.current;
    const songMap = mapCanvasRef.current;
    if (!lane || !box || !main || !songMap) return;
    const measure = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = lane.getBoundingClientRect();
      const o = box.getBoundingClientRect();
      sizeRef.current = {
        w: r.width,
        h: r.height,
        ow: o.width,
        oh: o.height,
        dpr,
      };
      main.width = Math.max(1, Math.round(r.width * dpr));
      main.height = Math.max(1, Math.round(r.height * dpr));
      songMap.width = Math.max(1, Math.round(o.width * dpr));
      songMap.height = Math.max(1, Math.round(o.height * dpr));
      outlineRef.current = songOutline(
        recording.peaks,
        recording.duration,
        o.width,
      );
      if (!viewReadyRef.current && r.width > GUTTER_W) {
        // About seven bars across, bar 1 near the left with the lead-in before it.
        viewReadyRef.current = true;
        const map = mapRef.current;
        const barSec = (4 * 60) / map.bpmAtBeat(0);
        viewRef.current = {
          start: syncRef.current.offsetSec - 2.4,
          pps: (r.width - GUTTER_W) / (barSec * 7.5),
        };
      }
      clampView();
      dirty();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(lane);
    observer.observe(box);
    const wheel = (event: WheelEvent) => onWheelRef.current?.(event);
    main.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      main.removeEventListener("wheel", wheel);
    };
    // clampView reads refs only; the lane measures once per mount and resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const barLabel = t("sync.bar_label");

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "TEXTAREA" ||
        (target.tagName === "INPUT" &&
          (target as HTMLInputElement).type !== "range"))
    )
      return;
    if (locked || document.querySelector("[role=dialog],[role=menu]")) return;
    if (event.key === "Escape") {
      selectedRef.current = null;
      dirty();
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      if (target?.tagName === "BUTTON") target.blur();
      togglePlay();
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && key === "y") {
      event.preventDefault();
      redo();
      return;
    }
    if (mod) return;
    if (key === "t") {
      pinHere();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (target?.getAttribute("role") === "slider") return;
      event.preventDefault();
      const dir = event.key === "ArrowLeft" ? -1 : 1;
      if (selectedRef.current !== null && !playerRef.current?.playing) {
        nudge(selectedRef.current, dir * (event.shiftKey ? 0.001 : 0.005));
      } else {
        const map = mapRef.current;
        const player = playerRef.current;
        const pos = player ? player.position(posRef.current) : posRef.current;
        const index = Math.min(
          totalBars,
          Math.max(
            0,
            barAtBeat(
              timeline.bars,
              map.beatForSec(pos) + (dir < 0 ? -0.01 : 0),
            ) + dir,
          ),
        );
        const beat =
          index >= totalBars
            ? timeline.totalBeats
            : timeline.bars[index].startBeat;
        seek(map.secForBeat(beat));
        const x = secToX(viewRef.current, posRef.current);
        if (x < GUTTER_W || x > sizeRef.current.w) {
          viewRef.current.start = posRef.current - visibleSec() * 0.3;
          clampView();
        }
      }
      return;
    }
    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      selectedRef.current !== null
    ) {
      event.preventDefault();
      unpin(selectedRef.current);
      return;
    }
    if (event.key === "+" || event.key === "=") zoomBy(1.5);
    else if (event.key === "-" || event.key === "_") zoomBy(1 / 1.5);
    else if (event.key === "Home") {
      seek(0);
      viewRef.current.start = -1;
      clampView();
      dirty();
    }
  };

  const positionHint = () => {
    const el = hintRef.current;
    const root = rootRef.current;
    const lane = laneRef.current;
    if (!el || !root || !lane || !hint) return;
    const rootBox = root.getBoundingClientRect();
    if (hint.kind === "drift") {
      const button = playButtonRef.current?.getBoundingClientRect();
      if (!button) return;
      el.style.left = `${button.left - rootBox.left}px`;
      el.style.top = `${button.top - rootBox.top - el.offsetHeight - 12}px`;
      el.style.visibility = "visible";
      return;
    }
    const beat =
      hint.kind === "start" ? 0 : (timeline.bars[hint.bar - 1]?.startBeat ?? 0);
    const x = secToX(viewRef.current, mapRef.current.secForBeat(beat));
    if (x < GUTTER_W || x > sizeRef.current.w) {
      el.style.visibility = "hidden";
      return;
    }
    const laneBox = lane.getBoundingClientRect();
    const flip = x > sizeRef.current.w - 340;
    el.style.visibility = "visible";
    el.style.left = `${laneBox.left - rootBox.left + (flip ? x - 14 - el.offsetWidth : x + 14)}px`;
    el.style.top = `${laneBox.top - rootBox.top + RULER_H + 12}px`;
    el.dataset.side = flip ? "right" : "left";
  };

  const frame = () => {
    const player = playerRef.current;
    if (player?.playing) {
      posRef.current = player.position(posRef.current);
      if (
        !dragRef.current &&
        !panRef.current &&
        performance.now() > followPausedUntil.current
      ) {
        viewRef.current.start = posRef.current - visibleSec() * 0.3;
        clampView();
      }
      if (!driftShownRef.current && !readTaught()) {
        const beat = mapRef.current.beatForSec(posRef.current);
        const index = barAtBeat(timeline.bars, beat);
        const bar = timeline.bars[index];
        if (
          beat >= 0 &&
          bar &&
          healthRef.current[index] === "off" &&
          beat - bar.startBeat > Math.min(1.5, bar.beats / 2)
        ) {
          driftShownRef.current = true;
          setHint({ kind: "drift", bar: index + 1 });
        }
      }
      dirty();
    }
    const drag = dragRef.current;
    if (drag?.moved) {
      const edge = 36;
      const { w } = sizeRef.current;
      const speed =
        drag.lastX < GUTTER_W + edge
          ? drag.lastX - (GUTTER_W + edge)
          : drag.lastX > w - edge
            ? drag.lastX - (w - edge)
            : 0;
      if (speed) {
        viewRef.current.start += (speed * 0.35) / viewRef.current.pps;
        clampView();
        applyDrag(drag.lastX, drag.alt);
      }
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const { w, h, ow, oh, dpr } = sizeRef.current;
    const main = mainRef.current?.getContext("2d");
    const songMap = mapCanvasRef.current?.getContext("2d");
    if (!main || !songMap || !w) return;
    const scene = {
      width: w,
      height: h,
      view: viewRef.current,
      map: mapRef.current,
      timeline,
      part: timeline.parts[soundRef.current.part] ?? null,
      peaks: recording.peaks,
      onsets: recording.onsets,
      health: healthRef.current,
      pinned: pinnedRef.current,
      pos: posRef.current,
      playing: !!player?.playing,
      activeBeat: dragRef.current?.beat ?? selectedRef.current,
      hoverBeat: hoverRef.current,
      snapped: !!dragRef.current?.snapped,
      barLabel,
    };
    drawTimeline(main, scene, dpr);
    drawSongMap(
      songMap,
      {
        width: ow,
        height: oh,
        duration: recording.duration,
        view: viewRef.current,
        laneWidth: w - GUTTER_W,
        map: mapRef.current,
        timeline,
        health: healthRef.current,
        pinnedSecs: [
          syncRef.current.offsetSec,
          ...syncRef.current.anchors.map((anchor) => anchor.sec),
        ],
        pos: posRef.current,
        outline: outlineRef.current ?? new Float32Array(0),
      },
      dpr,
    );
    if (clockRef.current)
      clockRef.current.textContent = fmtTime(posRef.current, locale);
    if (whereRef.current) {
      const beat = mapRef.current.beatForSec(posRef.current);
      const index = barAtBeat(timeline.bars, beat);
      const bar = timeline.bars[index];
      whereRef.current.textContent =
        beat < 0
          ? t("sync.before_bar1")
          : beat >= timeline.totalBeats || !bar
            ? t("sync.after_end")
            : t("sync.where", {
                bar: index + 1,
                beat: Math.floor(beat - bar.startBeat) + 1,
                beats: Math.round(bar.beats),
              });
    }
    positionHint();
  };

  useEffect(() => {
    onWheelRef.current = onWheel;
    keysRef.current = onKey;
    frameRef.current = frame;
    soundRef.current.click = clickOn;
    soundRef.current.notes = notesOn;
    soundRef.current.part = partIndex;
    dirty();
  });

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      frameRef.current?.();
    };
    raf = requestAnimationFrame(loop);
    const keydown = (event: KeyboardEvent) => keysRef.current?.(event);
    window.addEventListener("keydown", keydown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", keydown);
    };
  }, []);

  const partOptions = useMemo(
    () =>
      timeline.parts.map((tabPart, i) => ({
        value: String(i),
        label: tabPart.name || t(`sync.part_${tabPart.kind}`),
      })),
    [timeline.parts, t],
  );
  const rateOptions = RATES.map((value) => ({
    value,
    label: `${Math.round(Number(value) * 100)}%`,
    icon:
      preparingRate === value ? (
        <Loader2 className='h-3.5 w-3.5 animate-spin' />
      ) : undefined,
  }));

  const toggleKey = (on: boolean) =>
    cn(
      on
        ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
        : undefined,
    );

  return (
    <TooltipProvider delayDuration={300}>
      <div
        ref={rootRef}
        className={cn(
          "force-dark fixed inset-0 z-[60] flex flex-col bg-zinc-950 text-zinc-100",
          isElectron && "pt-10",
        )}>
        {/* Top bar */}
        <div className='flex items-center gap-4 px-5 py-4'>
          <Button variant='ghost' onClick={onBack}>
            <ChevronLeft />
            {backLabel ?? t("sync.back")}
          </Button>
          <div className='min-w-0'>
            <div className='truncate font-display text-base font-bold leading-tight'>
              {title}
            </div>
            <div className='mt-1 truncate text-xs text-zinc-500'>
              {t("sync.subtitle", {
                count: totalBars,
                bpm: Math.round(timeline.tempo),
              })}
            </div>
          </div>
          <div className='flex-1' />
          {!byEar && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className='flex w-48 flex-col gap-1.5'>
                    <div className='text-xs tabular-nums text-zinc-400'>
                      <span
                        className={cn(
                          "font-bold",
                          judged > 0 && good === judged
                            ? "text-emerald-300"
                            : "text-zinc-100",
                        )}>
                        {good}
                      </span>{" "}
                      {t("sync.health_of", { total: totalBars })}
                    </div>
                    <div className='relative h-2 overflow-hidden rounded-full bg-zinc-800'>
                      <div
                        className='absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-[width] duration-base'
                        style={{
                          width: `${totalBars ? (good / totalBars) * 100 : 0}%`,
                        }}>
                        <div className='absolute inset-x-1.5 top-[1.5px] h-[2px] rounded-full bg-white/35' />
                      </div>
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent>{t("sync.health_hint")}</TooltipContent>
              </Tooltip>
              <Button
                variant='ghost'
                loading={isSyncing}
                disabled={locked}
                onClick={() => void runAuto()}>
                {t("sync.auto")}
              </Button>
            </>
          )}
          <Button
            onClick={() => {
              pause();
              onDone({
                good,
                total: totalBars,
                trackIndex: part?.trackIndex ?? 0,
              });
            }}>
            {t("sync.done")}
          </Button>
        </div>

        {/* Part and recording */}
        <div className='flex items-center gap-4 px-5 pb-3'>
          {partOptions.length > 1 && (
            <SegmentedControl
              label={t("sync.part_label")}
              options={partOptions}
              selected={[String(partIndex)]}
              onSelect={(value) => setPartIndex(Number(value))}
            />
          )}
          {partOptions.length > 1 && (
            <span className='hidden text-xs text-zinc-500 xl:inline'>
              {t("sync.one_sync")}
            </span>
          )}
          <div className='flex-1' />
          <div className='flex min-w-0 items-center gap-3 text-xs text-zinc-400'>
            <AudioLines className='h-4 w-4 shrink-0 text-zinc-500' />
            <span className='truncate'>{recordingName}</span>
            <span className='tabular-nums text-zinc-500'>
              {fmtTime(recording.duration, locale).replace(/[.,]\d$/, "")}
            </span>
            {onChangeRecording && (
              <Button variant='ghost' size='sm' onClick={onChangeRecording}>
                {t("sync.change_recording")}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t("sync.more")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='z-[80]'>
                <DropdownMenuItem onClick={startOver}>
                  {t("sync.start_over")}
                </DropdownMenuItem>
                {onRemoveRecording && (
                  <DropdownMenuItem onClick={onRemoveRecording}>
                    {t("sync.remove_recording")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Timeline */}
        <div className='mx-5 flex min-h-0 flex-1 gap-5'>
          <div
            ref={laneRef}
            className='relative min-w-0 flex-1 overflow-hidden rounded-lg bg-[#0e0e11]'>
            <canvas
              ref={mainRef}
              aria-label={t("sync.timeline_label")}
              className='absolute inset-0 h-full w-full touch-none'
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={() => {
                if (
                  !dragRef.current &&
                  !panRef.current &&
                  hoverRef.current !== null
                ) {
                  hoverRef.current = null;
                  dirty();
                }
              }}
              onDoubleClick={onDoubleClick}
            />
            <div
              ref={dragTipRef}
              hidden
              className='pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-white px-2.5 py-2 text-xs tabular-nums text-black'
            />
          </div>
          {aside}
        </div>

        {/* Song map */}
        <div className='flex items-center gap-3 px-5 pt-3'>
          <div ref={songMapBoxRef} className='relative h-12 flex-1'>
            <canvas
              ref={mapCanvasRef}
              aria-label={t("sync.song_map_label")}
              className='absolute inset-0 h-full w-full cursor-pointer touch-none'
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                const box = event.currentTarget.getBoundingClientRect();
                viewRef.current.start =
                  ((event.clientX - box.left) / box.width) *
                    recording.duration -
                  visibleSec() / 2;
                followPausedUntil.current = performance.now() + 2500;
                clampView();
                dirty();
              }}
              onPointerMove={(event) => {
                if (!event.buttons) return;
                const box = event.currentTarget.getBoundingClientRect();
                viewRef.current.start =
                  ((event.clientX - box.left) / box.width) *
                    recording.duration -
                  visibleSec() / 2;
                followPausedUntil.current = performance.now() + 2500;
                clampView();
                dirty();
              }}
            />
          </div>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t("sync.zoom_out")}
            onClick={() => zoomBy(1 / 1.5)}>
            <Minus />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t("sync.zoom_in")}
            onClick={() => zoomBy(1.5)}>
            <Plus />
          </Button>
        </div>

        {/* Transport */}
        <div className='flex items-center gap-4 px-5 pb-4 pt-3'>
          <Button
            ref={playButtonRef}
            size='lg'
            className='w-14 px-0'
            aria-label={playing ? t("sync.pause") : t("sync.play")}
            disabled={locked}
            onClick={togglePlay}>
            {playing ? (
              <Pause className='fill-current' />
            ) : (
              <Play className='fill-current' />
            )}
          </Button>
          <div className='w-32'>
            <div
              ref={clockRef}
              className='font-teko text-3xl tabular-nums leading-[0.9]'>
              0:00.0
            </div>
            <div
              ref={whereRef}
              className='text-xs tabular-nums text-zinc-500'
            />
          </div>
          <SegmentedControl
            label={t("sync.speed")}
            options={rateOptions}
            selected={[rate]}
            onSelect={(value) => pickRate(value)}
          />
          <Button
            variant='ghost'
            aria-pressed={clickOn}
            className={toggleKey(clickOn)}
            onClick={() => setClickOn((on) => !on)}>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                clickOn ? "bg-emerald-400" : "bg-zinc-600",
              )}
            />
            {t("sync.click")}
          </Button>
          <Button
            variant='ghost'
            aria-pressed={notesOn}
            className={toggleKey(notesOn)}
            onClick={() => setNotesOn((on) => !on)}>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                notesOn ? "bg-emerald-400" : "bg-zinc-600",
              )}
            />
            {t("sync.tab_notes")}
          </Button>
          <label className='flex items-center gap-3 text-xs text-zinc-400'>
            <span className='hidden xl:inline'>
              {t("sync.recording_volume")}
            </span>
            <Slider
              className='w-28'
              aria-label={t("sync.recording_volume")}
              value={[recordingVolume]}
              min={0}
              max={1}
              step={0.05}
              onValueChange={([value]) => setRecordingVolume(value)}
            />
          </label>
          <div className='flex-1' />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant='ghost'
                size='icon'
                aria-label={t("sync.undo")}
                disabled={!history.undo}
                onClick={undo}>
                <Undo2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("sync.undo")} · Ctrl+Z</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant='ghost'
                size='icon'
                aria-label={t("sync.redo")}
                disabled={!history.redo}
                onClick={redo}>
                <Redo2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("sync.redo")} · Ctrl+Shift+Z</TooltipContent>
          </Tooltip>
          <ShortcutsMenu />
        </div>

        {hint && (
          <div
            ref={hintRef}
            data-side='left'
            style={{ visibility: "hidden" }}
            className={cn(
              "absolute z-20 w-[300px] rounded-lg bg-white px-3.5 py-3 text-[13px] leading-snug text-black",
              hint.kind === "drift"
                ? "pointer-events-auto"
                : "pointer-events-none",
            )}>
            {hint.kind === "start" && (
              <>
                <div className='font-bold'>{t("sync.hint_start_title")}</div>
                <div className='mt-0.5 text-black/60'>
                  {t("sync.hint_start_body")}
                </div>
              </>
            )}
            {hint.kind === "drift" && (
              <>
                <div className='font-bold'>
                  {t("sync.hint_drift_title", { bar: hint.bar })}
                </div>
                <div className='mt-0.5 text-black/60'>
                  {t("sync.hint_drift_body")}
                </div>
                <div className='mt-3 flex gap-2'>
                  <Button
                    size='sm'
                    className='bg-zinc-900 text-white hover:bg-zinc-800'
                    onClick={() => {
                      pause();
                      const beat = timeline.bars[hint.bar - 1]?.startBeat ?? 0;
                      showBeat(beat);
                      posRef.current = Math.max(
                        0,
                        mapRef.current.secForBeat(beat - 2),
                      );
                      setHint({ kind: "grab", bar: hint.bar });
                    }}>
                    {t("sync.show_bar", { bar: hint.bar })}
                  </Button>
                  <Button
                    size='sm'
                    variant='ghost'
                    className='bg-black/5 text-black hover:bg-black/10 hover:text-black'
                    onClick={() => void runAuto()}>
                    {t("sync.auto")}
                  </Button>
                </div>
              </>
            )}
            {hint.kind === "grab" && (
              <>
                <div className='font-bold'>{t("sync.hint_grab_title")}</div>
                <div className='mt-0.5 text-black/60'>
                  {t("sync.hint_grab_body", { bar: hint.bar })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
