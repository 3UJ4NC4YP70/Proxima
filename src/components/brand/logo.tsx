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
 * The mark: a planet (the nearest star's world) and a widely-tracked wordmark.
 *
 * The mark is the only place the accent appears in chrome, so the accent keeps
 * meaning "the machine, alive" instead of becoming decoration. Tracking is
 * deliberately wide — the wordmark should read as an engraved plate, not as a
 * logo lockup from a startup kit.
 */
export function Logo({
  className,
  href = "/",
  compact = false,
}: {
  className?: string;
  href?: string | null;
  /** Icon only: used where space is tight (collapsed rail, phone header). */
  compact?: boolean;
}) {
  const mark = site.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- config-driven logo can be a local path or external URL.
    <img
      src={site.logoUrl}
      alt=""
      aria-hidden
      className="size-6 shrink-0 rounded-sm object-contain"
      draggable={false}
    />
  ) : (
    <Planet
      weight="fill"
      className="size-[22px] shrink-0 text-[var(--accent)] drop-shadow-[0_0_10px_var(--accent-soft)]"
      aria-hidden
    />
  );

  const content = (
    <>
      {mark}
      <span
        className={cn(
          "text-[13px] font-semibold tracking-[0.34em] whitespace-nowrap",
          compact ? "sr-only" : "hidden min-[480px]:inline",
        )}
      >
        {site.name}
      </span>
    </>
  );
  const classes = cn("inline-flex shrink-0 items-center gap-2.5", className);
  if (href === null) {
    return (
      <span className={classes} aria-label={site.name}>
        {content}
      </span>
    );
  }
  return (
    <Link href={href} className={cn(classes, "tap rounded-sm")} aria-label={`${site.name} home`}>
      {content}
    </Link>
  );
}
