"use client";

import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "framer-motion";
import type { PointerEvent, ReactNode } from "react";

/** How far the card leans at the very edge, in degrees. */
const MAX_TILT = 7;
const SPRING = { stiffness: 260, damping: 26 };

interface RevealTiltProps {
  children: ReactNode;
  /** Reduced motion: the card stays flat. */
  disabled?: boolean;
}

/**
 * The pulled card leaning after the pointer, with a soft glare that follows it —
 * a card held in the hand. A mouse leans it on hover; a finger leans it while
 * dragging sideways (`pan-y` leaves vertical drags to the page's scroll) and it
 * settles back when the finger lifts.
 */
export const RevealTilt = ({ children, disabled = false }: RevealTiltProps) => {
  const rotateX = useSpring(0, SPRING);
  const rotateY = useSpring(0, SPRING);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(30);
  const glareOpacity = useSpring(0, SPRING);
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.16), transparent 46%)`;

  if (disabled) return <div className='relative'>{children}</div>;

  const lean = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    rotateY.set((x - 0.5) * 2 * MAX_TILT);
    rotateX.set((0.5 - y) * 2 * MAX_TILT);
    glareX.set(x * 100);
    glareY.set(y * 100);
    glareOpacity.set(1);
  };

  const settle = () => {
    rotateX.set(0);
    rotateY.set(0);
    glareOpacity.set(0);
  };

  return (
    <div
      className='relative [perspective:900px] [touch-action:pan-y]'
      onPointerMove={lean}
      onPointerLeave={settle}
      onPointerCancel={settle}
      onPointerUp={(event) => {
        if (event.pointerType !== "mouse") settle();
      }}>
      <motion.div className='relative' style={{ rotateX, rotateY }}>
        {children}
        <motion.div
          aria-hidden
          className='pointer-events-none absolute inset-0 z-30 rounded-[10px]'
          style={{ background: glare, opacity: glareOpacity }}
        />
      </motion.div>
    </div>
  );
};
