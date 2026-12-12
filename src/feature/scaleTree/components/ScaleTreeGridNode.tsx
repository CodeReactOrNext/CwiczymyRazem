import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from 'assets/components/ui/tooltip';
import { cn } from 'assets/lib/utils';
import { StartTag } from 'components/RoadPath/StartTag';
import { motion } from 'framer-motion';
import { useTranslation } from 'hooks/useTranslation';
import { Music4, Trophy } from 'lucide-react';

import { BASE_ROOT_NOTE, transposeFret } from '../data/scaleTreeKeys';
import type { NodeStatus, RequiredExercise } from '../types/scaleTree.types';

/** What the hover tooltip says about a node: its name, and where it stands. */
export interface ScaleNodeHint {
  title: string;
  detail?: string;
}

interface ScaleTreeGridNodeProps {
  node: any;
  /** Key the tree is played in — moves the fret a shape is named after. */
  rootNote?: string;
  status: NodeStatus;
  isSelected: boolean;
  /** Shown on hover, so a node far from the column names still says what it is. */
  hint?: ScaleNodeHint;
  /** The bobbing tag over the node Continue opens, as on the Journey road. */
  startLabel?: string;
  onClick: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

const FAMILY_COLORS = {
  pentatonic: { accent: '#fbbf24', border: 'border-amber-500/30' },
  diatonic: { accent: '#22d3ee', border: 'border-cyan-500/30' },
  mode: { accent: '#a78bfa', border: 'border-violet-500/30' },
};

// Keyed by pentatonic box number (1–5), not by fret — the spine node shows
// which shape you're on, matching the "Box N" row labels.
const ROMAN_NUMERALS: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
};

const SCALE_GEOMETRY: Record<string, { sides: number; rotation: number }> = {
  minor_pentatonic: { sides: 5, rotation: 0 },
  major_pentatonic: { sides: 5, rotation: 36 },
  minor: { sides: 7, rotation: 0 },
  major: { sides: 7, rotation: 25.71 },
  dorian: { sides: 6, rotation: 0 },
  phrygian: { sides: 6, rotation: 30 },
  mixolydian: { sides: 8, rotation: 0 },
  lydian: { sides: 8, rotation: 22.5 },
  locrian: { sides: 3, rotation: 0 },
};

// The board is `force-dark`, so these stay hex: a done node's glyph cut out of
// its face, and the two greys a locked node is drawn in.
const DONE_INK = '#18181b';
const NEXT_FACE = '#18181b';
const LOCKED_FACE = '#141417';
const LOCKED_GLYPH = '#3f3f46';
const LOCKED_LABEL = '#52525b';

