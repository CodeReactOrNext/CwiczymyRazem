import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "hooks/useTranslation";
import { Minimize2, Pause, Play, SkipBack } from "lucide-react";
import type { CSSProperties } from "react";
import { memo, useEffect, useRef } from "react";

import { useNoteScore } from "../contexts/NoteMatchingContext";
import { useLingeringControls } from "../hooks/useTabFullscreen";
import {
  aimStageCamera,
  registerStageCameraElement,
  setStageCameraStill,
  STAGE_ORIGIN,
  STAGE_ORIGIN_Y,
  STAGE_PERSPECTIVE,
} from "./stageCamera";
import { StageCoverFrame } from "./StageCoverFrame";
import { useStageModeStore } from "./stageModeStore";
import type { StageVideoLayout } from "./stageVideoLayout";
import { useStageVideoLayout } from "./stageVideoLayout";
import { caseSpots, StageWallCases, wallHolesMask } from "./StageWallCases";
import { useStageGuitars } from "./useStageGuitars";

const ART = "/static/images/session/stage-studio";

/** Mirrors the multiplier cap in useNoteMatching — the light is full at the top of it. */
const MAX_MULTIPLIER = 8;
/** The room's light with no score to follow (mic off). */
const RESTING_HEAT = 0.3;
/** The whole picture's brightness at a heat (0…1): brighter with the multiplier. */
const brightnessAt = (heat: number) => 1.04 + heat * 0.26;
/**
 * The room's light is one filter over the whole picture, eased on the
 * compositor: walls, floor, cases and the cover change in one step, and a
 * change costs no styling. (A filter per surface jumped out of step and kept
 * every case its own render pass.)
 */
const HEAT_TRANSITION = "filter 800ms ease-out";
/** Moving the mouse keeps the keys up; the timer behind that needs no more than a few nudges a second. */
const WAKE_EVERY_MS = 250;

/**
 * The room is a box of flat photographs standing in real depth. Units are vw, so
 * it is cut to the window's width; the origin is the eye line (STAGE_ORIGIN),
 * x to the right, y down, z toward the player.
 *
 *   back wall   z = -70      floor    y = +20
 *   side walls  x = ±75      ceiling  y = -28
 *
 * The tab hangs in the same space from TablatureSection (see STAGE_TAB_TRANSFORM
 * there) — move a wall here and check it still clears the board.
 */
const plane = (
  width: number,
  height: number,
  transform: string,
  background: string,
): CSSProperties => ({
  position: "absolute",
  left: 0,
  top: 0,
  width: `${width}vw`,
  height: `${height}vw`,
  transform,
  background,
  overflow: "hidden",
});

const overlay = (background: string): CSSProperties => ({
  position: "absolute",
  inset: 0,
  background,
});

const BACK_WALL = plane(
  150,
  48,
  "translate(-50%, -50%) translate3d(0, -4vw, -70vw)",
  `#0c0806 url(${ART}/walnut.webp) center / 100% 100%`,
);
const LEFT_WALL = plane(
  130,
  48,
  "translate(-50%, -50%) translate3d(-75vw, -4vw, -5vw) rotateY(90deg)",
  `#0c0806 url(${ART}/wall.webp) left center / auto 100% repeat-x`,
);
const RIGHT_WALL = plane(
  130,
  48,
  "translate(-50%, -50%) translate3d(75vw, -4vw, -5vw) rotateY(-90deg)",
  `#0c0806 url(${ART}/wall.webp) left center / auto 100% repeat-x`,
);
const FLOOR = plane(
  150,
  130,
  "translate(-50%, -50%) translate3d(0, 20vw, -5vw) rotateX(90deg)",
  `#0a0706 url(${ART}/floor.webp) 0 0 / 34vw`,
);
/**
 * A ceiling of walnut slats running back to the wall, so they draw the room's
 * perspective. Its far edge (the plane's bottom, after the turn) meets the
 * back wall's top; the downlights sit just in front of it.
 */
const CEILING = plane(
  150,
  130,
  "translate(-50%, -50%) translate3d(0, -28vw, -5vw) rotateX(-90deg)",
  `#0a0706 url(${ART}/ceiling.webp) 0 0 / 52vw`,
);
/** Dark over the player's head, lifting toward the wall where the downlights are. */
const CEILING_SHADE = overlay(
  "linear-gradient(to bottom, rgba(0,0,0,0.93) 0%, rgba(0,0,0,0.76) 70%, rgba(0,0,0,0.42) 100%)",
);

