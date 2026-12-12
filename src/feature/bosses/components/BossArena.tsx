import { Button } from "assets/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import Avatar from "components/UI/Avatar/Avatar";
import { selectUserAvatar, selectUserName } from "feature/user/store/userSlice";
import { AnimatePresence, m } from "framer-motion";
import type { Translate } from "lib/i18n/translate";
import { Sword, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppSelector } from "store/hooks";

import { bossCuePlayer } from "../audio/bossCuePlayer";
import { useBossText } from "../hooks/useBossText";
import { useBossFightStore } from "../store/bossFightStore";
import { useBossSoundStore } from "../store/bossSoundStore";
import type { BossDefinition, BossId } from "../types/boss.types";
import { buildOf } from "../utils/boons";
import { artPhaseFor, legPatternFor, moodFor, stageStyle } from "../utils/bossArt";
import type { BossFightState } from "../utils/bossEngine";
import {
  fightMultiplier,
  isRegenerating,
  isSlamComing,
  isWeakChange,
  isWeakSpotOpen,
  isWebbed,
  nextStrum,
  parryStreak,
  phaseBpm,
  phaseNumber,
  quakeMissesAllowed,
  quakeWarning,
  rhythmKeyOf,
  weakSpotCharge,
} from "../utils/bossEngine";
import { chordMood, chordTones, keyLabel } from "../utils/changesHarmony";
import { changeLabel } from "../utils/chordTab";
import type { ThreatId } from "../utils/phaseChanges";
import { threatsOf } from "../utils/phaseChanges";
import { BoonIcon } from "./BoonIcon";
import { BossArt } from "./BossArt";
import { BossShots } from "./BossShots";
import { HealthBar, LOW_HP, playerHpFill } from "./HealthBar";
import { ThreatIcon } from "./ThreatIcon";

/**
 * How far the boss hangs down over the top of the tab on a desktop — a
 * quarter of its box (h-64, xl:h-80), into the rhythm row above the strings,
 * never onto them. TAB_EDGE_Y is where that puts the tab's top edge in the
 * art's viewBox, for what the boss ties to it.
 */
const HANG = "-mb-16 xl:-mb-20";
const TAB_EDGE_Y = 380 * 0.75;

/** A few web points (art viewBox) and where on the tab's edge each is tied — the right side mirrors them. */
const WEB_TIES = [
  { from: { x: 25, y: 230 }, to: -220 },
  { from: { x: 72, y: 187 }, to: -400 },
  { from: { x: 60, y: 262 }, to: -90 },
];

/** Where the colossus's weight cracks the tab's edge, out from its feet. */
const EDGE_CRACKS = [
  "M120 285 L96 281 L70 288 L38 283 L4 290",
  "M70 288 L58 298 L42 302",
  "M360 285 L386 289 L410 282 L444 288 L478 283",
  "M410 282 L424 272 L440 270",
];

/** Rubble knocked off the edge where it cracked: [x, y, size] in the art's viewBox. */
const EDGE_RUBBLE: [number, number, number][] = [
  [52, 272, 7],
  [22, 296, 5],
  [96, 276, 4],
  [398, 290, 6],
  [436, 274, 5],
  [466, 296, 7],
];

/**
 * What ties the boss to the tab under it, drawn in the art's viewBox and past
 * its edges: the spider's web is anchored to the tab's top edge by a few
 * strands, the colossus cracks it where it stands. Behind the art.
 */