// Mixes a hex accent toward black (positive ratio) or white (negative) — used
// for the extruded lip under a node, the same trick the learning path uses: a
// face sitting on a darker lip.
function shade(hex: string, ratio: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (channel: number) =>
    Math.round(
      ratio >= 0 ? channel * (1 - ratio) : channel + (255 - channel) * -ratio
    );
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

function regularPolygon(sides: number, rotationDeg: number, cx = 50, cy = 50, radius = 48): string {
  const rotationRad = (rotationDeg * Math.PI) / 180;
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotationRad + (i * 2 * Math.PI) / sides - Math.PI / 2;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

interface ScaleNodeFaceProps {
  id: string;
  scaleType?: string;
  scaleFamily?: string;
  requiredExercises?: RequiredExercise[];
  status: NodeStatus;
  rootNote?: string;
  isSelected?: boolean;
  isReward?: boolean;
  isClaimed?: boolean;
  /** `badge` is the small copy in the node's sheet, beside its title. */
  size?: 'board' | 'badge';
}

/**
 * The drawing of a node — its shape, lip and glyph — without the button around
 * it, so the node's sheet can show the very node it was opened from. Fills a
 * `relative` box sized by the caller.
 *
 * Three looks a player tells apart at a glance: done is a solid block of the
 * family's colour, next is a dark face ringed in it, locked is a flat shadow
 * with its glyph barely there.
 */
export function ScaleNodeFace({
  id,
  scaleType,
  scaleFamily,
  requiredExercises,
  status,
  rootNote = BASE_ROOT_NOTE,
  isSelected = false,
  isReward = false,
  isClaimed = false,
  size = 'board',
}: ScaleNodeFaceProps) {
  const isSingleString = id.includes('single_string');
  const colors =
    FAMILY_COLORS[(scaleFamily || 'diatonic') as keyof typeof FAMILY_COLORS] ||
    FAMILY_COLORS.diatonic;
  const isLocked = status === 'locked';
  const isDone = status === 'completed';
  const isNext = !isLocked && !isDone;
  const isSubnode = id.includes('_pos') && !id.endsWith('_asc');
  const isBadge = size === 'badge';

  // What the glyph, numeral or icon is drawn in.
  const ink = isDone ? DONE_INK : isLocked ? LOCKED_GLYPH : colors.accent;
  // Numerals and the gate's icon name a whole row, so they stay legible locked.
  const labelInk = isLocked ? LOCKED_LABEL : ink;

  // Thickness of the extruded lip, in viewBox units (~4% of the node).
  const depth = isSubnode ? 4 : 5;

  const points = isSingleString
    ? '50,2 98,50 50,98 2,50'
    : (() => {
        const geom = (scaleType && SCALE_GEOMETRY[scaleType]) || { sides: 6, rotation: 0 };
        return regularPolygon(geom.sides, geom.rotation);
      })();

  const req = requiredExercises?.[0];
  const patternType = req?.patternType;

  // One glyph per node: the pattern's contour. A locked node keeps it, dimmed,
  // so the board shows what is coming without a padlock on every shape.
  const getIconContent = () => {
    if (isReward) {
      return (
        <Trophy
          className={`h-8 w-8 ${isClaimed ? 'text-emerald-400' : isLocked ? 'text-zinc-600' : 'text-amber-400'}`}
          strokeWidth={2.2}
        />
      );
    }

    if (isSingleString) {
      return (
        <Music4
          className={isBadge ? 'h-5 w-5' : 'h-6 w-6 sm:h-8 sm:w-8'}
          style={{ color: labelInk }}
          strokeWidth={2.2}
        />
      );
    }

    if (isSubnode && patternType) {
      const renderDots = (pts: Array<[number, number]>) =>
        pts.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={5.5} fill={ink} stroke='none' />
        ));

      return (
        <svg
          viewBox='0 0 100 100'
          className={cn(
            'z-10 pointer-events-none',
            isBadge ? 'h-7 w-7' : 'h-8 w-8 sm:h-10 sm:w-10'
          )}
          stroke={ink}
          strokeWidth='2.5'
          strokeLinecap='round'
          strokeLinejoin='round'
          fill='none'
        >
          {patternType === 'descending' && (
            <>
              <polyline points='20,30 40,47 60,64 80,81' />
              {renderDots([[20, 30], [40, 47], [60, 64], [80, 81]])}
            </>
          )}
          {patternType === 'ascending_descending' && (
            <>
              <polyline points='15,75 32,55 50,35 68,55 85,75' />
              {renderDots([[15, 75], [32, 55], [50, 35], [68, 55], [85, 75]])}
            </>
          )}
          {patternType === 'intervals_thirds' && (
            <>
              <path d='M 20 65 Q 35 25 50 65' />
              <path d='M 50 65 Q 65 25 80 65' />
              {renderDots([[20, 65], [50, 65], [80, 65]])}
            </>
          )}
          {patternType === 'intervals_fourths' && (
            <>
              <path d='M 18 70 Q 50 10 82 70' />
              {renderDots([[18, 70], [82, 70]])}
            </>
          )}
          {patternType === 'sequence_3_notes' && (
            <g>
              {renderDots([
                [18, 70], [32, 58], [46, 46],
                [54, 60], [68, 48], [82, 36],
              ])}
              <line x1='46' y1='46' x2='54' y2='60' strokeDasharray='3 3' strokeWidth='2' />
            </g>
          )}
          {patternType === 'sequence_4_notes' && (
            <g>
              {renderDots([
                [12, 75], [24, 65], [36, 55], [48, 45],
                [54, 60], [66, 50], [78, 40], [90, 30],
              ])}
              <line x1='48' y1='45' x2='54' y2='60' strokeDasharray='3 3' strokeWidth='2' />
            </g>
          )}
        </svg>
      );
    }

    // Pentatonic spine nodes show their box as a numeral; scales without a box
    // convention show the fret the shape starts on instead.
    const numeral =
      req?.boxNumber != null
        ? ROMAN_NUMERALS[req.boxNumber] ?? '?'
        : req?.position != null
          ? String(transposeFret(req.position, rootNote))
          : '?';
    return (
      <div className='z-10 flex flex-col items-center justify-center gap-[2px] pointer-events-none select-none'>
        <span
          className={cn(
            'font-black leading-none tracking-tighter tabular-nums',
            isBadge ? 'text-base' : 'text-lg sm:text-[22px]'
          )}
          style={{ color: labelInk }}
        >
          {numeral}
        </span>
      </div>
    );
  };

  return (
    <>
      <svg
        viewBox='0 0 100 100'
        className='absolute inset-0 h-full w-full'
        style={{ overflow: 'visible' }}
        aria-hidden
      >
        {/* Locked nodes lie flat: no lip, nothing to press yet. */}
        {!isLocked && (
          <polygon
            points={points}
            transform={`translate(0 ${depth})`}
            fill={shade(colors.accent, isDone ? 0.5 : 0.74)}
            stroke='none'
          />
        )}
        <polygon
          points={points}
          className='transition-colors duration-base'
          fill={isDone ? colors.accent : isLocked ? LOCKED_FACE : NEXT_FACE}
          stroke={isSelected && !isLocked ? '#fafafa' : isNext ? colors.accent : 'none'}
          strokeWidth={isSelected && !isLocked ? 3 : isNext ? 3.5 : 0}
          strokeLinejoin='round'
        />
      </svg>

      <div className='relative z-10 flex items-center justify-center'>
        {getIconContent()}
      </div>
    </>
  );
}

