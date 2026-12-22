/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowDown, ArrowRight } from "@phosphor-icons/react/ssr";
import { ButtonLink } from "@/components/ui/button";
import { site } from "@/lib/site";
import { HeroParticles } from "./hero-particles";
import { HeroPreview } from "./hero-preview";
import { Magnetic } from "./magnetic";
import { Parallax } from "./scroll-fx";

const LINES = ["Think brighter.", "Build faster."];
/** Word number each line starts at (so words reveal one after another across lines). */
const LINE_STARTS = LINES.map((_, i) => LINES.slice(0, i).join(" ").split(" ").filter(Boolean).length);

/** Splits the headline into words that each go blur → sharp, one after another. */
function RevealWords({ text, start }: { text: string; start: number }) {
  return text.split(" ").map((word, i) => (
    <span key={i}>
      <span className="reveal-word" style={{ "--i": start + i } as React.CSSProperties}>
        {word}
      </span>
      {i < text.split(" ").length - 1 ? " " : null}
    </span>
  ));
}

export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 pt-28 pb-24 text-center sm:px-8"
    >
      <HeroParticles />

      {/* Ambient light: one soft glow that breathes a few percent, plus the
          orbit rings that drift on scroll (desktop). */}
      <div
        aria-hidden
        className="ambient-breathe pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[72vmax] -translate-1/2 rounded-full bg-[radial-gradient(circle,var(--glow)_0%,transparent_62%)] opacity-80"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 left-1/2 -z-10 hidden size-[38vmax] -translate-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--accent)_16%,transparent)_0%,transparent_65%)] opacity-60 blur-3xl lg:block"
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

      <div className="relative z-10 grid w-full max-w-6xl items-center gap-14 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:gap-12 lg:text-left">
        {/* ---- Copy column ---- */}
        <div className="flex flex-col items-center lg:items-start">
          <p className="glass-pill animate-fade-up inline-flex items-center gap-2 px-3.5 py-1.5 font-mono text-[11px] font-bold text-muted">
            <span aria-hidden className="size-1.5 rounded-full bg-accent shadow-glow" />
            {site.name} · {site.tagline}
          </p>

          <h1
            id="hero-title"
            className="mt-7 text-[clamp(2.9rem,11vw,7rem)] leading-[0.95] font-black tracking-tighter lg:text-[clamp(3.2rem,6.4vw,6.5rem)]"
          >
            {LINES.map((line, i) => (
              <span key={line} className={i === 1 ? "block text-glow-strong" : "block"}>
                <RevealWords text={line} start={LINE_STARTS[i]!} />
                {i < LINES.length - 1 ? " " : null}
              </span>
            ))}
          </h1>

          <p
            className="mt-7 max-w-xl animate-fade-up text-base leading-relaxed text-pretty text-muted sm:text-lg lg:max-w-lg"
            style={{ animationDelay: "450ms" }}
          >
            A private AI workspace for code, files and hard questions. Choose how carefully it
            should think, attach what you&apos;re working on, and read every reply as it streams
            — voice input, ten built-in skills and a live sandbox included.
          </p>

          <div
            className="mt-10 flex w-full max-w-sm animate-fade-up flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row"
            style={{ animationDelay: "600ms" }}
          >
            <Magnetic>
              <ButtonLink href="/app" size="lg" className="group w-full shadow-sm sm:w-auto">
                Start chatting
                <ArrowRight
                  weight="bold"
                  aria-hidden
                  className="transition-transform duration-300 ease-premium group-hover:translate-x-1"
                />
              </ButtonLink>
            </Magnetic>
            <Magnetic>
              <ButtonLink
                href="#demo"
                variant="ghost"
                size="lg"
                className="w-full border border-line-strong bg-surface-solid text-fg shadow-xs hover:bg-surface-hover sm:w-auto"
              >
                Try the live demo
              </ButtonLink>
            </Magnetic>
          </div>

          <p
            className="mt-6 animate-fade-up font-mono text-[11px] font-bold tracking-[0.12em] text-subtle uppercase"
            style={{ animationDelay: "750ms" }}
          >
            {site.version} · Guest demo saves nothing · Chats stay private
          </p>
        </div>

        {/* ---- Product preview ---- */}
        <div
          className="relative animate-fade-up"
          style={{ animationDelay: "550ms" }}
          aria-hidden="true"
        >
          <HeroPreview />
        </div>
      </div>

      <a
        href="#product"
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 rounded-xl p-2 text-subtle transition-colors duration-300 hover:text-fg [@media(min-width:640px)_and_(min-height:880px)]:flex"
        aria-label="Scroll to what Proxima is"
      >
        <span className="font-mono text-[10px] font-bold tracking-[0.3em] uppercase">Scroll</span>
        <span className="relative h-10 w-px overflow-hidden bg-line">
          <span className="scroll-hint absolute inset-0 bg-fg" />
        </span>
        <ArrowDown weight="bold" className="sr-only" aria-hidden />
      </a>
    </section>
  );
}