/*
 * Where the ceiling meets the back wall: a light slot. A narrow dark recess
 * runs along the ceiling's far edge with a warm strip hidden in it; the strip's
 * lip catches the light, the slats beside it get its bounce, and the wall's top
 * is grazed by it — the slats' relief brightest at the top and fading down.
 * A hairline of shadow sits right in the corner, where neither surface gets light.
 */
/** On the ceiling, measured from its far edge (the plane's bottom after the turn). */
const COVE_ON_CEILING = overlay(
  [
    "linear-gradient(to top, #060403 0vw, #060403 1.1vw, rgba(255,214,170,0.6) 1.1vw, rgba(255,214,170,0.16) 1.5vw, rgba(255,214,170,0.05) 7vw, rgba(255,214,170,0) 18vw)",
  ].join(", "),
);
/** On the back wall, from its top. */
const COVE_ON_WALL = overlay(
  "linear-gradient(to bottom, rgba(255,211,162,0.18) 0%, rgba(255,184,110,0.05) 10%, transparent 28%)",
);
const CORNER_LINE = overlay(
  "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.85) 0.5%, rgba(0,0,0,0) 1.4%)",
);
/** How far in front of the back wall the downlights are set (vw), and the room's own spots when no case hangs. */
const DOWNLIGHT_FROM_WALL = 5;
const DOWNLIGHT_SPOTS_EMPTY = [38, 68];

/**
 * The ceiling's downlights, one over each case: a recessed fixture with a warm
 * core and a dark trim, and the soft glow it leaves on the slats round it.
 */
const Downlights = ({ spots }: { spots: number[] }) => (
  <>
    {spots.map((spot) => (
      <div key={spot}>
        <div
          className='absolute'
          style={{
            left: `calc(${spot}% - 9vw)`,
            top: `${130 - DOWNLIGHT_FROM_WALL - 9}vw`,
            width: "18vw",
            height: "18vw",
            background:
              "radial-gradient(circle, rgba(255,214,170,0.2) 0%, rgba(255,214,170,0.06) 40%, rgba(255,214,170,0) 70%)",
          }}
        />
        <div
          className='absolute rounded-full'
          style={{
            left: `calc(${spot}% - 1.3vw)`,
            top: `${130 - DOWNLIGHT_FROM_WALL - 1.3}vw`,
            width: "2.6vw",
            height: "2.6vw",
            background:
              "radial-gradient(circle, #fff8ec 0%, #fbe7c8 38%, #a08a70 48%, #2a2420 56%, #15110e 70%, rgba(21,17,14,0) 72%)",
          }}
        />
      </div>
    ))}
  </>
);

/**
 * Each downlight's light on the back wall: the scallop a downlight throws on a
 * wall right under it, washing down over the case it hangs above.
 */
const scallops = (spots: number[]) =>
  spots
    .flatMap((spot) => [
      `radial-gradient(ellipse 2.6% 13% at ${spot}% 0%, rgba(255,206,140,0.36), rgba(255,236,210,0) 100%)`,
      `radial-gradient(ellipse 6% 40% at ${spot}% 0%, rgba(255,167,84,0.19), rgba(255,222,184,0) 100%)`,
    ])
    .join(", ");
const RUG = {
  ...plane(
    80,
    46,
    "translate(-50%, -50%) translate3d(0, 19.85vw, -14vw) rotateX(90deg)",
    `#2a1210 url(${ART}/rug.webp) center / cover`,
  ),
  borderRadius: "0.4vw",
};