const TabTies = ({ boss }: { boss: BossId }) =>
  boss === "changeling" ? null : (
    <svg
      viewBox='0 0 480 380'
      className='pointer-events-none absolute inset-0 h-full w-full overflow-visible'
      aria-hidden>
      {boss === "fretweaver"
        ? WEB_TIES.flatMap(({ from, to }) =>
            [1, -1].map((side) => {
              const x1 = side === 1 ? from.x : 480 - from.x;
              const x2 = side === 1 ? to : 480 - to;
              const sag = (from.y + TAB_EDGE_Y) / 2 + 14;
              const d = `M${x1} ${from.y} Q${(x1 + x2) / 2} ${sag} ${x2} ${TAB_EDGE_Y}`;
              return (
                <g key={`${from.x}-${side}`}>
                  {/* A strand of two fibres, glued to the edge with a dab of silk. */}
                  <path d={d} fill='none' stroke='#a1a1aa' strokeOpacity={0.6} strokeWidth={1.4} vectorEffect='non-scaling-stroke' />
                  <path
                    d={d}
                    transform='translate(0 3)'
                    fill='none'
                    stroke='#71717a'
                    strokeOpacity={0.45}
                    strokeWidth={1}
                    vectorEffect='non-scaling-stroke'
                  />
                  <ellipse cx={x2} cy={TAB_EDGE_Y} rx={6} ry={3} fill='#d4d4d8' fillOpacity={0.55} />
                </g>
              );
            }),
          )
        : EDGE_CRACKS.map((d) => (
            <path
              key={d}
              d={d}
              fill='none'
              stroke='#a1a1aa'
              strokeOpacity={0.7}
              strokeWidth={2}
              strokeLinejoin='round'
              strokeLinecap='round'
              vectorEffect='non-scaling-stroke'
            />
          ))}
      {boss === "colossus" &&
        EDGE_RUBBLE.map(([x, y, size]) => (
          <rect key={x} x={x} y={y} width={size} height={size} fill='#52525b' transform={`rotate(${x % 40} ${x} ${y})`} />
        ))}
    </svg>
  );

/** From this share of a full charge the sword reads as ready to strike. */
const SWORD_READY = 0.8;

// ── Floating numbers ────────────────────────────────────────────────────────

type ArenaZone = "boss" | "player";
type ArenaTone = "strike" | "combo" | "hurt" | "block" | "heal";

interface ArenaEvent {
  id: number;
  zone: ArenaZone;
  tone: ArenaTone;
  text: string;
  /** Under the main text: what hit the player. A strike's multiplier is the sword's to show. */
  detail?: string;
  /** Horizontal spread, -1…1, so quick events don't stack. */
  drift: number;
}

const EVENT_MS = 900;
const MAX_EVENTS = 6;
/** Under this a strike isn't worth holding back for the beat. */
const MIN_SYNC_MS = 15;

/**
 * How long the arena holds the fight's newest strike back for the band's beat
 * (bossCuePlayer.strikeDelayMs) — not at all when it broke the phase: the next
 * one shows at once, and the strike's bar and number with it.
 */
const strikeHoldMs = (fight: BossFightState) => (fight.holding ? 0 : bossCuePlayer.strikeDelayMs(fight.strikeTick));

/**
 * A strike as the arena shows it: on the beat the band plays it on (see
 * bossCuePlayer.strikeDelayMs), the boss's HP held where it was until then
 * — the slash, the number and the bar all land with the music.
 */
const useStrikeOnBeat = () => {
  const [shown, setShown] = useState(() => ({
    tick: useBossFightStore.getState().fight.strikeTick,
    heldHp: null as number | null,
  }));
  useEffect(() => {
    const timers = new Set<number>();
    const unsubscribe = useBossFightStore.subscribe((state, previous) => {
      const { fight } = state;
      const before = previous.fight;
      if (fight.runSeed !== before.runSeed) {
        setShown({ tick: fight.strikeTick, heldHp: null });
        return;
      }
      if (fight.strikeTick <= before.strikeTick) return;
      const tick = fight.strikeTick;
      const delay = strikeHoldMs(fight);
      if (delay < MIN_SYNC_MS) {
        setShown({ tick, heldHp: null });
        return;
      }
      setShown((current) => ({ tick: current.tick, heldHp: current.heldHp ?? before.bossHp }));
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        setShown((current) => (current.tick >= tick ? current : { tick, heldHp: null }));
      }, delay);
      timers.add(timer);
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);
  return shown;
};

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * The numbers one change of the fight puts up. `bitesOnNotes`: the boss's
 * shot puts a bite's damage on the note it hit (BossShots — the desktop's, and
 * only with motion on), so the player's side doesn't say it a second time.
 */
