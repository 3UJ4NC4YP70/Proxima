/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { LockKey, Microphone, Paperclip } from "@phosphor-icons/react/ssr";
import { site } from "@/lib/site";
import { HeroParticles } from "./hero-particles";
import { Parallax } from "./scroll-fx";
import { StartChattingButton } from "./start-chatting-button";

/** Factual strip pinned to the hero's bottom edge — three quiet facts, no hype. */
const STRIP = [
  { icon: Paperclip, text: "Attach files — answers about your code" },
  { icon: Microphone, text: "Voice questions, spoken replies" },
  { icon: LockKey, text: "Private — saved only to your account" },
];

/**
 * Hero, composed after MotionSites' "Agent Wave" reference: copy anchored in
 * the middle over a calm particle field, a hairline stats strip pinned to the
 * bottom edge, and one choreographed entrance (eyebrow → masked headline
 * lines → serif accents sharpening in → sub → CTA → strip). The serif italic
 * words and the muted (not brighter) accent colour are the reference's move,
 * adapted to Proxima's type system.
 */
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-dvh flex-col overflow-hidden px-5 pt-28 text-center sm:px-8"
    >
      <HeroParticles />

      {/* Static glow + orbit rings (drift slowly on scroll on desktop). */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[72vmax] -translate-1/2 rounded-full bg-[radial-gradient(circle,var(--glow)_0%,transparent_62%)] opacity-80"
      />
      <Parallax speed={0.55} className="pointer-events-none absolute inset-0 -z-10">
        <div aria-hidden className="flex h-full w-full items-center justify-center opacity-90">
          <div className="absolute top-1/2 left-1/2 size-[min(88vw,740px)] -translate-1/2 rounded-full border border-line" />
          <div className="orbit-ring absolute top-1/2 left-1/2 size-[min(68vw,540px)] -translate-1/2 rounded-full border border-dashed border-line-strong">
            <span className="absolute top-0 left-1/2 size-1.5 -translate-1/2 rounded-full bg-fg/80 shadow-glow-strong" />
          </div>
          <div className="orbit-ring orbit-ring--reverse absolute top-1/2 left-1/2 size-[min(46vw,360px)] -translate-1/2 rounded-full border border-line">
            <span className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 translate-y-1/2 rounded-full bg-subtle" />
          </div>
        </div>
      </Parallax>

      <div className="flex flex-1 flex-col items-center justify-center">
        <p
          className="flex animate-hero-soft items-center gap-2.5 font-mono text-[11px] font-semibold tracking-[0.3em] text-subtle uppercase"
          style={{ animationDelay: "220ms" }}
        >
          <span aria-hidden className="size-1.5 rounded-full bg-subtle" />
          {site.version} · built by {site.developer}
        </p>

        <h1
          id="hero-title"
          className="mt-7 text-[clamp(2.9rem,13vw,8.5rem)] leading-[0.95] font-black tracking-tighter"
        >
          <span className="hero-line-mask">
            <span className="hero-line-rise" style={{ animationDelay: "420ms" }}>
              Think{" "}
              <em
                className="hero-em font-accent-serif text-[1.06em] text-muted"
                style={{ animationDelay: "720ms" }}
              >
                brighter.
              </em>
            </span>
          </span>
          <span className="hero-line-mask">
            <span className="hero-line-rise" style={{ animationDelay: "620ms" }}>
              Build{" "}
              <em
                className="hero-em font-accent-serif text-[1.06em] text-muted"
                style={{ animationDelay: "920ms" }}
              >
                faster.
              </em>
            </span>
          </span>
        </h1>

        <p
          className="mt-7 max-w-xl animate-hero-soft text-base leading-relaxed text-pretty text-muted sm:text-lg"
          style={{ animationDelay: "820ms" }}
        >
          One quiet place for code, files and hard questions — with replies that stream in as
          they&apos;re written.
        </p>

        <div
          className="mt-10 flex w-full max-w-sm animate-hero-btn sm:w-auto sm:max-w-none"
          style={{ animationDelay: "960ms" }}
        >
          <StartChattingButton className="w-full sm:w-auto sm:min-w-56" />
        </div>
      </div>

      <ul className="relative z-10 mx-auto grid w-full max-w-6xl gap-2.5 border-t border-line py-6 sm:grid-cols-3 sm:gap-6 sm:py-7">
        {STRIP.map(({ icon: Icon, text }, i) => (
          <li
            key={text}
            className="flex animate-hero-soft items-center justify-center gap-2.5 text-[13px] font-medium text-muted sm:justify-start sm:text-left"
            style={{ animationDelay: `${1120 + i * 160}ms` }}
          >
            <Icon weight="bold" className="size-[18px] shrink-0 text-subtle" aria-hidden />
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
