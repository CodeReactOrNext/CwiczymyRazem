import { buttonVariants } from 'assets/components/ui/button';
import { cn } from 'assets/lib/utils';
import { BackLink } from 'components/BackLink/BackLink';
import { pageTitleClass } from 'components/PageTitle/PageTitle';
import { SegmentedControl } from 'components/SegmentedControl/SegmentedControl';
import {
  findNextNode,
  findNextScale,
  PATTERN_ORDER,
  SCALE_PREFIX,
} from 'feature/scaleTree/data/nextNode';
import {
  findBlocker,
  isGateNode,
  nodeName,
  prerequisiteName,
} from 'feature/scaleTree/data/nodeNaming';
import { SCALE_TREE_KEYS, transposeFret } from 'feature/scaleTree/data/scaleTreeKeys';
import { SCALE_TREE_POSITIONS, usesBoxNames } from 'feature/scaleTree/data/scaleTreeNodes';
import { motion } from 'framer-motion';
import { useTranslation } from 'hooks/useTranslation';
import { Menu, Play } from 'lucide-react';
import { useEffect, useMemo,useRef, useState } from 'react';

import { BoxRewardBlock } from './BoxRewardBlock';
import { ScaleTreeGridNode } from './ScaleTreeGridNode';

interface ScaleTreeGridProps {
  scaleType: string;
  /** Key the tree is played in — the shapes are the same, the frets move. */
  rootNote: string;
  onSelectRootNote: (rootNote: string) => void;
  rfNodes: any[];
  rfEdges: any[];
  selectedNodeId: string | null;
  onNodeClick: (nodeId: string) => void;
  /** Opens a node in another tree — where a finished tree's Continue leads. */
  onOpenNode: (nodeId: string, scaleType: string) => void;
  /** Back to the practice hub — the key above the title. */
  onBack: () => void;
  /** Opens the scale list, which has no room beside the board on a phone. */
  onOpenSelector: () => void;
}

// Column widths shared by the header, the gate row and every box row, so the
// gate sits over the first column and each name sits over its shapes.
const LABEL_COL = 'w-10 flex-shrink-0 sm:w-20';
const REWARD_COL = 'w-[64px] flex-shrink-0 sm:w-[92px]';
const SPINE_SLOT = 'w-[62px] sm:w-[82px]';
const SUB_SLOT = 'w-[52px] sm:w-[68px]';

const KEY_OPTIONS = SCALE_TREE_KEYS.map((key) => ({ value: key, label: key }));

const FAMILY_COLORS = {
  pentatonic: '#fbbf24',
  diatonic: '#22d3ee',
  mode: '#a78bfa',
};

// Same accents as the connection lines, but as palette classes for the chrome.
const FAMILY_TEXT: Record<string, string> = {
  pentatonic: 'text-amber-400',
  diatonic: 'text-cyan-400',
  mode: 'text-violet-400',
};

const FAMILY_BAR: Record<string, string> = {
  pentatonic: 'bg-amber-400',
  diatonic: 'bg-cyan-400',
  mode: 'bg-violet-400',
};

