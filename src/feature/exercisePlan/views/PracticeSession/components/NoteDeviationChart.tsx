import { ChartContainer, ChartTooltip } from "assets/components/ui/chart";
import { cn } from "assets/lib/utils";
import { useTranslation } from "hooks/useTranslation";
import { readableText } from "lib/colorTheme/colorTheme";
import { translateOr } from "lib/i18n/translate";
import { useId, useMemo } from "react";
import { Area, ComposedChart, Line, ReferenceArea, ReferenceLine, Scatter, ScatterChart, XAxis, YAxis } from "recharts";

import type { RunNote } from "../utils/timingGrade";

// Same three colours the tab paints a note with: in the band, a little out,
// further out.
export const IN_BAND = "#10b981";
export const CLOSE = "#f59e0b";
export const OFF = "#f97316";

export interface Scale {
  /** The top grade's band, either side of zero. */
  band: number;
  /** The middle grade's band. */
  close: number;
  /** How far the chart reaches; further points sit on its edge. */
  range: number;
}

export const SCALES: Record<NoteDeviationChartProps["variant"], Scale> = {
  // pitchScoring.ts IN_TUNE_CENTS / CLOSE_CENTS.
  intonation: { band: 20, close: 40, range: 60 },
  // timingGrade.ts: on time / close for any note longer than a fast sixteenth.
  timing: { band: 100, close: 200, range: 300 },
};

interface Point {
  n: number;
  y: number;
  value: number;
  color: string;
}

/** Fewer points than this make a dot, not a picture of the run. */
export const MIN_CHART_POINTS = 2;

/** The values a run would chart for `variant` — exported so the caller can
 *  decide whether there is a chart to show at all. */
export const chartValues = (notes: readonly RunNote[], variant: NoteDeviationChartProps["variant"]): number[] =>
  notes.flatMap((note) => {
    const value = variant === "intonation" ? note.cents : note.timingMs;
    return value === null ? [] : [value];
  });

/**
 * How far the chart reaches for these values: as far as the furthest note plus
 * a margin, never past the scale's own range and never so tight that the top
 * band fills the chart. A fixed range drew a clean run as a thin stripe across
 * the middle of an empty box.
 */
export const chartRange = (values: readonly number[], scale: Scale): number => {
  const furthest = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  return Math.min(scale.range, Math.max(scale.band * 1.6, furthest * 1.2));
};

/** The colour of the grade a note this far off got. */
export const deviationColor = (value: number, scale: Scale): string => {
  const off = Math.abs(value);
  return off <= scale.band ? IN_BAND : off <= scale.close ? CLOSE : OFF;
};

/**
 * Past this many notes a dot each stops being a picture: on a 520 px card a
 * note gets under 6 px, the dots pile up and the line joining them turns into
 * spikes. A longer run is drawn as its rolling median instead.
 */
export const SMOOTH_FROM = 90;

/** How many neighbouring notes each point of the smoothed line is the median of. */
export const smoothWindow = (count: number): number => Math.max(5, Math.round(count / 36));

const quantile = (sorted: readonly number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

export interface SmoothPoint {
  /** The note the window is centred on, counted from 1. */
  n: number;
  /** The window's middle note. */
  m: number;
  /** The middle half of the window's notes. */
  band: [number, number];
}

/** The run as a rolling median: where it sat and how widely, a window of notes at a time. */
export const smoothedValues = (values: readonly number[], window = smoothWindow(values.length)): SmoothPoint[] => {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - half), i + half + 1).sort((a, b) => a - b);
    return { n: i + 1, m: quantile(slice, 0.5), band: [quantile(slice, 0.25), quantile(slice, 0.75)] };
  });
};

/**
 * Hard stops for a stroke spanning `low`..`high`, top to bottom, so each stretch
 * of the line takes the colour of the grade it sits in. The gradient is laid
 * over the line's own box, which runs from its highest point to its lowest.
 */
