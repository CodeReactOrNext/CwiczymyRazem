import { cn } from "assets/lib/utils";
import { mirrorStyle, uprightTransform, useIsLeftHanded } from "hooks/useHandedness";

import type { BeatRow, FigureNote, JamFigure, NeckPanel, NoteRole, SpanSegment } from "../data/lessons/lessonFigures";

type Words = (key: string) => string;

/** A note's colours by its job: cyan for the notes a line aims at, amber for the ones heading there. */
const PILL: Record<NoteRole, string> = {
  root: "bg-cyan-400 text-zinc-950",
  target: "bg-cyan-400 text-zinc-950",
  chord: "bg-cyan-500/20 text-cyan-100",
  approach: "bg-amber-500/20 text-amber-100",
  scale: "bg-zinc-700 text-zinc-100",
};
const DOT_FILL: Record<NoteRole, string> = {
  root: "fill-cyan-400",
  target: "fill-cyan-400",
  chord: "fill-cyan-900",
  approach: "fill-amber-900",
  scale: "fill-zinc-600",
};
const DOT_TEXT: Record<NoteRole, string> = {
  root: "fill-zinc-950",
  target: "fill-zinc-950",
  chord: "fill-cyan-100",
  approach: "fill-amber-100",
  scale: "fill-zinc-100",
};

const Pill = ({ note, className }: { note: Pick<FigureNote, "name" | "role">; className?: string }) => (
  <span className={cn("inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-bold", PILL[note.role], className)}>
    {note.name}
  </span>
);

/** Bars of a form, four to a row; a cyan chord is a change, with the note to play on it under. */
const FormFigure = ({ bars, showChanges }: Extract<JamFigure, { kind: "form" }>) => (
  <div className='grid grid-cols-4 gap-1.5'>
    {bars.map((bar, i) => {
      const changes = showChanges && i > 0 && bar.chord !== bars[i - 1].chord;
      return (
        <div key={i} className='flex min-h-16 flex-col justify-between gap-2 rounded bg-zinc-800/60 p-2'>
          <span className='text-[11px] tabular-nums text-zinc-400'>{i + 1}</span>
          <span className={cn("text-sm font-bold", changes ? "text-cyan-300" : "text-zinc-100")}>{bar.chord}</span>
          {bar.note && <Pill note={{ name: bar.note, role: "chord" }} className='h-7 min-w-7 self-start text-xs' />}
        </div>
      );
    })}
  </div>
);

const NECK = { W: 36, H: 22, LEFT: 12, TOP: 22, RIGHT: 12, BOTTOM: 14, R: 10 };

