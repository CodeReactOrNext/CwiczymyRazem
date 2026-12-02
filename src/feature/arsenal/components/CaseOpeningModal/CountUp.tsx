"use client";

import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect } from "react";

interface CountUpProps {
  to: number;
  from?: number;
  /** Seconds the count takes. */
  duration?: number;
  /** Seconds before it starts. */
  delay?: number;
  /** How a value on the way is written. Whole numbers when absent. */
  format?: (value: number) => string;
  className?: string;
}

/**
 * A number that rolls from `from` to `to` — whole, unless `format` says otherwise.
 *
 * Driven by a motion value rather than state, so a count that takes a second does
 * not re-render its parent sixty times: the text node is updated directly.
 */
export const CountUp = ({
  to,
  from = 0,
  duration = 0.9,
  delay = 0,
  format,
  className,
}: CountUpProps) => {
  const value = useMotionValue(from);
  const rounded = useTransform(value, (v) => (format ? format(v) : String(Math.round(v))));

  useEffect(() => {
    const controls = animate(value, to, { duration, delay, ease: "easeOut" });
    return () => controls.stop();
  }, [value, to, duration, delay]);

  return (
    <motion.span className={className} aria-hidden>
      {rounded}
    </motion.span>
  );
};
