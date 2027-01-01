/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Planet } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

/**
 * The landing page's one primary action — same button in the hero and the
 * closing footer call-to-action, so the two never drift apart.
 *
 * Short and plain: the Proxima planet mark, then the label. Solid ink (see
 * .cta-primary in globals.css), no glow, no gradient, no arrow, no magnetic
 * hover chase. Hover deepens the shadow only — the button stays put — and
 * pressing sinks it like a key. Motion is disabled under reduced-motion.
 */
export function StartChattingButton({ className }: { className?: string }) {
  return (
    <Link
      href="/app"
      className={cn(
        "cta-primary tap inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl px-5 py-3 text-[15px] font-bold tracking-[-0.01em] select-none sm:py-3.5",
        className,
      )}
    >
      <span aria-hidden className="flex shrink-0">
        {site.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- config-driven logo, same as brand Logo
          <img
            src={site.logoUrl}
            alt=""
            className="size-5 rounded-md object-contain"
            draggable={false}
          />
        ) : (
          <Planet weight="fill" className="size-5" />
        )}
      </span>
      Start chatting
    </Link>
  );
}
