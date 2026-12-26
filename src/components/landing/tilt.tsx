"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { m, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { SPRING } from "@/lib/motion/tokens";

/**
 * Subtle 3D lean toward the pointer on desktop.
 *
 * One declarative `whileHover` on transform only — no pointermove listeners,
 * no React state, no layout. Touch devices get a plain tap (no hover), and
 * `reducedMotion="user"` in MotionProvider switches the rotation off for
 * anyone who asked for less motion.
 *
 * Put the animated transform on THIS wrapper and keep CSS hover effects
 * (translate-y, border colour) on the inner element so the two never fight
 * over the same `transform`.
 */
export function Tilt({
  children,
  className,
  /** Maximum lean in degrees. Keep it under 5 — this is polish, not a toy. */
  max = 4,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
}) {
  const reduced = useReducedMotion();

  return (
    <m.div
      className={cn("will-change-transform", className)}
      style={{ transformPerspective: 1200 }}
      whileHover={
        reduced
          ? undefined
          : { rotateX: max * 0.55, rotateY: -max, y: -4, transition: SPRING.soft }
      }
    >
      {children}
    </m.div>
  );
}