// The far end of a side wall is lit by the room; the near end is behind the player.
const LEFT_WALL_SHADE = overlay(
  "linear-gradient(to left, rgba(0,0,0,0.45), rgba(0,0,0,0.94) 55%)",
);
const RIGHT_WALL_SHADE = overlay(
  "linear-gradient(to right, rgba(0,0,0,0.45), rgba(0,0,0,0.94) 55%)",
);
// On the floor: the dark seam under the wall, the lamp's pool where the lamp
// stands in the photograph, and the falloff toward the player.
const FLOOR_SHADE = overlay(
  [
    "linear-gradient(to bottom, rgba(0,0,0,0.7), rgba(0,0,0,0) 3%)",
    "radial-gradient(ellipse 17% 16% at 7% 5%, rgba(255,177,94,0.32), transparent)",
    "radial-gradient(ellipse 8% 30% at 14% 0%, rgba(255,140,38,0.52), transparent)",
    "radial-gradient(ellipse 9% 30% at 86% 0%, rgba(255,146,40,0.54), transparent)",
    "linear-gradient(to bottom, rgba(0,0,0,0.2), rgba(0,0,0,0.5) 45%, rgba(0,0,0,0.9))",
  ].join(", "),
);
const RUG_SHADE = overlay(
  "linear-gradient(to bottom, rgba(0,0,0,0.2), rgba(0,0,0,0.62))",
);
// Over the whole picture: a dark top for the title and the score, a darker
// floor for the tab to stand out against, and soft corners.
const VIGNETTE = overlay(
  [
    "linear-gradient(to bottom, rgba(0,0,0,0.68), rgba(0,0,0,0) 18%)",
    "radial-gradient(ellipse 24% 31% at 50% 30%, rgba(9,6,5,0.56), transparent)",
    "linear-gradient(to top, rgba(0,0,0,0.6), rgba(0,0,0,0) 50%)",
    "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.5) 100%)",
  ].join(", "),
);

/** How often the grain moves on — a film's frame rate, not the screen's. */
const GRAIN_FPS = 14;
/** How strong the grain is over the room. */
const GRAIN_OPACITY = 0.018;
/**
 * How far the grain jumps, in % of its own layer. The layer overhangs the
 * screen by 12% a side (124% of it), so a jump of 8% of the layer (under 10%
 * of the screen) never shows its edge — and the layer stays small.
 */
const GRAIN_JUMP = 8;

/**
 * Film grain over the room: one small noise tile, light and dark specks on a
 * clear ground, repeated over a layer a little larger than the screen and
 * jumped to a new place a dozen times a second. Moving a layer is the
 * compositor's job, so it costs next to nothing, unlike a filter redrawn every
 * frame. Still for players who asked for less motion.
 */
const FilmGrain = ({ still }: { still: boolean }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || still) return undefined;
    const id = window.setInterval(() => {
      const x = ((Math.random() * 2 - 1) * GRAIN_JUMP).toFixed(2);
      const y = ((Math.random() * 2 - 1) * GRAIN_JUMP).toFixed(2);
      el.style.transform = `translate3d(${x}%, ${y}%, 0)`;
    }, 1000 / GRAIN_FPS);
    return () => window.clearInterval(id);
  }, [still]);
  return (
    <div
      ref={ref}
      className='absolute -inset-[12%] will-change-transform'
      style={{
        backgroundImage: `url(${ART}/grain.png)`,
        backgroundSize: "256px 256px",
        opacity: GRAIN_OPACITY,
      }}
    />
  );
};

/**
 * The room itself — ceiling, walls, cases, cover, grain — moved by the camera.
 * Memoised on its own: the score and the mouse re-render StageRoom many times a
 * second, and nothing in here changes with either.
 */
const Room = memo(function Room({
  title,
  coverUrl,
  besideVideo,
}: {
  title: string;
  coverUrl?: string;
  /** A video stands in the middle: the cases make room for it, the cover isn't hung behind it. */
  besideVideo: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const roomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStageCameraStill(!!reducedMotion);
    const room = roomRef.current;
    if (!room) return undefined;
    return registerStageCameraElement(room);
  }, [reducedMotion]);

  const guitars = useStageGuitars(true);
  const lightSpots =
    guitars.length > 0
      ? caseSpots(guitars.length, besideVideo)
      : DOWNLIGHT_SPOTS_EMPTY;

  return (
    <>
      <div
        ref={roomRef}
        className='absolute left-1/2 h-0 w-0'
        style={{
          top: STAGE_ORIGIN_Y * 100 + "%",
          transformStyle: "preserve-3d",
        }}>
        <div style={CEILING}>
          <div style={CEILING_SHADE} />
          <div style={COVE_ON_CEILING} />
          <Downlights spots={lightSpots} />
        </div>
        {/* Cut where the cases are set into it; the cases themselves stand beside it in 3D. */}
        <div style={{ ...BACK_WALL, ...wallHolesMask(guitars, besideVideo) }}>
          <div
            className='absolute inset-0 mix-blend-screen'
            style={{
              background: scallops(
                besideVideo ? lightSpots : [...lightSpots, 50],
              ),
            }}
          />
          <div className='mix-blend-screen' style={COVE_ON_WALL} />
          <div style={CORNER_LINE} />
        </div>
        <StageWallCases guitars={guitars} besideVideo={besideVideo} />
        {coverUrl && !besideVideo && (
          <StageCoverFrame key={coverUrl} coverUrl={coverUrl} title={title} />
        )}
        <div style={LEFT_WALL}>
          <div style={LEFT_WALL_SHADE} />
          <div style={CORNER_LINE} />
        </div>
        <div style={RIGHT_WALL}>
          <div style={RIGHT_WALL_SHADE} />
          <div style={CORNER_LINE} />
        </div>
        <div style={FLOOR}>
          <div style={FLOOR_SHADE} />
        </div>
        <div style={RUG}>
          <div style={RUG_SHADE} />
        </div>
      </div>
      <div style={VIGNETTE} />
      <FilmGrain still={!!reducedMotion} />
    </>
  );
});

