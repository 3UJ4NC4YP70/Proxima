"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { List, Plus, X } from "@phosphor-icons/react/ssr";
import { m, useReducedMotion, useScroll, useTransform, type HTMLMotionProps } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { DURATION, EASE, VIEWPORT_ONCE, WORD_GROUP, WORD_REVEAL } from "@/lib/motion/tokens";
import { NAV } from "./nav";

export { Reveal, Stagger, StaggerItem } from "@/components/motion/primitives";

/** Word-by-word hero entrance using the project's shared motion tokens. */
export function HeroHeadline({
  lines,
  className,
  id,
}: {
  lines: readonly string[];
  className?: string;
  id?: string;
}) {
  return (
    <m.h1 id={id} className={className} initial="hidden" animate="show" variants={WORD_GROUP}>
      {lines.map((line) => (
        <m.span key={line} className="px-hero-line">
          {line.split(" ").map((word, i, arr) => (
            <m.span key={i} variants={WORD_REVEAL} className="inline-block">
              {word}
              {i < arr.length - 1 ? "\u00A0" : null}
            </m.span>
          ))}
        </m.span>
      ))}
    </m.h1>
  );
}

/** Timed entrance for the hero's supporting copy and actions. */
export function HeroEntrance({
  delay = 0,
  className,
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.slow, ease: EASE, delay }}
    >
      {children}
    </m.div>
  );
}

/** Restrained scroll-linked vertical drift; disabled for reduced motion. */
export function SoftParallax({
  children,
  className,
  distance = 18,
  ...props
}: HTMLMotionProps<"div"> & { distance?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const raw = useTransform(scrollYProgress, [0, 1], [distance, -distance]);

  return (
    <m.div ref={ref} className={className} style={reduced ? undefined : { y: raw }} {...props}>
      {children}
    </m.div>
  );
}

/** A single hairline that draws itself in once, marking the process band. */
export function DrawnRule() {
  const reduced = useReducedMotion();
  return (
    <m.span
      aria-hidden
      initial={reduced ? false : { scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={VIEWPORT_ONCE}
      transition={{ duration: reduced ? 0 : DURATION.slow, ease: EASE, delay: 0.2 }}
      className="mt-4 block h-px origin-left bg-line-strong"
    />
  );
}

/** Native <details> accordion, enhanced with restrained Framer Motion states. */
export function FaqAccordionItem({
  question,
  answer,
}: {
  question: string;
  answer: string;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();

  return (
    <details
      name="faq"
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="px-faq-item"
    >
      <summary className="px-faq-trigger">
        <span>{question}</span>
        <m.span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line"
          animate={{ rotate: open ? 45 : 0 }}
          transition={{ duration: reduced ? 0 : DURATION.base, ease: EASE }}
        >
          <Plus weight="bold" className="size-3.5" />
        </m.span>
      </summary>
      <m.div
        initial={false}
        animate={{ opacity: open ? 1 : 0.7, y: open ? 0 : 3 }}
        transition={{ duration: reduced ? 0 : DURATION.base, ease: EASE }}
      >
        <p className="px-faq-answer">{answer}</p>
      </m.div>
    </details>
  );
}

/** Mobile navigation drawer — only interactive piece of the header. */
export function MobileNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <>
      <button
        type="button"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
        aria-controls="home-mobile-nav"
        onClick={() => setMenuOpen((v) => !v)}
        className="tap inline-flex size-10 items-center justify-center rounded-lg border border-line text-fg md:hidden"
      >
        {menuOpen ? <X weight="bold" className="size-5" aria-hidden /> : <List weight="bold" className="size-5" aria-hidden />}
      </button>
      {menuOpen && (
        <m.nav
          id="home-mobile-nav"
          aria-label="Mobile sections"
          initial={reduced ? false : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          transition={{ duration: reduced ? 0 : DURATION.base, ease: EASE }}
          className="overflow-hidden border-t border-line bg-bg/95 backdrop-blur-md md:hidden"
        >
          <ul className="px-wrap flex flex-col py-4">
            {NAV.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="tap block py-3 text-base font-semibold text-fg"
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li className="mt-2 flex items-center gap-3 border-t border-line pt-4">
              <ButtonLink href="/login" variant="secondary" className="flex-1">
                Sign in
              </ButtonLink>
              <ButtonLink href="/app" className="flex-1">
                Open app
              </ButtonLink>
            </li>
          </ul>
        </m.nav>
      )}
    </>
  );
}