export const gradeStops = (low: number, high: number, scale: Scale): { offset: number; color: string }[] => {
  const edges = [scale.close, scale.band, -scale.band, -scale.close].filter((edge) => edge < high && edge > low);
  const at = (value: number) => (high - value) / (high - low);
  const stops: { offset: number; color: string }[] = [{ offset: 0, color: deviationColor(high, scale) }];
  for (const edge of edges) {
    // Just above the edge, then just below it, at the same height: a hard step.
    stops.push({ offset: at(edge), color: deviationColor(edge + 0.01, scale) });
    stops.push({ offset: at(edge), color: deviationColor(edge - 0.01, scale) });
  }
  stops.push({ offset: 1, color: deviationColor(low, scale) });
  return stops;
};

/** A dot in the colour of the grade it got. */
const GradeDot = (props: { cx?: number; cy?: number; payload?: Point }) => (
  <circle cx={props.cx} cy={props.cy} r={3.5} fill={props.payload?.color ?? IN_BAND} />
);

/** One note of a long run: a speck in the cloud behind its median. */
const CloudDot = (props: { cx?: number; cy?: number }) => (
  <circle cx={props.cx} cy={props.cy} r={1.5} fill='#71717a' fillOpacity={0.45} />
);

interface DeviationTooltipProps {
  active?: boolean;
  payload?: { payload?: Point | SmoothPoint }[];
  noteLabel: (n: number) => string;
  format: (value: number) => string;
  scale: Scale;
}

const DeviationTooltip = ({ active, payload, noteLabel, format, scale }: DeviationTooltipProps) => {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  const value = "value" in point ? point.value : point.m;
  return (
    <div className='tooltip-ink rounded-lg bg-white p-3 text-xs text-black'>
      <span className='text-black/60'>{noteLabel(point.n)} </span>
      <span className='font-bold' style={{ color: readableText(deviationColor(value, scale)) }}>{format(value)}</span>
    </div>
  );
};

interface NoteDeviationChartProps {
  variant: "intonation" | "timing";
  notes: readonly RunNote[];
  /** The plot's own size; 120 px tall unless the caller has room for more. */
  chartClassName?: string;
}

/**
 * The run note by note: how far each note sat from its pitch (intonation) or
 * from its beat (timing), in the order it was played, loops included. The band
 * across the middle is the top grade; dots take the colour of the grade they
 * got, and a faint line joins them so a drift — bends sagging flat as the hand
 * tires, rushing as the tempo climbs — reads at a glance.
 *
 * A run past {@link SMOOTH_FROM} notes (a whole song) is drawn as its rolling
 * median instead, in the colour of the grade it sits in, with the middle half
 * of the notes around it as a pale band and the notes a faint cloud behind.
 */