export function ScaleTreeGridNode({
  node,
  rootNote = BASE_ROOT_NOTE,
  status,
  isSelected,
  hint,
  startLabel,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: ScaleTreeGridNodeProps) {
  const { t } = useTranslation('scale_tree');
  const isReward = node.type === 'rewardNode';
  const isLocked = status === 'locked';
  const isSubnode = node.id.includes('_pos') && !node.id.endsWith('_asc');

  // Personal best above the exam tempo, kept per shape (shared across keys).
  const recordBpm = node.data?.record?.bpm as number | undefined;

  const body = (
    <div
      className='group relative flex cursor-pointer select-none flex-col items-center'
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* Smaller and lower on a phone, where the rows sit closer together. */}
      {startLabel && (
        <StartTag
          label={startLabel}
          className='-top-7 px-2.5 py-1 text-[11px] sm:-top-10 sm:px-3 sm:py-1.5 sm:text-xs'
        />
      )}
      <motion.div
        whileHover={isLocked ? {} : { y: -3 }}
        // Pressing pushes the face down onto its lip, like the learning path nodes
        whileTap={isLocked ? {} : { y: 2, scale: 0.97 }}
        className={`relative flex items-center justify-center animate-fade-in ${
          isSubnode
            ? 'h-[52px] w-[52px] sm:h-[68px] sm:w-[68px]'
            : 'h-[62px] w-[62px] sm:h-[82px] sm:w-[82px]'
        }`}
      >
        <ScaleNodeFace
          id={node.id}
          scaleType={node.data?.scaleType}
          scaleFamily={node.data?.scaleFamily}
          requiredExercises={node.data?.requiredExercises}
          status={status}
          rootNote={rootNote}
          isSelected={isSelected}
          isReward={isReward}
          isClaimed={Boolean(node.data?.claimed)}
        />
      </motion.div>

      {/* The record sits under the shape, out of the layout, so the row's
          lines still meet every node at its centre. */}
      {recordBpm && !isLocked && !isReward && (
        <span className='pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold leading-none tabular-nums text-zinc-300'>
          {t('node.record_short', { bpm: recordBpm })}
        </span>
      )}

      {isReward && (
        <span
          className={`mt-2.5 text-center text-[11px] font-medium transition-colors ${
            isLocked ? 'text-zinc-600' : 'text-zinc-400 group-hover:text-zinc-200'
          }`}
        >
          {t('node.reward')}
        </span>
      )}
    </div>
  );

  if (!hint) return body;

  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>{body}</TooltipTrigger>
      <TooltipContent
        side='top'
        sideOffset={10}
        className='tooltip-ink z-[100] flex translate-y-0 flex-col gap-0.5 px-3 py-2'
      >
        <span className='text-[13px] font-bold'>{hint.title}</span>
        {hint.detail && (
          <span className='text-xs font-medium text-black/60'>{hint.detail}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
