/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight, TerminalWindow } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { site } from "@/lib/site";
import { HeroParticles } from "./hero-particles";
import { Magnetic } from "./magnetic";

const LINES = ["Think brighter.", "Build faster."];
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

/** Decorative, static terminal preview — zero client JavaScript. */
function CommandDeck() {
  return (
    <div className="px-deck" aria-hidden="true">
      <div className="px-deck-body">
        <div className="px-deck-bar">
          <span className="px-deck-dots">
            <i /> <i /> <i />
          </span>
          <span>proxima://workspace</span>
          <span>live</span>
        </div>
        <div className="px-deck-screen">
          <div className="px-deck-line">
            <span className="px-deck-prompt">&gt;</span>
            <span>fix the failing test in src/lib/image/index.ts</span>
          </div>
          <div className="px-deck-line px-deck-dim">
            <span> </span>
            <span>exec  ls src/lib/image/providers/</span>
          </div>
          <div className="px-deck-line px-deck-dim">
            <span> </span>
            <span>exec  vitest run src/lib/image</span>
          </div>
          <div className="px-deck-line">
            <span className="px-deck-ok">✓</span>
            <span>
              <span className="px-deck-key">55 passed</span> · 7 files · 2 agent rounds
            </span>
          </div>
          <div className="px-deck-line px-deck-dim">
            <span> </span>
            <span>write src/lib/image/index.ts — 3 lines patched</span>
          </div>
          <div className="px-deck-line">
            <span className="px-deck-ok">✓</span>
            <span>
              <span className="px-deck-key">build</span> clean · streaming reply ready
              <span className="px-deck-cursor" />
            </span>
          </div>
        </div>
        <div className="px-deck-footer">
          <span>real shell · real files</span>
          <span className="px-deck-meter">
            <i /> <i /> <i /> <i />
          </span>
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="px-hero"
    >
      <div aria-hidden className="px-hero-grid" />
      <div aria-hidden className="px-hero-horizon" />
      <div aria-hidden className="px-hero-halo" />
      <div aria-hidden className="px-hero-ring" />
      <div aria-hidden className="px-hero-ring px-hero-ring--inner" />
      <HeroParticles />

      <div className="px-hero-inner">
        <div className="animate-fade-up">
          <p className="px-hud">
            <span className="px-hud-dot" />
            <span>System online</span>
            <span className="opacity-40">/</span>
            <span>
              {site.version} · built by {site.developer}
            </span>
          </p>

          <h1 id="hero-title" className="px-hero-title">
            {LINES.map((line, i) => (
              <span
                key={line}
                className={i === 1 ? "px-hero-line px-hero-line--glow" : "px-hero-line"}
              >
                <RevealWords text={line} start={LINE_STARTS[i]!} />
              </span>
            ))}
          </h1>

          <p className="px-hero-copy">
            One quiet place for code, files and hard questions — with a real Linux workspace,
            real file edits, and replies that stream in as they&apos;re written.
          </p>

          <div className="px-hero-actions">
            <Magnetic>
              <Link href="/app" className="px-btn-primary">
                Start chatting <ArrowRight weight="bold" aria-hidden />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link href="#demo" className="px-btn-secondary">
                <TerminalWindow weight="bold" aria-hidden /> Try the live demo
              </Link>
            </Magnetic>
          </div>

          <div className="px-hero-stats">
            <span>Real shell</span>
            <span>Real files</span>
            <span>Streamed output</span>
          </div>
        </div>

        <div data-reveal className="animate-fade-up" style={{ animationDelay: "350ms" }}>
          <CommandDeck />
        </div>
      </div>
    </section>
  );
}
