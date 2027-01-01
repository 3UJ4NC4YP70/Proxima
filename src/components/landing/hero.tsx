/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { LockKey, Microphone, Paperclip } from "@phosphor-icons/react/ssr";
import { site } from "@/lib/site";
import { HeroAmbient } from "./hero-ambient";
import { Parallax } from "./scroll-fx";
import { StartChattingButton } from "./start-chatting-button";

/** Three plain facts, pinned to the hero's bottom edge. */
const STRIP = [
  { icon: Paperclip, text: "Attach a file and ask about it" },
  { icon: Microphone, text: "Talk instead of typing" },
  { icon: LockKey, text: "Your chats stay in your account" },
];

/**
 * Hero. Centred type over a living background: a pointer-following light and
 * dot field (HeroAmbient), slow comet orbits drifting on scroll (Parallax).
 * The entrance is choreographed in moves, not one fade repeated — eyebrow
 * settles, headline lines rise masked, the serif accents sharpen in, then
 * sub, button and the bottom strip follow.
 */
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-dvh flex-col overflow-hidden px-5 pt-28 text-center sm:px-8"
    >
      <HeroAmbient />

      <Parallax speed={0.35} className="pointer-events-none absolute inset-0 -z-10">
        <div aria-hidden className="flex h-full w-full items-center justify-center">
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
          style={{ animationDelay: "120ms" }}
        >
          <span aria-hidden className="size-1.5 rounded-full bg-subtle" />
          {site.version} · built by {site.developer}
        </p>

        <h1
          id="hero-title"
          className="mt-7 text-[clamp(2.9rem,13vw,8.5rem)] leading-[0.95] font-black tracking-tighter"
        >
          <span className="hero-line-mask">
            <span className="hero-line-rise" style={{ animationDelay: "320ms" }}>
              Paste your{" "}
              <em className="hero-em font-accent-serif text-[1.06em] text-muted" style={{ animationDelay: "620ms" }}>
                code.
              </em>
            </span>
          </span>
          <span className="hero-line-mask">
            <span className="hero-line-rise" style={{ animationDelay: "520ms" }}>
              Ask your{" "}
              <em className="hero-em font-accent-serif text-[1.06em] text-muted" style={{ animationDelay: "820ms" }}>
                question.
              </em>
            </span>
          </span>
        </h1>

        <p
          className="mt-7 max-w-xl animate-hero-soft text-base leading-relaxed text-pretty text-muted sm:text-lg"
          style={{ animationDelay: "700ms" }}
        >
          Ask about code, attach a file, or type a hard question. Proxima answers in plain language,
          and the reply shows up as it&apos;s written.
        </p>

        <div
          className="mt-10 flex w-full max-w-sm animate-hero-btn sm:w-auto sm:max-w-none"
          style={{ animationDelay: "860ms" }}
        >
          <StartChattingButton className="w-full sm:w-auto sm:min-w-56" />
        </div>
      </div>

      <ul className="relative z-10 mx-auto grid w-full max-w-6xl gap-2.5 border-t border-line py-6 sm:grid-cols-3 sm:gap-6 sm:py-7">
        {STRIP.map(({ icon: Icon, text }, i) => (
          <li
            key={text}
            className="flex animate-hero-soft items-center justify-center gap-2.5 text-[13px] font-medium text-muted sm:justify-start sm:text-left"
            style={{ animationDelay: `${1020 + i * 160}ms` }}
          >
            <Icon weight="bold" className="size-[18px] shrink-0 text-subtle" aria-hidden />
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
