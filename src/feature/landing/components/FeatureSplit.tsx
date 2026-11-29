"use client";

import { cn } from "assets/lib/utils";
import {
  CORRIDOR_DOODLES_TILE,
  CORRIDOR_WASH,
} from "components/CorridorBackdrop/corridorWash";
import { Reveal } from "feature/landing/components/Reveal";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import Image from "next/image";
import { type ReactNode, useRef } from "react";

const FADE_IN =
  "radial-gradient(ellipse at 50% 40%, black 0%, transparent 80%)";

interface FeatureSplitProps {
  /** Which half of the screen the wall with the screenshot takes on desktop. */
  wall: "left" | "right";
  screen: { src: string; alt: string; width: number; height: number };
  /**
   * Lets the screenshot run past the screen edge (right wall only), so the
   * interface is shown larger than the half it stands in.
   */
  bleed?: boolean;
  /** Extra classes for the screenshot frame, e.g. an `aspect-*` crop. */
  screenClassName?: string;
  children: ReactNode;
}

/**
 * A landing feature section in the same build as the sign-up block
 * (`MidCTASection`): copy on one half, and on the other the practice wall,
 * running to the edge of the screen, with the real screen standing on it.
 * One vocabulary for the page instead of a different frame per section.
 */
export const FeatureSplit = ({
  wall,
  screen,
  bleed = false,
  screenClassName,
  children,
}: FeatureSplitProps) => {
  const shouldReduceMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  // The hero's window stands tilted back; here the same window lies down flat
  // as the section scrolls into place. One motion for the whole page.
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start 0.95", "start 0.4"],
  });
  const rotateX = useTransform(scrollYProgress, [0, 1], [22, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [56, 0]);
  const opacity = useTransform(scrollYProgress, [0, 0.6], [0.35, 1]);

  return (
    <section className='relative overflow-hidden bg-zinc-900/60'>
      <div className='grid lg:grid-cols-2'>
        <div
          className={cn(
            "relative z-10 px-6 py-20 sm:px-12 lg:py-28",
            wall === "left" && "lg:order-2",
          )}>
          <Reveal>
            <div
              className={cn(
                // 35rem from the centre line lands the copy on the page
                // container's edge at any width, ultrawide included.
                "flex flex-col lg:max-w-[35rem]",
                wall === "right" ? "lg:ml-auto" : "lg:ml-4",
              )}>
              {children}
            </div>
          </Reveal>
        </div>

        <div className='relative flex items-center overflow-hidden bg-zinc-950/40 py-16 lg:py-28'>
          <div aria-hidden className='pointer-events-none absolute inset-0'>
            <div
              className='absolute inset-0'
              style={{ background: CORRIDOR_WASH }}
            />
            <div
              className='absolute inset-0 opacity-[0.06]'
              style={{
                backgroundImage: `url(${CORRIDOR_DOODLES_TILE})`,
                backgroundSize: "800px 800px",
                maskImage: FADE_IN,
                WebkitMaskImage: FADE_IN,
              }}
            />
          </div>
          <div
            ref={stageRef}
            className={cn(
              "relative w-full [perspective:1600px]",
              bleed ? "pl-6 sm:pl-12" : "px-6 sm:px-12",
            )}>
            <motion.div
              style={
                shouldReduceMotion
                  ? undefined
                  : { rotateX, scale, y, opacity, transformOrigin: "50% 100%" }
              }
              className={cn(
                "overflow-hidden rounded-xl bg-zinc-950 ring-1 ring-white/10",
                // Capped, and kept against the centre line: on an ultrawide
                // screen the wall grows, the screenshot does not.
                bleed ? "w-[112%] max-w-[820px]" : "max-w-[760px]",
                wall === "left" && "lg:ml-auto",
                screenClassName,
              )}>
              <Image
                src={screen.src}
                alt={screen.alt}
                width={screen.width}
                height={screen.height}
                className='h-auto w-full max-w-none'
              />
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
};
