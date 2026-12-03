import { cn } from "assets/lib/utils";
import { KostekStill } from "components/Mascot/Kostek";
import type { ReactNode } from "react";

import styles from "./SupportHeart.module.css";

// Fixed colours, not the theme's: the banner is a dark card in the light theme
// too (force-dark), so Kostek stays off-white on it.
const BODY = "#FBFBFA";
const BODY_SHADE = "#DCDCD6";
const CARD = "#27272a";
// The server is graphite, not body colour: a white box in front of the white
// body needed a cut-out gap around it, and that read as an outline.
// Few, bold parts so it stays crisp at banner size: a dark case, three light
// plates, one vent and one LED each. (Two thin vents per bay and a side
// shadow blurred into a grey smudge at 112 px.)
const CASE = "#3f3f46";
const CASE_LIP = "#1c1c1f";
const PLATE = "#7a7a83";
const LED_OFF = CASE;
// Light enough to read against the dark card at banner size.
const SMOKE = "#d4d4d8";
// Rose, not the support orange: the short month is the one state that should
// stand out on the warm banner (the heart, once covered, stays orange).
const ALERT = "#f43f5e";
/**
 * The classic heart: two round lobes as wide as it is tall, a deep cleft and
 * a soft point. Drawn in a 24-unit box; `CENTRED` puts it around (0, 0) at
 * about 44 wide. (The first one here was hand-drawn with small lobes and a
 * long point, and looked pinched.)
 */
const HEART =
  "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z";
const CENTRED = "scale(2.2) translate(-12 -12.2)";

const Mitt = ({ x, y }: { x: number; y: number }) => (
  <>
    <circle cx={x + 1} cy={y + 1} r={8.5} fill={BODY_SHADE} />
    <circle cx={x} cy={y} r={7.5} fill={BODY} />
  </>
);

const Mitts = () => (
  <>
    <Mitt x={31} y={80} />
    <Mitt x={89} y={80} />
  </>
);

/** Kostek, placed the same way in the heart and loading states. */
const KostekFrame = ({ children }: { children: ReactNode }) => (
  <svg
    x={7}
    y={0}
    width={106}
    height={104}
    viewBox='0 0 112 110'
    overflow='visible'>
    {children}
  </svg>
);

/**
 * Month short: a small server tower on the ground next to Kostek, Kostek's
 * hand resting on it and eyes on it. Every few seconds the server hiccups — it
 * rocks, its LEDs flicker, smoke puffs out of the top — and Kostek's eyes go
 * wide for a beat. The eyes are two layers cut hard, like the session entry's
 * faces (docs/MASCOT.md §6).
 *
 * Kostek is drawn smaller here (0.78) so the tower fits beside it: held in
 * front, the server covered half the body and read as Kostek's torso.
 */
const KOSTEK_SMALL = { x: -6, y: 24, scale: 0.78 };
const EYES_TO_TOWER = "translate(5 1.5)";

const SmallKostek = ({ children }: { children: ReactNode }) => (
  <svg
    x={KOSTEK_SMALL.x}
    y={KOSTEK_SMALL.y}
    width={112 * KOSTEK_SMALL.scale}
    height={110 * KOSTEK_SMALL.scale}
    viewBox='0 0 112 110'
    overflow='visible'>
    {children}
  </svg>
);

const SmallMitt = ({ x, y }: { x: number; y: number }) => (
  <>
    <circle cx={x + 0.8} cy={y + 0.8} r={6.6} fill={BODY_SHADE} />
    <circle cx={x} cy={y} r={5.8} fill={BODY} />
  </>
);

/** One plate of the tower: a vent and a status LED. */
const Bay = ({
  y,
  ledClass,
  flashClass,
}: {
  y: number;
  ledClass?: string;
  flashClass?: string;
}) => (
  <>
    <rect x={77.5} y={y} width={27} height={14} rx={3.5} fill={PLATE} />
    <rect x={81} y={y + 5.5} width={11} height={3} rx={1.5} fill={CASE} />
    <circle cx={98.5} cy={y + 7} r={3.6} fill={LED_OFF} />
    {(ledClass ?? flashClass) && (
      <circle
        cx={98.5}
        cy={y + 7}
        r={3.6}
        className={cn("fill-rose-500", ledClass ?? flashClass)}
        fill={ALERT}
      />
    )}
  </>
);

/**
 * A puff of smoke, drawn where it is halfway up, above the tower and clear of
 * Kostek's face. The animation starts it small at the tower's top and lets it
 * drift up from here and fade.
 */
const Puff = ({ className }: { className: string }) => (
  <g className={cn(styles.puff, className)}>
    <circle cx={94} cy={30} r={5.4} fill={SMOKE} />
    <circle cx={100.5} cy={27.5} r={4.2} fill={SMOKE} />
    <circle cx={88.5} cy={26.5} r={3.8} fill={SMOKE} />
  </g>
);

