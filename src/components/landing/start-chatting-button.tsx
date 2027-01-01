/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The landing page's one primary action — same button in the hero and the
 * closing footer call-to-action, so the two never drift apart.
 *
 * Deliberately plain: solid ink (see .cta-primary in globals.css), no glow,
 * no gradient, no magnetic hover chase. Hover deepens the shadow only — the
 * button stays put — and the arrow sits in its own bordered chip. Pressing
 * sinks the button like a key. Motion is disabled under reduced-motion.
 */
export function StartChattingButton({ className }: { className?: string }) {
  return (
    <Link
      href="/app"
      className={cn(
        "cta-primary tap group inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl py-3 pr-3 pl-6 text-[15px] font-bold tracking-[-0.01em] select-none sm:py-3.5",
        className,
      )}
    >
      Start chatting
      <span
        aria-hidden
        data-cta-arrow
        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-on-inverse/25 bg-on-inverse/10 transition-[background-color,transform] duration-200 ease-premium group-hover:translate-x-0.5 group-hover:bg-on-inverse/20"
      >
        <ArrowRight weight="bold" className="size-3.5" />
      </span>
    </Link>
  );
}