/** The screen's frame, outside the player on every side. */
const SCREEN_FRAME_PX = 8;

/**
 * The screen the session's video plays on: its dark frame and the light it
 * leaves on the wall. The player itself (VideoRunPanel) lies over this, inside
 * the frame — nothing here is ever in front of it.
 */
const StageScreen = ({ video }: { video: StageVideoLayout["video"] }) => (
  <div
    aria-hidden
    className='force-dark pointer-events-none fixed inset-0 z-[1] duration-700 animate-in fade-in'>
    <div
      className='absolute'
      style={{
        left: video.left - video.width * 0.35,
        top: video.top - video.height * 0.35,
        width: video.width * 1.7,
        height: video.height * 1.7,
        background:
          "radial-gradient(ellipse 50% 50% at 50% 50%, rgba(170,195,220,0.2) 45%, rgba(170,195,220,0) 100%)",
      }}
    />
    <div
      className='absolute bg-zinc-950'
      style={{
        left: video.left - SCREEN_FRAME_PX,
        top: video.top - SCREEN_FRAME_PX,
        width: video.width + SCREEN_FRAME_PX * 2,
        height: video.height + SCREEN_FRAME_PX * 2,
      }}
    />
  </div>
);

interface StageRoomProps {
  title: string;
  /** The tempo being played, shown by the title. */
  bpm: number;
  /** The song's cover, framed on the back wall; absent — no frame. */
  coverUrl?: string;
  isPlaying: boolean;
  /** The score is being kept (mic on) — the room's light follows it. */
  live: boolean;
  /** The Electron shell's titlebar covers the top 40px. */
  belowTitlebar: boolean;
  onTogglePlay: () => void;
  onExit: () => void;
}

/**
 * Stage mode's picture and its only chrome: the studio behind the tab — with
 * the video the session plays to on a screen in it, where there is one — the
 * exercise's name, and the keys that come up with the mouse: play/pause and the
 * way out. Rendered by DesktopSessionView in place of the whole session UI.
 */
