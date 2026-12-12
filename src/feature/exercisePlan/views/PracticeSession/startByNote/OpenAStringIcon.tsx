import { cn } from "assets/lib/utils";
import { motion, useReducedMotion } from "framer-motion";

import type { StartNotePhase } from "./startByNoteStore";

interface OpenAStringIconProps {
  phase?: StartNotePhase;
  /** Rings around the 0 while it waits for the string. */
  isWaiting?: boolean;
  className?: string;
}

const RING_STYLE = { transformBox: "fill-box", transformOrigin: "center" } as const;

/**
 * "Play the open A string" as a tab reads it: the string's name in a dot, then
 * a 0 on its line. Green while the string is heard.
 */
export const OpenAStringIcon = ({ phase = "idle", isWaiting = false, className }: OpenAStringIconProps) => {
  const isLit = phase !== "idle";
  const reduceMotion = useReducedMotion();
  const ink = isLit ? "fill-emerald-400" : "fill-zinc-50";

  return (
    <svg viewBox='0 0 40 24' aria-hidden className={cn("h-6 w-10 shrink-0", className)}>
      {/* The string, broken where the 0 sits on it. */}
      <g className={cn("transition-colors duration-fast", isLit ? "stroke-emerald-400" : "stroke-zinc-500")} strokeWidth={2}>
        <line x1={14} y1={12} x2={20.5} y2={12} />
        <line x1={33.5} y1={12} x2={40} y2={12} />
      </g>
      <circle
        cx={7.5}
        cy={12}
        r={7}
        className={cn("transition-colors duration-fast", isLit ? "fill-emerald-500" : "fill-zinc-50")}
      />
      <text
        x={7.5}
        y={15.6}
        textAnchor='middle'
        fontSize={10}
        fontWeight={800}
        className={isLit ? "fill-emerald-950" : "fill-zinc-950"}>
        A
      </text>
      {!reduceMotion && (isWaiting || phase === "hearing") && (
        <motion.circle
          key={phase === "hearing" ? "hum" : "pulse"}
          cx={27}
          cy={12}
          r={9}
          fill='none'
          strokeWidth={1.4}
          className={isLit ? "stroke-emerald-400" : "stroke-zinc-50"}
          style={RING_STYLE}
          initial={{ scale: 0.85, opacity: 0 }}
          animate={
            phase === "hearing"
              ? { scale: [1, 1.12, 1], opacity: 0.9 }
              : { scale: [0.85, 1.3], opacity: [0.7, 0] }
          }
          transition={
            phase === "hearing"
              ? { duration: 0.45, repeat: Infinity, ease: "easeInOut" }
              : { duration: 1.6, repeat: Infinity, ease: "easeOut" }
          }
        />
      )}
      <text
        x={27}
        y={17}
        textAnchor='middle'
        fontSize={14}
        fontWeight={800}
        className={cn("font-mono transition-colors duration-fast", ink)}>
        0
      </text>
    </svg>
  );
};