const eventsFor = (
  fight: BossFightState,
  previous: BossFightState,
  t: Translate,
  bitesOnNotes: boolean,
): Omit<ArenaEvent, "id" | "drift">[] => {
  const out: Omit<ArenaEvent, "id" | "drift">[] = [];
  if (fight.strikeTick > previous.strikeTick && fight.lastStrike) {
    out.push({ zone: "boss", tone: "strike", text: String(fight.lastStrike.damage) });
  }
  // The payout as damage, like a strike: the board's combo shows it in gold, with its multiplier.
  if (fight.bankTick > previous.bankTick && fight.lastCombo) {
    out.push({ zone: "boss", tone: "combo", text: String(fight.lastCombo.value) });
  }
  if (fight.biteTick > previous.biteTick) {
    if (fight.lastBiteCaught) {
      out.push({ zone: "player", tone: "block", text: t(`arena.caught_${fight.lastBiteCaught}`) });
    } else if (!bitesOnNotes) {
      out.push({ zone: "player", tone: "hurt", text: `−${fight.lastBite}` });
    }
  }
  if (fight.slamTick > previous.slamTick && fight.lastSlam) {
    out.push(
      fight.lastSlam.blocked
        ? { zone: "player", tone: "block", text: t("arena.blocked") }
        : { zone: "player", tone: "hurt", text: `−${fight.lastSlam.damage}`, detail: t("arena.slam") },
    );
  }
  if (fight.phaseTick > previous.phaseTick && fight.lastHeal > 0) {
    out.push({ zone: "player", tone: "heal", text: `+${fight.lastHeal}` });
  }
  return out;
};

/**
 * Damage numbers, blocks and heals. Fed from the store's own subscription,
 * not from renders, so nothing is lost when notes come ten a second. The
 * desktop's arena fires the boss's shots (BossShots); the compact one doesn't.
 */
const useArenaEvents = (t: Translate, firesShots: boolean) => {
  const [events, setEvents] = useState<ArenaEvent[]>([]);
  const tRef = useRef(t);
  const firesShotsRef = useRef(firesShots);
  useEffect(() => {
    tRef.current = t;
    firesShotsRef.current = firesShots;
  }, [t, firesShots]);

  useEffect(() => {
    let nextId = 0;
    const timers = new Set<number>();
    const unsubscribe = useBossFightStore.subscribe((state, previous) => {
      if (state.fight === previous.fight) return;
      // A new run starts with a clean arena.
      if (state.fight.runSeed !== previous.fight.runSeed) {
        setEvents([]);
        return;
      }
      const bitesOnNotes = firesShotsRef.current && !prefersReducedMotion();
      const fresh = eventsFor(state.fight, previous.fight, tRef.current, bitesOnNotes).map((event) => {
        const id = nextId++;
        return { ...event, id, drift: Math.sin(id * 2.4) };
      });
      if (!fresh.length) return;
      // A strike's number shows when the band plays it — on the next eighth.
      const strikeDelay = strikeHoldMs(state.fight);
      fresh.forEach((event) => {
        const show = () => {
          setEvents((list) => [...list, event].slice(-MAX_EVENTS));
          const timer = window.setTimeout(() => {
            timers.delete(timer);
            setEvents((list) => list.filter((e) => e.id !== event.id));
          }, EVENT_MS);
          timers.add(timer);
        };
        if (event.tone !== "strike" || strikeDelay < MIN_SYNC_MS) {
          show();
          return;
        }
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          show();
        }, strikeDelay);
        timers.add(timer);
      });
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);
  return events;
};

const TONE_CLASS: Record<ArenaTone, string> = {
  strike: "text-zinc-50",
  combo: "text-zinc-50",
  hurt: "text-orange-300",
  block: "text-emerald-300",
  heal: "text-emerald-300",
};

const EventLayer = ({
  events,
  zone,
  compact,
}: {
  events: ArenaEvent[];
  zone: ArenaZone;
  compact: boolean;
}) => (
  <div className='pointer-events-none absolute inset-0 z-10' aria-hidden>
    <AnimatePresence>
      {events
        .filter((e) => e.zone === zone)
        .map((e) => (
          <m.span
            key={e.id}
            initial={{ opacity: 0, y: 0, scale: 0.85 }}
            animate={{ opacity: [0, 1, 1, 0], y: -30, scale: 1 }}
            transition={{ duration: EVENT_MS / 1000, ease: "easeOut" }}
            className={cn(
              "absolute left-1/2 flex -translate-x-1/2 flex-col items-center leading-none",
              zone === "boss" ? "top-[28%]" : "-top-2",
              TONE_CLASS[e.tone],
            )}
            style={{ marginLeft: `${e.drift * (compact ? 20 : 40)}px` }}>
            <span
              className={cn(
                "font-teko font-semibold tabular-nums",
                e.tone === "strike" || e.tone === "combo"
                  ? compact
                    ? "text-3xl"
                    : "text-5xl"
                  : e.tone === "block"
                    ? "font-display text-base"
                    : compact
                      ? "text-xl"
                      : "text-3xl",
              )}>
              {e.text}
            </span>
            {e.detail && <span className='text-xs tabular-nums opacity-80'>{e.detail}</span>}
          </m.span>
        ))}
    </AnimatePresence>
  </div>
);

// ── Bars ────────────────────────────────────────────────────────────────────

/** Plays one animation on `ref` each time `tick` moves on. */
const useAnimateOn = <T extends HTMLElement>(
  tick: number,
  keyframes: Keyframe[],
  duration: number,
) => {
  const ref = useRef<T>(null);
  const framesRef = useRef(keyframes);
  useEffect(() => {
    if (!tick) return;
    if (prefersReducedMotion()) return;
    ref.current?.animate?.(framesRef.current, { duration, easing: "ease-out" });
  }, [tick, duration]);
  return ref;
};

const SHAKE: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-6px)" },
  { transform: "translateX(5px)" },
  { transform: "translateX(-2px)" },
  { transform: "translateX(0)" },
];
const FLASH: Keyframe[] = [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }];

