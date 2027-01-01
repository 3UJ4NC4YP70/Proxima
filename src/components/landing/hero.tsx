/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { site } from "@/lib/site";
import { ApertureStage } from "./aperture-stage";

/**
 * ─── HERO ───────────────────────────────────────────────────────────────────
 *
 * Composition, not a template:
 *
 *   · an asymmetric 12-column grid — the statement sits on a 7-column measure
 *     against the left margin, the instrument occupies the right of the frame
 *     and is deliberately cropped by the viewport edge;
 *   · the statement is set in the display serif (Instrument Serif) at two
 *     sizes, with the second line in italic — the only place in the product
 *     where the editorial voice speaks at full volume;
 *   · everything else is machinery: mono coordinates, a hairline rail of real
 *     capabilities, and one solid action.
 *
 * No glow blobs, no orbit rings, no gradient headline. The atmosphere comes
 * from the scene behind the type.
 *
 * This is a server component: the hero paints with the HTML response, so the
 * largest contentful paint does not wait for JavaScript. `data-aperture-scroll`
 * is the ScrollTrigger target for the camera dolly; `data-aperture-pulse` is
 * the button that sends a pulse of light through the membrane.
 */
export function Hero() {
  return (
    <section
      data-aperture-scroll
      aria-labelledby="hero-title"
      className="relative isolate min-h-[100svh] overflow-hidden pt-safe"
    >
      {/* The instrument. Cropped by the right edge on purpose. */}
      <ApertureStage className="pointer-events-none absolute inset-y-0 -right-[26%] w-[122%] opacity-90 sm:-right-[18%] sm:w-[104%] lg:right-[-14%] lg:w-[86%] xl:right-[-6%] xl:w-[74%]" />

      {/* Reading scrim: keeps the statement legible over the scene in both
          themes without dimming the scene itself. */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(100deg,var(--bg)_0%,color-mix(in_srgb,var(--bg)_82%,transparent)_38%,transparent_68%)] sm:bg-[linear-gradient(96deg,var(--bg)_0%,color-mix(in_srgb,var(--bg)_70%,transparent)_34%,transparent_62%)]"
      />

      <div className="relative mx-auto flex min-h-[100svh] max-w-[1240px] flex-col justify-between px-6 pt-28 pb-8 sm:px-10 lg:pt-32">
        {/* Top rail: coordinates of the star the product is named after. */}
        <div className="flex items-center justify-between gap-4">
          <p className="measure text-subtle">α centauri · 4.24 ly</p>
          <p className="measure text-subtle max-sm:hidden">instrument 01</p>
        </div>

        <div className="grid grid-cols-12 items-end gap-6 pb-10">
          <div className="col-span-12 lg:col-span-8 xl:col-span-7">
            <h1
              id="hero-title"
              className="display text-[clamp(2.9rem,7.4vw,5.6rem)] leading-[0.94] text-balance"
            >
              <span className="line-mask">
                <span style={{ "--i": 0 } as React.CSSProperties}>A quiet instrument</span>
              </span>{" "}
              <span className="line-mask">
                <span
                  className="italic text-[color-mix(in_srgb,var(--fg)_92%,var(--accent))]"
                  style={{ "--i": 1 } as React.CSSProperties}
                >
                  for hard questions.
                </span>
              </span>
            </h1>

            <p
              className="mt-8 max-w-[46ch] animate-fade-up text-[15px] leading-[1.7] text-pretty text-muted sm:text-base"
              style={{ animationDelay: "420ms" }}
            >
              {site.shortName} answers in plain language and keeps writing while it does — code,
              files, long questions. Attach the actual file, attach the screenshot, or just ask.
            </p>

            <div
              className="mt-10 flex animate-fade-up flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-7"
              style={{ animationDelay: "560ms" }}
            >
              {/*
                One solid action. It also sends a pulse through the aperture, so
                the first click answers back — a real interaction, not an effect
                bolted onto a button.
              */}
              <Link
                href="/app"
                data-aperture-pulse
                className="group inline-flex tap items-center gap-3 rounded-md bg-inverse px-5 py-3.5 text-sm font-semibold tracking-tight text-on-inverse transition-[transform,background-color] duration-300 ease-premium hover:-translate-y-0.5 active:translate-y-0"
              >
                Open {site.shortName}
                <ArrowRight
                  weight="bold"
                  className="size-4 transition-transform duration-300 ease-premium group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>

              <Link
                href="#demo"
                className="group inline-flex items-center gap-2 border-b border-line-strong pb-1 text-sm font-medium text-muted transition-colors duration-300 hover:border-fg hover:text-fg"
              >
                Try the live demo
                <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1">
                  →
                </span>
              </Link>
            </div>
          </div>

          {/* A small counterweight on the right of the grid keeps the eye moving. */}
          <div className="col-span-4 hidden justify-self-end lg:block">
            <p className="measure text-right text-subtle">
              streams live
              <br />
              reads what you attach
              <br />
              speaks aloud
            </p>
          </div>
        </div>

        {/* Bottom rail: capability facts, hairline-separated. Not chips. */}
        <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
          <p className="measure text-subtle">
            <span className="text-fg">{site.version}</span> · built by {site.developer}
          </p>
          <a
            href="#capabilities"
            className="group flex items-center gap-3 text-subtle transition-colors duration-300 hover:text-fg"
          >
            <span className="measure">scroll</span>
            <span aria-hidden className="relative h-px w-10 overflow-hidden bg-line">
              <span className="signal-rule-light" />
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}