export function ScaleTreeGrid({
  scaleType,
  rootNote,
  onSelectRootNote,
  rfNodes,
  rfEdges,
  selectedNodeId,
  onNodeClick,
  onOpenNode,
  onBack,
  onOpenSelector,
}: ScaleTreeGridProps) {
  const { t } = useTranslation('scale_tree');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<Record<string, { x: number; y: number }>>({});
  const [scrollHeight, setScrollHeight] = useState(0);

  const scaleNodes = useMemo(() => {
    return rfNodes.filter((n) => n.data?.scaleType === scaleType);
  }, [rfNodes, scaleType]);

  const gateNode = useMemo(() => {
    return scaleNodes.find((n) => n.id.includes('single_string'));
  }, [scaleNodes]);

  const positions = useMemo(() => {
    return SCALE_TREE_POSITIONS[scaleType] ?? [];
  }, [scaleType]);

  const family = scaleNodes[0]?.data?.scaleFamily || 'diatonic';
  const showBoxNames = usesBoxNames(family);
  const accentColor = FAMILY_COLORS[family as keyof typeof FAMILY_COLORS] || FAMILY_COLORS.diatonic;
  const accentText = FAMILY_TEXT[family] || FAMILY_TEXT.diatonic;

  const completedCount = useMemo(
    () => scaleNodes.filter((n) => n.data?.status === 'completed').length,
    [scaleNodes]
  );

  const percent = scaleNodes.length > 0 ? (completedCount / scaleNodes.length) * 100 : 0;

  const getPositionNodes = (pos: number) => {
    const prefix = SCALE_PREFIX[scaleType] || scaleType;
    const list: any[] = [];
    PATTERN_ORDER.forEach((pat) => {
      const id = `${prefix}_pos${pos}_${pat}`;
      const found = scaleNodes.find((n) => n.id === id);
      if (found) list.push(found);
    });

    // The row's reward is `BoxRewardBlock`, not a node: the retired React Flow
    // tree carried one as an eighth polygon on the end of the row, and it read
    // as an eighth exercise.
    return list;
  };

  const lookupNode = (id: string) => rfNodes.find((n) => n.id === id)?.data;
  const namingOpts = { rootNote, scaleType };

  // What the tooltip says: the pattern, then what opens it, its exam tempo, or
  // that it is passed. The pattern alone in the title — the row says the box.
  const nodeHint = (node: any) => {
    const data = node.data ?? {};
    const req = data.requiredExercises?.[0];
    const title = isGateNode(node.id)
      ? t('node.single_string')
      : t(`patterns.${req?.patternType}`, req?.patternType);
    const status = data.status ?? 'locked';

    if (status === 'locked') {
      const blocker = findBlocker(data, lookupNode);
      if (!blocker) return { title };
      const name = prerequisiteName(t, data, blocker, namingOpts);
      return { title, detail: t('tooltip.unlock', { name }) };
    }
    if (status === 'completed') {
      const record = data.record?.bpm;
      return {
        title,
        detail: record ? t('tooltip.passed_record', { bpm: record }) : t('tooltip.passed'),
      };
    }
    return req ? { title, detail: t('tooltip.exam', { bpm: req.requiredBpm }) } : { title };
  };

  // The first node the player can take next, read like the board: the gate,
  // then box by box, left to right. It carries the Start tag on the board.
  const nextNode = findNextNode(scaleType, scaleNodes);
  const startLabel = (node: any) => (node.id === nextNode?.id ? t('node.start') : undefined);

  // A finished tree keeps its Continue: it leads on to the first other scale
  // with something to play, and opens that node there.
  const treeDone = scaleNodes.length > 0 && completedCount === scaleNodes.length;
  const nextScale = !nextNode && treeDone ? findNextScale(scaleType, rfNodes) : undefined;
  const continueTo = nextNode
    ? {
        open: () => onNodeClick(nextNode.id),
        name: nodeName(t, nextNode.data, { ...namingOpts, short: true }),
      }
    : nextScale
      ? {
          open: () => onOpenNode(nextScale.node.id, nextScale.scaleType),
          name: t(`scales.${nextScale.scaleType}`, nextScale.scaleType),
        }
      : null;

  const updateCoordinates = () => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const rect = scrollContainer.getBoundingClientRect();
    const scrollLeft = scrollContainer.scrollLeft;
    const scrollTop = scrollContainer.scrollTop;
    const newCoords: Record<string, { x: number; y: number }> = {};

    scaleNodes.forEach((node) => {
      const el = document.getElementById(`node-slot-${node.id}`);
      if (el) {
        const elRect = el.getBoundingClientRect();
        newCoords[node.id] = {
          x: elRect.left - rect.left + scrollLeft + elRect.width / 2,
          y: elRect.top - rect.top + scrollTop + elRect.height / 2,
        };
      }
    });

    setCoords(newCoords);
    setScrollHeight(scrollContainer.scrollHeight);
  };

  useEffect(() => {
    updateCoordinates();
    window.addEventListener('resize', updateCoordinates);

    const timer = setTimeout(updateCoordinates, 250);

    return () => {
      window.removeEventListener('resize', updateCoordinates);
      clearTimeout(timer);
    };
  }, [scaleNodes, scaleType]);

  const connectionLines = useMemo(() => {
    const lines: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      isActive: boolean;
    }> = [];

    rfEdges.forEach((edge) => {
      const sourceCoord = coords[edge.source];
      const targetCoord = coords[edge.target];

      if (sourceCoord && targetCoord) {
        const sourceNode = scaleNodes.find((n) => n.id === edge.source);
        const targetNode = scaleNodes.find((n) => n.id === edge.target);

        if (sourceNode && targetNode) {
          const isActive =
            sourceNode.data?.status === 'completed' &&
            targetNode.data?.status !== 'locked';

          lines.push({
            id: edge.id,
            x1: sourceCoord.x,
            y1: sourceCoord.y,
            x2: targetCoord.x,
            y2: targetCoord.y,
            isActive,
          });
        }
      }
    });

    return lines;
  }, [coords, rfEdges, scaleNodes]);

  return (
    <div className="relative flex h-full flex-1 select-none flex-col overflow-hidden bg-zinc-950 p-3 sm:p-6">
      <div className="mb-4 flex flex-col sm:mb-6">
        {/* Back sits with the title it leaves, not alone in the far corner;
            on a phone the scale list opens from the same row. */}
        <div className="mb-4 flex items-center gap-2">
          <BackLink label={t('view.practice')} onClick={onBack} />
          <button
            type="button"
            onClick={onOpenSelector}
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-9 md:hidden')}
          >
            <Menu />
            {t('view.scales')}
          </button>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className={pageTitleClass}>
              {t('grid.title', {
                root: rootNote,
                scale: t(`scales.${scaleType}`, scaleType),
              })}
            </h1>
            {/* The tree as one thick bar, the same one the session summary
                uses, with the count beside it. */}
            {scaleNodes.length > 0 && (
              <div className="mt-2 flex items-center gap-3">
                <div
                  role="progressbar"
                  aria-label={t('grid.progress')}
                  aria-valuemin={0}
                  aria-valuemax={scaleNodes.length}
                  aria-valuenow={completedCount}
                  className="relative h-3 w-56 overflow-hidden rounded-full bg-zinc-800 sm:w-72"
                >
                  <div
                    className={cn(
                      'absolute inset-y-0 left-0 rounded-full transition-[width] duration-slow ease-out',
                      FAMILY_BAR[family] || FAMILY_BAR.diatonic
                    )}
                    style={{ width: `${percent}%` }}
                  />
                  {completedCount > 0 && (
                    <div
                      aria-hidden
                      className="light-hide absolute left-1.5 top-[3px] h-[3px] rounded-full bg-white/30"
                      style={{ width: `calc(${percent}% - 12px)` }}
                    />
                  )}
                </div>
                <span className="text-sm font-semibold tabular-nums text-zinc-500">
                  <span className={accentText}>{completedCount}</span>/{scaleNodes.length}
                </span>
              </div>
            )}
          </div>

          {/* Straight to the node the player can take next — its sheet, not
              the exercise, so they still see what they are about to play. */}
          {continueTo && (
            <button
              type="button"
              onClick={continueTo.open}
              className={cn(buttonVariants({ size: 'lg' }), 'max-w-full')}
            >
              <Play fill="currentColor" />
              {t('grid.continue')}
              <span className="truncate font-medium opacity-60">· {continueTo.name}</span>
            </button>
          )}
        </div>

        {/* Key picker — the tree itself never changes, only the fret its shapes
            sit on and the notes under your fingers. A view switch, so it is
            the app's one segmented control. */}
        <div className="mt-3 flex min-w-0 items-center gap-3">
          <span className="hidden shrink-0 text-xs font-semibold text-zinc-400 sm:block">
            {t('grid.key')}
          </span>
          <SegmentedControl
            label={t('grid.key')}
            options={KEY_OPTIONS}
            selected={[rootNote]}
            onSelect={onSelectRootNote}
          />
        </div>
      </div>

      {/* Starts at the title's edge rather than in the middle of a wide screen. */}
      <div
        ref={scrollContainerRef}
        className="force-dark scale-board relative flex min-h-0 w-full flex-1 flex-col items-start justify-start overflow-auto rounded-lg bg-[#0e0e11]/30 p-3 sm:p-6 [&::-webkit-scrollbar-thumb]:bg-zinc-800 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar]:w-1.5"
        onScroll={updateCoordinates}
      >
        <svg
          className="pointer-events-none absolute left-0 top-0 z-0"
          style={{
            width: '100%',
            height: scrollHeight || '100%',
          }}
        >
          {connectionLines.map((line) => (
            <motion.line
              key={line.id}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke={line.isActive ? accentColor : '#27272a'}
              strokeOpacity={line.isActive ? 0.6 : 1}
              strokeWidth={line.isActive ? 2 : 1.5}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
            />
          ))}
        </svg>

        <div className="relative z-10 flex w-full min-w-[640px] max-w-5xl flex-col gap-3 sm:min-w-0 sm:gap-6">
          {/* Every row runs the same patterns in the same order, so they are
              named once here instead of under each node. Same widths and
              padding as the rows below, so each name sits over its column;
              a name wider than its shape spills evenly to both sides. */}
          {positions.length > 0 && (
            <div className="flex w-full items-end gap-2 sm:gap-6">
              <div className={LABEL_COL} />
              <div className="flex flex-1 items-end justify-between gap-1 px-1.5 sm:gap-2 sm:px-3">
                {getPositionNodes(positions[0]).map((node) => {
                  const pattern = node.data?.requiredExercises?.[0]?.patternType;
                  return (
                    <span
                      key={node.id}
                      className={cn(
                        'flex flex-shrink-0 justify-center whitespace-nowrap text-xs font-medium text-zinc-400',
                        node.id.endsWith('_asc') ? SPINE_SLOT : SUB_SLOT
                      )}
                    >
                      {pattern ? t(`patterns_short.${pattern}`, pattern) : null}
                    </span>
                  );
                })}
              </div>
              <div className={REWARD_COL} />
            </div>
          )}

          {/* The gate is the first stop of the first column: a row of its own,
              straight above Box 1, so its line drops down the spine instead of
              cutting across the column names. While it carries the Start tag
              it steps down, so the tag clears the name of the column above. */}
          {gateNode && (
            <div
              className={cn(
                'flex w-full items-center gap-2 sm:gap-6',
                gateNode.id === nextNode?.id && 'pt-5'
              )}
            >
              <div className={cn(LABEL_COL, 'text-right')}>
                <span className="block text-xs font-semibold text-zinc-300">
                  {t('node.single_string')}
                </span>
              </div>
              <div className="flex flex-1 items-center p-1.5 sm:p-3">
                <div
                  id={`node-slot-${gateNode.id}`}
                  className={cn('flex flex-shrink-0 justify-center', SPINE_SLOT)}
                >
                  <ScaleTreeGridNode
                    node={gateNode}
                    rootNote={rootNote}
                    status={gateNode.data?.status || 'locked'}
                    isSelected={gateNode.id === selectedNodeId}
                    hint={nodeHint(gateNode)}
                    startLabel={startLabel(gateNode)}
                    onClick={() => onNodeClick(gateNode.id)}
                    onMouseEnter={() => {}}
                    onMouseLeave={() => {}}
                  />
                </div>
              </div>
              <div className={REWARD_COL} />
            </div>
          )}

          {positions.map((pos, idx) => {
            const posNodes = getPositionNodes(pos);
            // Node IDs stay keyed to the C fret; only the label follows the key.
            const fret = transposeFret(pos, rootNote);
            const rowDone = posNodes.filter(
              (n) => n.data?.status === 'completed'
            ).length;

            return (
              <div key={pos} className="flex w-full items-center gap-2 sm:gap-6">
                {/* Pentatonic rows carry the box names players already know,
                    with the fret underneath. Diatonic scales and modes have no
                    box convention, so the fret is the name. */}
                <div className={cn(LABEL_COL, 'text-right')}>
                  <span className="block text-xs font-semibold tabular-nums text-zinc-300">
                    {showBoxNames
                      ? t('shape.box', { n: idx + 1 })
                      : t('shape.fret', { n: fret })}
                  </span>
                  {showBoxNames && (
                    <span className="mt-0.5 hidden text-[11px] tabular-nums text-zinc-500 sm:block">
                      {t('shape.fret_lc', { n: fret })}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 items-center justify-between gap-1 p-1.5 sm:gap-2 sm:p-3">
                  {posNodes.map((node) => (
                    <div key={node.id} id={`node-slot-${node.id}`} className="flex-shrink-0">
                      <ScaleTreeGridNode
                        node={node}
                        rootNote={rootNote}
                        status={node.data?.status || 'locked'}
                        isSelected={node.id === selectedNodeId}
                        hint={nodeHint(node)}
                        startLabel={startLabel(node)}
                        onClick={() => onNodeClick(node.id)}
                        onMouseEnter={() => {}}
                        onMouseLeave={() => {}}
                      />
                    </div>
                  ))}
                </div>

                {/* Outside the shapes' panel, not inside it: what closes the
                    row should not look like one more thing in it. */}
                <BoxRewardBlock
                  scaleType={scaleType}
                  position={pos}
                  done={rowDone}
                  total={posNodes.length}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
