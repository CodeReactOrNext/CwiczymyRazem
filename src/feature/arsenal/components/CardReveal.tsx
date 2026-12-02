"use client";

import { motion } from "framer-motion";
import { EASE } from "lib/motion/motion";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";

import type { CardRevealTimeline } from "../utils/cardRevealTimeline";

/**
 * An item card inside this provider shows its parts one after another instead
 * of all at once — the case opening's reward screen. Everywhere else (the
 * Collection, the market, the Workshop) there is no provider and the card is
 * drawn whole, as before. A null value is the same as no provider: that is how
 * a skipped reveal snaps every part to its end state.
 */
const CardRevealContext = createContext<CardRevealTimeline | null>(null);

export const CardRevealProvider = CardRevealContext.Provider;

export const useCardReveal = () => useContext(CardRevealContext);

interface RevealRowProps {
  /** Seconds from the start of the reveal; null draws the row as it is. */
  at: number | null;
  className?: string;
  children: ReactNode;
}

/** One line of a card (a mod, a trait) sliding in at its moment. */
export const RevealRow = ({ at, className, children }: RevealRowProps) =>
  at == null ? (
    <div className={className}>{children}</div>
  ) : (
    <motion.div
      className={className}
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: at, duration: 0.32, ease: EASE.out }}>
      {children}
    </motion.div>
  );
