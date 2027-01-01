"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Planet } from "@phosphor-icons/react/ssr";
import { m } from "motion/react";
import Link from "next/link";
import { SPRING } from "@/lib/motion/tokens";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

/**
 * The landing page's one primary action — same button in the hero and the
 * closing footer call-to-action, so the two never drift apart.
 *
 * Short and plain on the surface (solid ink, planet mark, label — see
 * .cta-primary in globals.css), with the movement carried by Motion springs
 * from the shared tokens: the button grows a touch on hover, sinks when
 * pressed, and the planet mark twirls alongside. The surface itself never
 * moves in CSS, so hover can't fight the spring, and MotionConfig
 * (reducedMotion="user") turns the springs off for reduced-motion visitors.
 * The one CSS motion left is the hover light-sweep in .cta-primary.
 */
const BUTTON_VARIANTS = {
  rest: { scale: 1 },
  hover: { scale: 1.03 },
  tap: { scale: 0.97 },
};

const MARK_VARIANTS = {
  rest: { rotate: 0, scale: 1 },
  hover: { rotate: -18, scale: 1.12 },
  tap: { rotate: -18, scale: 0.95 },
};

export function StartChattingButton({ className }: { className?: string }) {
  return (
    <m.span
      className="inline-flex"
      variants={BUTTON_VARIANTS}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap="tap"
      transition={SPRING.soft}
    >
      <Link
        href="/app"
        className={cn(
          "cta-primary tap inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold tracking-[-0.01em] select-none",
          className,
        )}
        onPointerMove={(event) => {
          if (event.pointerType === "touch") return;
          const rect = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty("--mx", `${Math.round(event.clientX - rect.left)}px`);
          event.currentTarget.style.setProperty("--my", `${Math.round(event.clientY - rect.top)}px`);
        }}
      >
        <m.span aria-hidden variants={MARK_VARIANTS} transition={SPRING.soft} className="flex shrink-0">
          {site.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- config-driven logo, same as brand Logo
            <img
              src={site.logoUrl}
              alt=""
              className="size-[18px] rounded-md object-contain"
              draggable={false}
            />
          ) : (
            <Planet weight="fill" className="size-[18px]" />
          )}
        </m.span>
        Start chatting
      </Link>
    </m.span>
  );
}