/**
 * The sword fills with every hit and strikes when full; a miss shatters it.
 * As thick as the HP bars, with the streak's multiplier in big digits: the
 * player reads it from the corner of an eye while watching the tab.
 */
const SwordMeter = ({
  fight,
  strikeTick,
  compact,
  t,
}: {
  fight: BossFightState;
  strikeTick: number;
  compact: boolean;
  t: Translate;
}) => {
  const fill = Math.min(1, fight.charge / fight.chargeMax);
  const strikeRef = useAnimateOn<HTMLDivElement>(strikeTick, FLASH, 300);
  const shatterRef = useAnimateOn<HTMLDivElement>(fight.shatterTick, SHAKE, 260);
  const poisoned = fight.poisonedNotes > 0;
  const ready = !poisoned && fill >= SWORD_READY;
  return (
    <div ref={shatterRef} className='flex items-center gap-2.5'>
      <Sword
        className={cn("h-5 w-5 shrink-0 transition-colors duration-fast", ready ? "text-zinc-50" : "text-zinc-500")}
        aria-hidden
      />
      <div
        ref={strikeRef}
        className={cn("relative min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-800", compact ? "h-3" : "h-4")}
        role='meter'
        aria-label={t("arena.sword")}
        aria-valuemin={0}
        aria-valuemax={fight.chargeMax}
        aria-valuenow={Math.min(fight.charge, fight.chargeMax)}>
        <div
          className={cn(
            "bar-shine absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-fast",
            poisoned ? "bg-purple-400" : ready ? "bg-zinc-50 motion-safe:animate-pulse" : "bg-zinc-400",
          )}
          style={{ width: `${fill * 100}%` }}
        />
      </div>
      <span
        className={cn(
          "shrink-0 whitespace-nowrap text-xs tabular-nums",
          poisoned ? "text-purple-300" : ready ? "font-medium text-zinc-50" : "text-zinc-400",
        )}>
        {poisoned
          ? t("arena.poisoned_short")
          : ready
            ? t("arena.sword_ready")
            : t("arena.streak", { count: fight.combo })}
      </span>
      {/* Teko's digits sit high in their line; the padding centres them on the bar. */}
      <span
        className={cn(
          "shrink-0 pt-[0.15em] font-teko font-semibold leading-[0.85] tabular-nums text-zinc-50",
          compact ? "text-2xl" : "text-3xl",
        )}>
        ×{fightMultiplier(fight)}
      </span>
    </div>
  );
};

/**
 * The run's boons as icons, with stacks — or what is left of a shield or second
 * wind. Grey in the fight, like the rest of the player's side: rarity is the
 * draft's and the result's to show.
 */
