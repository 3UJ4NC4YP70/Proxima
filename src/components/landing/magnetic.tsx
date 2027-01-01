"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { m, useReducedMotion, useSpring } from "motion/react";
import { useRef } from "react";
import { Reveal } from "@/components/motion/primitives";
import { SPRING } from "@/lib/motion/tokens";
import { cn } from "@/lib/cn";

/**
 * Magnetic hover (desktop, mouse only).
 *
 * The wrapper stays still while the button leans toward the pointer. Movement
 * is a spring on transform — no layout, no React state, and it turns itself off
 * for touch screens and for people who ask for reduced motion.
 */
export function Magnetic({
  children,
  className,
  strength = 0.22,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const x = useSpring(0, SPRING.soft);
  const y = useSpring(0, SPRING.soft);

  return (
    <m.span
      ref={ref}
      className={cn("inline-flex", className)}
      style={{ x, y }}
      onPointerMove={(event) => {
        if (reduced || event.pointerType !== "mouse") return;
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        x.set((event.clientX - (box.left + box.width / 2)) * strength);
        y.set((event.clientY - (box.top + box.height / 2)) * strength * 1.4);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </m.span>
  );
}

/**
 * Heading block for landing sections: eyebrow, title, one-line description.
 *
 * The whole block shares ONE reveal (the same blur-fade every other section
 * uses). The title used to animate a second time inside an already-animating
 * wrapper — two stacked effects fighting each other — and its size/eyebrow
 * style didn't match the hand-built headings in How it works and FAQ. Now all
 * four section headings enter at the same rhythm and look like one system.
 */
export function SectionHeading({
  id,
  index,
  eyebrow,
  title,
  text,
  className,
}: {
  id: string;
  /** Decorative section number, e.g. "01" — rendered as a quiet [ 01 ] micro-label. */
  index?: string;
  eyebrow: string;
  title: string;
  text?: string;
  className?: string;
}) {
  return (
    <Reveal className={cn("mx-auto max-w-2xl text-center", className)}>
      <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
        {index ? (
          <span aria-hidden className="mr-3 text-subtle/50">
            [ {index} ]
          </span>
        ) : null}
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-4 text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
      >
        {title}
      </h2>
      {text && <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">{text}</p>}
    </Reveal>
  );
}