const ShortOfCost = () => (
  <>
    <ellipse cx={92} cy={107.5} rx={17} ry={1.8} fill='#000' opacity={0.35} />
    {/* Leans a little toward the tower, pivoting on its point. */}
    <g transform='rotate(4 38 101)'>
      <SmallKostek>
        <KostekStill
          mood='idle'
          part='body'
          hands={false}
          fg={BODY}
          shade={BODY_SHADE}
          bg={CARD}
        />
        {/* `lookAt` alone moves the eyes 3.5 units — too little to read as
          watching the tower at banner size, so they go further its way. */}
        <g transform={EYES_TO_TOWER}>
          <g className={styles.eyesCalm}>
            <KostekStill mood='idle' lookAt='right' part='eyes' bg={CARD} />
          </g>
          <g className={styles.eyesWide}>
            <KostekStill
              mood='idle'
              lookAt='right'
              face='wide'
              part='eyes'
              bg={CARD}
            />
          </g>
        </g>
      </SmallKostek>
    </g>
    <SmallMitt x={6} y={84} />
    <Puff className={styles.puffA} />
    {/* A smaller second puff, a beat later and a little to the side. */}
    <g transform='translate(-9 6) scale(0.72) translate(36 10)'>
      <Puff className={styles.puffB} />
    </g>
    <g className={styles.enter}>
      <g className={styles.hiccup}>
        <rect x={73} y={50} width={36} height={58} rx={7} fill={CASE_LIP} />
        <rect x={73} y={48} width={36} height={58} rx={7} fill={CASE} />
        <Bay y={53} ledClass={styles.ledMain} />
        <Bay y={70} flashClass={styles.ledFlash} />
        <Bay y={87} />
        {/* Kostek's hand on the tower, steadying it — it rocks along. */}
        <SmallMitt x={72} y={74} />
      </g>
    </g>
  </>
);

export type SupportHeartFunding = "loading" | "short" | "covered";

/**
 * The picture on the support banner, one per state of this month's server
 * cost (docs/MASCOT.md, "Baner wsparcia"):
 *
 * - `short` — Kostek holds a server that keeps sputtering (see `ShortOfCost`).
 *   No sad face: it asks, it doesn't guilt.
 * - `covered` — Kostek hugs a heart. The heart beats (two quick pulses, a
 *   rest), the hands squeeze with it, and now and then a small heart drifts up.
 * - `loading` — empty hands, so the server or the heart is picked up once the
 *   numbers arrive rather than swapped for the other.
 *
 * CSS only, transform and opacity; still under "reduce motion".
 */
export const SupportHeart = ({
  funding = "covered",
  className,
}: {
  funding?: SupportHeartFunding;
  className?: string;
}) => (
  <svg
    viewBox='0 0 120 112'
    aria-hidden
    className={cn("overflow-visible", className)}>
    {funding === "short" ? (
      <ShortOfCost />
    ) : funding === "covered" ? (
      <>
        {[styles.floatA, styles.floatB].map((side) => (
          <g key={side} className={cn(styles.float, side)}>
            <path
              d={HEART}
              transform={CENTRED}
              className='fill-orange-400'
              fill='#fb923c'
            />
          </g>
        ))}
        <KostekFrame>
          <KostekStill
            mood='celebrate'
            hands={false}
            fg={BODY}
            shade={BODY_SHADE}
            bg={CARD}
          />
        </KostekFrame>
        <g className={styles.beat}>
          {/* Its own group: `enter` and `beat` are both animations, and one
              element can only run one of them. */}
          <g className={styles.enter}>
            <path
              d={HEART}
              transform={`translate(60 77.5) scale(1.16) ${CENTRED}`}
              className='fill-orange-600'
              fill='#ea580c'
            />
            <path
              d={HEART}
              transform={`translate(60 76) scale(1.08) ${CENTRED}`}
              className='fill-orange-500'
              fill='#f97316'
            />
            <path
              d='M-15.5 -6 C-15.5 -11 -12.5 -14.5 -8 -15'
              transform='translate(60 76) scale(1.08)'
              fill='none'
              stroke='#fed7aa'
              className='stroke-orange-200'
              strokeWidth={3}
              strokeLinecap='round'
            />
          </g>
          <Mitts />
        </g>
      </>
    ) : (
      <>
        <KostekFrame>
          <KostekStill
            mood='idle'
            hands={false}
            fg={BODY}
            shade={BODY_SHADE}
            bg={CARD}
          />
        </KostekFrame>
        <Mitts />
      </>
    )}
  </svg>
);