export const NoteDeviationChart = ({ variant, notes, chartClassName }: NoteDeviationChartProps) => {
  const { t } = useTranslation("session");
  const scale = SCALES[variant];

  const gradientId = `grade-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const { points, range, smooth } = useMemo(() => {
    const values = chartValues(notes, variant);
    const clampToScale = (value: number) => Math.max(-scale.range, Math.min(scale.range, value));
    return {
      range: chartRange(values, scale),
      points: values.map<Point>((value, i) => ({
        n: i + 1,
        y: clampToScale(value),
        value,
        color: deviationColor(value, scale),
      })),
      smooth: values.length > SMOOTH_FROM
        ? smoothedValues(values).map((point) => ({
          ...point,
          y: clampToScale(point.m),
          band: [clampToScale(point.band[0]), clampToScale(point.band[1])] as [number, number],
        }))
        : null,
    };
  }, [notes, variant, scale]);

  // The gradient spans the line's own box, from its highest point to its lowest.
  const stops = useMemo(() => {
    if (!smooth) return null;
    const ys = smooth.map((point) => point.y);
    const high = Math.max(...ys);
    const low = Math.min(...ys);
    // A flat line has no height for a gradient to span: one colour.
    return high - low < 1 ? null : gradeStops(low, high, scale);
  }, [smooth, scale]);

  const format = (value: number) => {
    const rounded = Math.round(Math.abs(value));
    if (variant === "intonation") return `${value > 0 ? "+" : value < 0 ? "−" : ""}${rounded}¢`;
    if (rounded === 0) return translateOr(t, "success.chart_on_beat", "on the beat");
    return value < 0
      ? translateOr(t, "success.chart_early", "{{ms}} ms early", { ms: rounded })
      : translateOr(t, "success.chart_late", "{{ms}} ms late", { ms: rounded });
  };

  const title = smooth
    ? variant === "intonation"
      ? t("success.intonation_over_run", "Intonation across the run")
      : t("success.timing_over_run", "Timing across the run")
    : variant === "intonation"
      ? t("success.intonation_over_time", "Intonation, note by note")
      : t("success.timing_over_time", "Timing, note by note");
  const tooltip = (
    <ChartTooltip
      cursor={false}
      content={
        <DeviationTooltip
          noteLabel={(n) => smooth
            ? translateOr(t, "success.chart_around_note", "Around note {{n}}", { n })
            : translateOr(t, "success.chart_note", "Note {{n}}", { n })}
          format={format}
          scale={scale}
        />
      }
    />
  );
  const [above, below] = variant === "intonation"
    ? [t("success.chart_sharp", "sharp"), t("success.chart_flat", "flat")]
    : [t("success.chart_late_axis", "late"), t("success.chart_early_axis", "early")];

  return (
    <div>
      <div className='mb-4 flex items-center justify-between'>
        <p className='text-xs font-medium text-zinc-400'>{title}</p>
        <span className='text-[11px] text-zinc-500'>
          {translateOr(t, "success.chart_notes", "{{count}} notes", { count: points.length })}
        </span>
      </div>

      <div className='relative'>
        <span className='pointer-events-none absolute right-0 top-0 text-[11px] text-zinc-500'>{above}</span>
        <span className='pointer-events-none absolute bottom-0 right-0 text-[11px] text-zinc-500'>{below}</span>
        <ChartContainer config={{ value: { label: title, color: IN_BAND } }} className={cn("h-[120px] w-full shortwide:h-[84px]", chartClassName)}>
          {smooth ? (
            <ComposedChart data={smooth} margin={{ top: 8, right: 40, left: 4, bottom: 8 }}>
              <defs>
                <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
                  {stops?.map((stop, i) => <stop key={i} offset={stop.offset} stopColor={stop.color} />)}
                </linearGradient>
              </defs>
              <XAxis type='number' dataKey='n' hide domain={[1, Math.max(2, smooth.length)]} />
              <YAxis type='number' dataKey='y' hide domain={[-range, range]} />
              <ReferenceArea y1={-scale.band} y2={scale.band} fill={IN_BAND} fillOpacity={0.08} stroke='none' />
              <ReferenceLine y={0} stroke='rgba(255,255,255,0.14)' strokeDasharray='4 3' />
              {tooltip}
              <Scatter data={points} shape={CloudDot} isAnimationActive={false} tooltipType='none' />
              <Area dataKey='band' stroke='none' fill='#e4e4e7' fillOpacity={0.1} isAnimationActive={false} activeDot={false} tooltipType='none' />
              <Line
                dataKey='y'
                type='monotone'
                stroke={stops ? `url(#${gradientId})` : deviationColor(smooth[0]?.y ?? 0, scale)}
                strokeWidth={2.5}
                strokeLinecap='round'
                dot={false}
                activeDot={{ r: 4, fill: "#fafafa", stroke: "none" }}
                animationDuration={1200}
              />
            </ComposedChart>
          ) : (
            <ScatterChart margin={{ top: 8, right: 40, left: 4, bottom: 8 }}>
              <XAxis type='number' dataKey='n' hide domain={[1, Math.max(2, points.length)]} />
              <YAxis type='number' dataKey='y' hide domain={[-range, range]} />
              <ReferenceArea y1={-scale.band} y2={scale.band} fill={IN_BAND} fillOpacity={0.08} stroke='none' />
              <ReferenceLine y={0} stroke='rgba(255,255,255,0.14)' strokeDasharray='4 3' />
              {tooltip}
              <Scatter
                data={points}
                line={{ stroke: "rgba(255,255,255,0.12)", strokeWidth: 1 }}
                animationDuration={1200}
                shape={GradeDot}
              />
            </ScatterChart>
          )}
        </ChartContainer>
      </div>
    </div>
  );
};