/** A window of the neck, high e on top, with each note labelled by its job. */
const NeckFigure = ({ panel }: { panel: NeckPanel }) => {
  const leftHanded = useIsLeftHanded();
  const count = panel.to - panel.from + 1;
  const width = NECK.LEFT + count * NECK.W + NECK.RIGHT;
  const height = NECK.TOP + 5 * NECK.H + NECK.BOTTOM;
  const fretX = (fret: number) => NECK.LEFT + (fret - panel.from + 0.5) * NECK.W;
  const stringY = (string: number) => NECK.TOP + (string - 1) * NECK.H;

  return (
    <div className='min-w-0 flex-1 space-y-2'>
      {panel.title && <p className='text-center text-xs font-semibold text-zinc-300'>{panel.title}</p>}
      <div className='overflow-x-auto'>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className='mx-auto block h-auto w-full'
          style={{ minWidth: count * 30, maxWidth: count * 52, transform: mirrorStyle(leftHanded) }}
          aria-hidden>
          {Array.from({ length: count + 1 }, (_, i) => {
            const x = NECK.LEFT + i * NECK.W;
            const nut = i === 0 && panel.from === 1;
            return (
              <line key={`f${i}`} x1={x} x2={x} y1={stringY(1)} y2={stringY(6)} className='stroke-zinc-600' strokeWidth={nut ? 4 : 1} />
            );
          })}
          {[1, 2, 3, 4, 5, 6].map((string) => (
            <line
              key={`s${string}`}
              x1={NECK.LEFT}
              x2={width - NECK.RIGHT}
              y1={stringY(string)}
              y2={stringY(string)}
              className='stroke-zinc-500'
              strokeWidth={0.6 + string * 0.25}
            />
          ))}
          {Array.from({ length: count }, (_, i) => {
            const fret = panel.from + i;
            const x = fretX(fret);
            return (
              <text key={`n${fret}`} x={x} y={12} textAnchor='middle' fontSize={10} className='fill-zinc-500' transform={uprightTransform(x, leftHanded)}>
                {fret}
              </text>
            );
          })}
          {panel.dots.map((dot) => {
            const x = fretX(dot.fret);
            const y = stringY(dot.string);
            return (
              <g key={`${dot.string}-${dot.fret}`}>
                <circle cx={x} cy={y} r={NECK.R} className={DOT_FILL[dot.role]} />
                <text
                  x={x}
                  y={y}
                  dy='0.35em'
                  textAnchor='middle'
                  fontSize={dot.label.length > 1 ? 9 : 10}
                  fontWeight={700}
                  className={DOT_TEXT[dot.role]}
                  transform={uprightTransform(x, leftHanded)}>
                  {dot.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

/** One bar per row, cut into its slots; beats 1 and 3, the strong ones, sit on a lighter ground. */
const BeatsFigure = ({ rows, w }: { rows: BeatRow[]; w: Words }) => (
  <div className='space-y-3'>
    <div className='grid grid-cols-[6.5rem_1fr] items-end gap-3'>
      <span />
      <div className='grid grid-cols-4 text-center text-xs font-semibold tabular-nums text-zinc-400'>
        {[1, 2, 3, 4].map((beat) => (
          <span key={beat}>{beat}</span>
        ))}
      </div>
    </div>
    {rows.map((row) => {
      const perBeat = row.slots / 4;
      return (
        <div key={row.label} className='grid grid-cols-[6.5rem_1fr] items-center gap-3'>
          <span className='text-xs font-semibold leading-snug text-zinc-300'>{w(row.label)}</span>
          <div className='grid grid-cols-4 gap-1'>
            {[0, 1, 2, 3].map((beat) => (
              <div
                key={beat}
                className={cn("grid h-11 items-center rounded px-0.5", beat % 2 === 0 ? "bg-zinc-700/50" : "bg-zinc-800/60")}
                style={{ gridTemplateColumns: `repeat(${perBeat}, minmax(0, 1fr))` }}>
                {Array.from({ length: perBeat }, (_, i) => {
                  const note = row.notes.find((candidate) => candidate.at === beat * perBeat + i);
                  if (!note) return <span key={i} />;
                  const role = note.role ?? "scale";
                  return note.label ? (
                    <span
                      key={i}
                      className={cn("mx-auto flex h-7 min-w-0 max-w-full items-center justify-center rounded px-1 text-xs font-bold", PILL[role])}>
                      {note.label}
                    </span>
                  ) : (
                    <span key={i} className={cn("mx-auto h-3 w-3 rounded-full", role === "target" ? "bg-cyan-400" : "bg-zinc-300")} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    })}
  </div>
);

/** Short runs of notes, each with its job under it. */
const LineFigure = ({ groups, w }: { groups: Extract<JamFigure, { kind: "line" }>["groups"]; w: Words }) => (
  <div className='flex flex-wrap justify-center gap-x-8 gap-y-5'>
    {groups.map((group) => (
      <div key={group.label} className='space-y-2'>
        <p className='text-xs font-semibold text-zinc-400'>{w(group.label)}</p>
        <div className='flex gap-1.5'>
          {group.notes.map((note, i) => (
            <div key={i} className='flex flex-col items-center gap-1'>
              <Pill note={note} />
              <span className='h-4 text-[11px] font-medium text-zinc-400'>{note.degree ?? ""}</span>
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

const VOICE = { COL: 120, TOP: 26, ROW: 11, PAD: 22, PILL_W: 46, PILL_H: 36 };

/** Chords in columns, the notes of each voice at their height, joined by the move between them. */
const VoicesFigure = ({ chords, voices, w }: Extract<JamFigure, { kind: "voices" }> & { w: Words }) => {
  const pitches = voices.flatMap((voice) => voice.notes.map(([, pitch]) => pitch));
  const high = Math.max(...pitches);
  const low = Math.min(...pitches);
  const width = chords.length * VOICE.COL;
  const y = (pitch: number) => VOICE.TOP + VOICE.PAD + (high - pitch) * VOICE.ROW;
  const height = y(low) + VOICE.PILL_H / 2 + 12;
  const x = (column: number) => column * VOICE.COL + VOICE.COL / 2;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className='mx-auto block h-auto w-full' style={{ maxWidth: chords.length * 150 }} aria-hidden>
      {chords.map((chord, i) => (
        <text key={chord + i} x={x(i)} y={14} textAnchor='middle' fontSize={13} fontWeight={700} className='fill-zinc-100'>
          {chord}
        </text>
      ))}
      {voices.map((voice, v) =>
        voice.notes.slice(1).map(([, pitch], i) => {
          const from = voice.notes[i][1];
          const x1 = x(i) + VOICE.PILL_W / 2;
          const x2 = x(i + 1) - VOICE.PILL_W / 2;
          const move = voice.moves?.[i];
          return (
            <g key={`l${v}-${i}`}>
              <line x1={x1} y1={y(from)} x2={x2} y2={y(pitch)} className='stroke-cyan-500' strokeWidth={1.5} />
              {move && (
                <text x={(x1 + x2) / 2} y={(y(from) + y(pitch)) / 2 - 7} textAnchor='middle' fontSize={10} className='fill-zinc-400'>
                  {w(move)}
                </text>
              )}
            </g>
          );
        }),
      )}
      {voices.map((voice, v) =>
        voice.notes.map(([name, pitch, degree], i) => (
          <g key={`n${v}-${i}`}>
            <rect
              x={x(i) - VOICE.PILL_W / 2}
              y={y(pitch) - VOICE.PILL_H / 2}
              width={VOICE.PILL_W}
              height={VOICE.PILL_H}
              rx={7}
              className='fill-cyan-400'
            />
            <text
              x={x(i)}
              y={degree ? y(pitch) - 6 : y(pitch)}
              dy='0.35em'
              textAnchor='middle'
              fontSize={13}
              fontWeight={700}
              className='fill-zinc-950'>
              {name}
            </text>
            {degree && (
              <text x={x(i)} y={y(pitch) + 9} dy='0.35em' textAnchor='middle' fontSize={9} fontWeight={600} className='fill-cyan-900'>
                {degree}
              </text>
            )}
          </g>
        )),
      )}
    </svg>
  );
};

/** Scales as rows of notes; the cyan ones are what sets each apart. */
const ScalesFigure = ({ rows, w }: { rows: Extract<JamFigure, { kind: "scales" }>["rows"]; w: Words }) => (
  <div className='space-y-4'>
    {rows.map((row) => (
      <div key={row.label} className='space-y-2'>
        <p className='text-xs font-semibold text-zinc-300'>{w(row.label)}</p>
        <div className='flex flex-wrap gap-1.5'>
          {row.notes.map((name) => (
            <Pill key={name} note={{ name, role: row.highlight.includes(name) ? "target" : "scale" }} />
          ))}
        </div>
      </div>
    ))}
  </div>
);

const SPAN_TONE: Record<SpanSegment["tone"], string> = {
  you: "bg-cyan-500/20 text-cyan-100",
  band: "bg-zinc-700/70 text-zinc-100",
  rest: "bg-zinc-900 text-zinc-400",
};

/** Stretches of bars: who plays, who rests, and how busy it gets. */
const SpansFigure = ({ rows, w }: { rows: SpanSegment[][]; w: Words }) => (
  <div className='space-y-2'>
    {rows.map((row, r) => (
      <div key={r} className='flex gap-1'>
        {row.map((segment, i) => (
          <div
            key={i}
            className={cn("flex min-h-12 min-w-0 flex-col items-center justify-center gap-1.5 rounded px-1.5 py-2", SPAN_TONE[segment.tone])}
            style={{ flexGrow: segment.bars, flexBasis: 0 }}>
            {segment.label && <span className='max-w-full truncate text-xs font-semibold'>{w(segment.label)}</span>}
            {segment.dots !== undefined && (
              <span className='flex flex-wrap justify-center gap-[3px]'>
                {Array.from({ length: segment.dots }, (_, d) => (
                  <span key={d} className='h-1.5 w-1.5 rounded-full bg-cyan-300' />
                ))}
              </span>
            )}
          </div>
        ))}
      </div>
    ))}
  </div>
);

/** The order to work in, one stage after another. */
const FlowFigure = ({ stages, w }: { stages: string[]; w: Words }) => (
  <ol className='grid gap-2 sm:grid-flow-col sm:auto-cols-fr'>
    {stages.map((stage, i) => (
      <li key={stage} className='flex items-start gap-3 rounded-lg bg-zinc-800/60 p-3 sm:flex-col sm:gap-2'>
        <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold tabular-nums text-zinc-100'>
          {i + 1}
        </span>
        <span className='text-sm font-medium leading-snug text-zinc-100'>{w(stage)}</span>
      </li>
    ))}
  </ol>
);

interface JamLessonFigureProps {
  figure: JamFigure;
  /** The lesson's words for the figure's labels; anything else is shown as is. */
  words?: Readonly<Record<string, string>>;
}

export const JamLessonFigure = ({ figure, words = {} }: JamLessonFigureProps) => {
  const w: Words = (key) => words[key] ?? key;

  switch (figure.kind) {
    case "form":
      return <FormFigure {...figure} />;
    case "neck":
      return (
        <div className='flex flex-wrap gap-6'>
          {figure.panels.map((panel, i) => (
            <NeckFigure key={i} panel={{ ...panel, title: panel.title && w(panel.title) }} />
          ))}
        </div>
      );
    case "beats":
      return <BeatsFigure rows={figure.rows} w={w} />;
    case "line":
      return <LineFigure groups={figure.groups} w={w} />;
    case "voices":
      return <VoicesFigure {...figure} w={w} />;
    case "scales":
      return <ScalesFigure rows={figure.rows} w={w} />;
    case "spans":
      return <SpansFigure rows={figure.rows} w={w} />;
    default:
      return <FlowFigure stages={figure.stages} w={w} />;
  }
};