export const StageRoom = memo(function StageRoom({
  title,
  bpm,
  coverUrl,
  isPlaying,
  live,
  belowTitlebar,
  onTogglePlay,
  onExit,
}: StageRoomProps) {
  const { t } = useTranslation("session");
  const { gameState } = useNoteScore();
  const { visible, wake } = useLingeringControls(true, isPlaying);
  const hasVideo = useStageModeStore((s) => s.hasVideo);
  const isVideoStarting = useStageModeStore((s) => s.isVideoStarting);
  const toStart = useStageModeStore((s) => s.toStart);
  const layout = useStageVideoLayout(hasVideo);

  // A broken combo drops the multiplier to 1, and the light settles back with it.
  const heat = !live
    ? RESTING_HEAT
    : (Math.min(MAX_MULTIPLIER, gameState.multiplier) - 1) /
      (MAX_MULTIPLIER - 1);

  useEffect(() => {
    let lastWake = -Infinity;
    const move = (e: PointerEvent) => {
      aimStageCamera(
        (e.clientX / window.innerWidth) * 2 - 1,
        (e.clientY / window.innerHeight) * 2 - 1,
      );
      if (e.timeStamp - lastWake < WAKE_EVERY_MS) return;
      lastWake = e.timeStamp;
      wake();
    };
    // Capture: Escape leaves the stage and nothing else — not the session's own exit dialog.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onExit();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", key, true);
    };
  }, [wake, onExit]);

  // The pointer goes with the keys: an arrow left standing in the middle of the room.
  useEffect(() => {
    if (visible) return undefined;
    const { style } = document.documentElement;
    style.cursor = "none";
    return () => {
      style.cursor = "";
    };
  }, [visible]);

  const keys = (
    <div
      // The keys never take focus: Space stays the session's play key.
      onMouseDown={(event) => event.preventDefault()}
      className={cn(
        "flex items-center gap-3 transition-opacity duration-slow focus-within:pointer-events-auto focus-within:opacity-100",
        layout ? "flex-wrap" : "justify-center",
        visible ? "pointer-events-auto opacity-100" : "opacity-0",
      )}>
      <Button
        type='button'
        variant='ghost'
        size={layout ? "sm" : "lg"}
        className='border-transparent bg-transparent text-zinc-100 hover:bg-white/10'
        onClick={onTogglePlay}>
        {isPlaying ? <Pause /> : <Play />}
        {isPlaying ? t("controls.pause") : t("controls.resume")}
      </Button>
      {toStart && (
        <Button
          type='button'
          variant='subtle'
          size='sm'
          className={cn(
            "border-transparent bg-transparent hover:bg-white/10",
            !layout && "absolute left-full",
          )}
          title={t("tab.from_start")}
          onClick={toStart}>
          <SkipBack />
          <span className={cn(!layout && "sr-only")}>
            {t("tab.from_start")}
          </span>
        </Button>
      )}
    </div>
  );

  return (
    <>
      <div
        aria-hidden
        // Fades up out of the dark when the stage opens.
        className='force-dark pointer-events-none fixed inset-0 z-[1] overflow-hidden bg-[#050403] duration-700 animate-in fade-in'
        style={{
          perspective: STAGE_PERSPECTIVE,
          perspectiveOrigin: STAGE_ORIGIN,
          // Outside the room's 3D space, so it lights the room without flattening it.
          filter: `brightness(${brightnessAt(heat).toFixed(3)})`,
          transition: HEAT_TRANSITION,
        }}>
        <Room title={title} coverUrl={coverUrl} besideVideo={hasVideo} />
      </div>
      {layout && <StageScreen video={layout.video} />}

      <div className='force-dark pointer-events-none fixed inset-0 z-40'>
        <div
          className={cn(
            "absolute left-8 max-w-[65vw] space-y-4",
            belowTitlebar ? "top-16" : "top-7",
          )}
          // Beside a video: the column left of it, and not a pixel over it.
          style={layout ? { maxWidth: layout.video.left - 56 } : undefined}>
          <p className='flex items-center gap-3 text-base font-semibold text-zinc-100'>
            <span className='truncate'>{title}</span>
            <span className='flex shrink-0 items-center text-sm font-normal tabular-nums text-zinc-300'>
              {Math.round(bpm)} BPM
            </span>
          </p>
          {isVideoStarting && (
            <p role='status' className='text-sm font-semibold text-zinc-300'>
              {t("tab.video_starting")}
            </p>
          )}
          {/* The tab goes down to the screen's edge there, so the keys stand up here. */}
          {layout && keys}
        </div>
        <Button
          type='button'
          variant='subtle'
          onMouseDown={(event) => event.preventDefault()}
          title={t("tab.stage_exit")}
          onClick={onExit}
          className={cn(
            "absolute right-6 border-transparent bg-transparent transition-opacity duration-slow focus-visible:pointer-events-auto focus-visible:opacity-100 hover:bg-white/10",
            belowTitlebar ? "top-14" : "top-6",
            visible ? "pointer-events-auto" : "opacity-0",
          )}>
          <Minimize2 />
          <span className='sr-only'>{t("tab.stage_exit")}</span>
        </Button>
        {/* On the glass, in the strip under the board (STAGE_GLASS_BOTTOM_PX). */}
        {!layout && (
          <div className='absolute bottom-3 left-1/2 -translate-x-1/2'>
            {keys}
          </div>
        )}
      </div>
    </>
  );
});