const BuildIcons = ({ fight, t }: { fight: BossFightState; t: Translate }) => {
  const build = buildOf(fight.boons);
  if (!build.length) return null;
  const left: Partial<Record<string, number>> = {
    shield: fight.shieldCharges,
    secondWind: fight.forgivenLeft,
  };
  return (
    <ul className='flex flex-wrap items-center gap-x-3 gap-y-1.5' aria-label={t("result.build")}>
      {build.map(({ id, stacks }) => {
        const name = t(`boons.${id}.name`);
        const remaining = left[id];
        const count = remaining ?? (stacks > 1 ? stacks : null);
        const label =
          remaining !== undefined ? `${name} (${remaining})` : stacks > 1 ? `${name} ×${stacks}` : name;
        return (
          <Tooltip key={id}>
            <TooltipTrigger asChild>
              <li className={cn("flex items-center gap-1", remaining === 0 && "opacity-40")} aria-label={label}>
                <BoonIcon id={id} className='h-5 w-5 text-zinc-400' />
                {count !== null && (
                  <span className='font-teko text-base leading-none tabular-nums text-zinc-300'>{count}</span>
                )}
              </li>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </ul>
  );
};

// ── Threats ─────────────────────────────────────────────────────────────────

interface LiveAlert {
  threat: ThreatId;
  text: string;
  /** 0–1 — the slam's wind-up, the web or weak spot running out. */
  progress: number;
  tone: "danger" | "chance" | "info";
  /** The weak change it calls, if that is what it calls: the label under the threats steps aside for it. */
  change?: string;
}

/** The one thing to watch right now, most urgent first: a slam or quake, the web, a weak spot, healing. */
const liveAlert = (fight: BossFightState, t: Translate): LiveAlert | null => {
  if (fight.outcome || fight.holding) return null;
  const quake = quakeWarning(fight);
  if (quake) {
    return quake.stage === "on"
      ? {
          threat: "quake",
          text: t(quakeMissesAllowed(fight) > 0 ? "arena.quake_on_steady" : "arena.quake_on", {
            count: quake.left,
          }),
          progress: quake.left / quake.total,
          tone: "danger",
        }
      : {
          threat: "quake",
          text: t("arena.quake_coming"),
          progress: 1 - quake.left / quake.total,
          tone: "danger",
        };
  }
  if (isSlamComing(fight)) {
    return {
      threat: "slams",
      text: t("arena.slam_coming", { streak: parryStreak(fight) }),
      progress: 1 - fight.notesToSlam / fight.slamWindup,
      tone: "danger",
    };
  }
  if (isWebbed(fight)) {
    return {
      threat: "web",
      text: t("arena.webbed"),
      progress: fight.webNotes / fight.plan.rules.webLength,
      tone: "danger",
    };
  }
  const next = nextStrum(fight);
  if (next !== null && fight.weakChange && isWeakChange(fight, next)) {
    return {
      threat: "weak_spots",
      text: t("arena.weak_change", {
        change: changeLabel(fight.weakChange),
        multiplier: weakSpotCharge(fight),
      }),
      progress: 0,
      tone: "chance",
      change: fight.weakChange,
    };
  }
  if (isWeakSpotOpen(fight)) {
    return {
      threat: "weak_spots",
      text: t("arena.weak_spot", { multiplier: weakSpotCharge(fight) }),
      progress: fight.weakSpotNotes / fight.plan.rules.weakSpotLength,
      tone: "chance",
    };
  }
  if (isRegenerating(fight)) {
    return { threat: "regen", text: t("arena.regenerating"), progress: 0, tone: "info" };
  }
  return null;
};

const ALERT_TEXT: Record<LiveAlert["tone"], string> = {
  danger: "text-orange-400",
  chance: "text-emerald-400",
  info: "text-zinc-200",
};
const ALERT_BAR: Record<LiveAlert["tone"], string> = {
  danger: "bg-orange-400",
  chance: "bg-emerald-400",
  info: "bg-zinc-400",
};
/**
 * The alert's own ground, in its colour: on the desktop the arena stands on
 * the bare page, and a dark plate there was the page's own shade — only the
 * words showed.
 */
const ALERT_SURFACE: Record<LiveAlert["tone"], string> = {
  danger: "bg-orange-500/10",
  chance: "bg-emerald-500/10",
  info: "bg-zinc-800/60",
};

/** The live alert, large and under the boss's threats — read in a glance from the tab. */
const AlertPill = ({
  alert,
  boss,
  compact,
}: {
  alert: LiveAlert | null;
  boss: BossId;
  compact: boolean;
}) => (
  <AnimatePresence>
    {alert && (
      <m.div
        key={alert.threat}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        className={cn(
          "pointer-events-none flex w-full flex-col rounded-lg",
          compact ? "gap-2 px-3 py-2.5" : "gap-3 px-4 py-3.5",
          ALERT_SURFACE[alert.tone],
        )}
        role='status'>
        <span
          className={cn(
            "flex items-center gap-2 font-semibold",
            compact ? "text-sm" : "text-base",
            ALERT_TEXT[alert.tone],
          )}>
          <ThreatIcon id={alert.threat} boss={boss} className={cn("shrink-0", compact ? "h-5 w-5" : "h-6 w-6")} />
          {/* Wraps rather than truncates: the number that matters comes last. */}
          <span className='min-w-0 leading-snug'>{alert.text}</span>
        </span>
        {alert.progress > 0 && (
          <span className={cn("relative w-full overflow-hidden rounded-full bg-zinc-950/45", compact ? "h-1.5" : "h-2")}>
            <span
              className={cn(
                "absolute inset-y-0 left-0 rounded-full transition-[width] duration-fast",
                ALERT_BAR[alert.tone],
              )}
              style={{ width: `${alert.progress * 100}%` }}
            />
          </span>
        )}
      </m.div>
    )}
  </AnimatePresence>
);

/**
 * The phase's threats as icons; the one in play right now lights up. Bites
 * aren't one of them: every phase bites and none calls it, so its icon never lit.
 * A phase with none shows no row.
 */
const ThreatIcons = ({
  fight,
  boss,
  live,
  t,
  align,
}: {
  fight: BossFightState;
  boss: BossId;
  live: ThreatId | null;
  t: Translate;
  align: "start" | "end";
}) => {
  const threats = threatsOf(fight.plan);
  if (!threats.length) return null;
  return (
    <ul className={cn("flex flex-wrap items-center gap-2.5", align === "end" && "justify-end")}>
      {threats.map((id) => {
        const name = t(`threats.${id}`);
        return (
          <Tooltip key={id}>
            <TooltipTrigger asChild>
              <li aria-label={name}>
                <ThreatIcon
                  id={id}
                  boss={boss}
                  className={cn(
                    "transition-colors duration-fast",
                    align === "end" ? "h-6 w-6" : "h-5 w-5",
                    live === id ? (id === "weak_spots" ? "text-emerald-400" : "text-orange-400") : "text-zinc-500",
                  )}
                />
              </li>
            </TooltipTrigger>
            <TooltipContent>{name}</TooltipContent>
          </Tooltip>
        );
      })}
    </ul>
  );
};

// ── Arena ───────────────────────────────────────────────────────────────────

/** The fight's sound effects on or off, in the corner of the stage. */
const SoundToggle = ({ t, className }: { t: Translate; className?: string }) => {
  const enabled = useBossSoundStore((s) => s.enabled);
  const setEnabled = useBossSoundStore((s) => s.setEnabled);
  const label = t(enabled ? "arena.sounds_off" : "arena.sounds_on");
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          onClick={() => setEnabled(!enabled)}
          aria-pressed={enabled}
          aria-label={label}
          className={cn("text-zinc-400", className ?? "absolute right-2 top-2 z-20")}>
          <Icon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};

/** A leg — or a plate — for every eighth of the phase's HP gone; the molt puts them back. */
const piecesLostFor = (fight: Pick<BossFightState, "bossHp" | "bossMaxHp">) =>
  Math.min(7, Math.floor((1 - fight.bossHp / fight.bossMaxHp) * 8));

/** The boss's HP bar: the spider purple, the colossus the grey of its stone, the changeling the ivory of its mask. */
const BOSS_BAR: Record<BossId, string> = {
  fretweaver: "bg-gradient-to-l from-purple-700 to-purple-400",
  colossus: "bg-gradient-to-l from-zinc-500 to-zinc-300",
  changeling: "bg-gradient-to-l from-zinc-400 to-zinc-100",
};

interface BossArenaProps {
  boss: BossDefinition;
  /** Phone layout: the spider beside the boss's bar, the player's below. */
  compact?: boolean;
}

/**
 * The fight above the tab, staged like a fighting game: the spider hangs large
 * in the middle of a lit stage, the player's side — HP, sword, build — faces
 * the boss's — HP, threats — across it, the phase sits over its head, and
 * whatever it is about to do is called out at its feet. Each side is named
 * once, with nothing under the name: the difficulty and the record are the
 * poster's and the result's, the boss's title the poster's. Display only — the
 * fight lives in the store — so the desktop and phone views can both mount it.
 */
export const BossArena = ({ boss, compact = false }: BossArenaProps) => {
  const { t, bossName } = useBossText(boss);
  const fight = useBossFightStore((s) => s.fight);
  const draftOpen = useBossFightStore((s) => s.draftOpen);
  const playerName = useAppSelector(selectUserName) ?? t("arena.you");
  const playerAvatar = useAppSelector(selectUserAvatar);
  const events = useArenaEvents(t, !compact);
  const strike = useStrikeOnBeat();
  const bossHp = strike.heldHp ?? fight.bossHp;
  const playerRef = useAnimateOn<HTMLDivElement>(fight.playerHurtTick, SHAKE, 300);
  const artRef = useRef<HTMLDivElement>(null);
  const alert = liveAlert(fight, t);
  const lowHp = fight.playerHp / fight.playerMaxHp < LOW_HP;
  const bpm = phaseBpm(fight);
  const rhythm = t(rhythmKeyOf(fight.plan));
  const form = artPhaseFor(fight);
  const quake = quakeWarning(fight);
  // The changeling is the chord being played: its face, and an orb a tone.
  const changesLive = useBossFightStore((s) => s.changesLive);
  const chord =
    fight.plan.kind === "changes" ? fight.plan.variation.units[changesLive.unit ?? 0]?.chord ?? null : null;
  const key =
    fight.plan.kind === "changes"
      ? `${keyLabel(fight.plan.variation.key, t)} · `
      : "";

  const spider = (
    <div ref={artRef} className={cn("relative shrink-0", compact ? "h-32 w-40" : "h-64 w-80 xl:h-80 xl:w-[25rem]")}>
      {!compact && <TabTies boss={boss.id} />}
      <BossArt
        boss={boss}
        // Hung over the tab, its foot would end on the box's straight edge, 80px into
        // the tab — it thins out into the tab instead.
        className={cn("h-full w-full", !compact && "[mask-image:linear-gradient(to_bottom,#000_84%,transparent)]")}
        mood={moodFor(fight)}
        // A combo paid out cuts the changeling like a strike.
        strikeTick={strike.tick + fight.bankTick}
        biteTick={fight.biteTick}
        slamTick={fight.slamTick}
        windup={alert?.threat === "slams" || quake?.stage === "coming"}
        quaking={quake?.stage === "on"}
        exposed={alert?.threat === "weak_spots"}
        form={form}
        molting={fight.holding && fight.draft !== null && !draftOpen}
        pattern={legPatternFor(fight.plan)}
        webTorn={1 - bossHp / fight.bossMaxHp}
        piecesLost={piecesLostFor({ bossHp, bossMaxHp: fight.bossMaxHp })}
        expression={chord ? chordMood(chord) : undefined}
        changeTick={changesLive.changeTick}
        tones={chord ? chordTones(chord).length : undefined}
        intro
      />
      <EventLayer events={events} zone='boss' compact={compact} />
    </div>
  );

  const hpNumber = (value: number, max: number, warn = false) => (
    <span
      className={cn(
        "font-teko leading-none tabular-nums",
        compact ? "text-2xl" : "text-4xl",
        warn ? "text-orange-300 motion-safe:animate-pulse" : "text-zinc-50",
      )}>
      {value}
      <span className={cn("text-zinc-500", compact ? "text-base" : "text-xl")}> / {max}</span>
    </span>
  );

  const playerSide = (
    <div ref={playerRef} className='relative w-full space-y-3'>
      <div className='flex items-end justify-between gap-4'>
        <div className='flex min-w-0 items-center gap-3'>
          {!compact && <Avatar name={playerName} avatarURL={playerAvatar} size='sm' />}
          <p className={cn("min-w-0 truncate font-semibold text-zinc-100", compact ? "text-sm" : "text-base")}>
            {compact ? t("arena.your_hp") : playerName}
          </p>
        </div>
        {hpNumber(fight.playerHp, fight.playerMaxHp, lowHp)}
      </div>
      <HealthBar
        value={fight.playerHp}
        max={fight.playerMaxHp}
        size={compact ? "md" : "lg"}
        fillClass={playerHpFill(lowHp)}
      />
      <EventLayer events={events} zone='player' compact={compact} />
      <SwordMeter fight={fight} strikeTick={strike.tick} compact={compact} t={t} />
      <BuildIcons fight={fight} t={t} />
    </div>
  );

  const bossSide = (
    <div className='w-full space-y-3'>
      <div className={cn("flex items-end justify-between gap-4", !compact && "flex-row-reverse")}>
        <p
          className={cn(
            "min-w-0 truncate font-semibold text-zinc-100",
            compact ? "text-sm" : "text-base",
            !compact && "text-right",
          )}>
          {bossName}
        </p>
        {hpNumber(bossHp, fight.bossMaxHp)}
      </div>
      <HealthBar
        value={bossHp}
        max={fight.bossMaxHp}
        from={compact ? "left" : "right"}
        size={compact ? "md" : "lg"}
        fillClass={fight.enraged ? "bg-gradient-to-l from-orange-600 to-orange-400" : BOSS_BAR[boss.id]}
      />
      <ThreatIcons
        fight={fight}
        boss={boss.id}
        live={alert?.threat ?? null}
        t={t}
        align={compact ? "start" : "end"}
      />
      {/* Once, not twice: while the alert calls the weak change, the label waits. */}
      {fight.weakChange && alert?.change !== fight.weakChange && (
        <p className={cn("text-sm text-zinc-400", !compact && "text-right")}>
          {t("arena.weak_change_label")}{" "}
          <span className={cn("font-semibold tabular-nums text-emerald-400", compact ? "text-base" : "text-lg")}>
            {changeLabel(fight.weakChange)}
          </span>
        </p>
      )}
    </div>
  );

  const phaseLabel = (
    <div className='text-center'>
      <p className={cn("font-display font-semibold leading-none text-zinc-50", compact ? "text-base" : "text-3xl")}>
        {t("arena.phase", { phase: phaseNumber(fight) })}
      </p>
      <p className='mt-1.5 text-xs tabular-nums text-zinc-400'>
        {key}
        {bpm} BPM · {rhythm}
        {fight.plan.gate && <span className='font-medium text-amber-400'> · {t("arena.gate")}</span>}
        {fight.enraged && <span className='font-medium text-orange-400'> · {t("arena.enraged")}</span>}
      </p>
    </div>
  );

  if (compact) {
    return (
      <div className='relative space-y-3 overflow-hidden rounded-lg bg-zinc-900/60 p-3 text-left' style={stageStyle(boss.id, form)}>
        <div className='flex items-center gap-3'>
          {spider}
          <div className='min-w-0 flex-1 space-y-3'>
            <div className='flex items-start gap-1'>
              <div className='min-w-0 flex-1'>{phaseLabel}</div>
              <SoundToggle t={t} className='-mr-1 -mt-1 shrink-0' />
            </div>
            {bossSide}
          </div>
        </div>
        {playerSide}
        <AlertPill alert={alert} boss={boss.id} compact />
      </div>
    );
  }

  // No stage of its own on a desktop: the fight sits on the page and the boss
  // hangs down over the top of the tab (HANG), so the arena leads into the
  // drill instead of standing over it. The sides line up with its head. Clicks
  // go through to the tab under it — only the sides and the sound take them.
  return (
    <div className={cn("pointer-events-none relative w-full text-left", HANG)}>
      <div className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-10 px-10'>
        <div className='flex justify-end pt-16'>
          <div className='pointer-events-auto w-full max-w-md'>{playerSide}</div>
        </div>
        <div className='flex flex-col items-center gap-2'>
          {phaseLabel}
          {spider}
        </div>
        <div className='flex justify-start pt-16'>
          <div className='pointer-events-auto w-full max-w-md space-y-4'>
            {bossSide}
            <AlertPill alert={alert} boss={boss.id} compact={false} />
          </div>
        </div>
      </div>
      <SoundToggle t={t} className='pointer-events-auto absolute right-2 top-2 z-20' />
      <BossShots boss={boss.id} artRef={artRef} />
    </div>
  );
};
