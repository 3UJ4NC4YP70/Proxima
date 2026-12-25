/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { ButtonLink } from "@/components/ui/button";
import { site } from "@/lib/site";
import { Magnetic } from "./magnetic";

const LINES = ["Think brighter.", "Build faster."];
const LINE_STARTS = LINES.map((_, i) => LINES.slice(0, i).join(" ").split(" ").filter(Boolean).length);

/** Splits the headline into words that each go blur → sharp, one after another. */
function RevealWords({ text, start }: { text: string; start: number }) {
  const words = text.split(" ");
  return words.map((word, i) => (
    <span key={i}>
      <span className="reveal-word" style={{ "--i": start + i } as React.CSSProperties}>
        {word}
      </span>
      {i < words.length - 1 ? " " : null}
    </span>
  ));
}

const FACTS = [
  { label: "Real shell", text: "Runs commands in a persistent workspace." },
  { label: "Real files", text: "Reads, writes and fixes your actual code." },
  { label: "Streamed live", text: "Output arrives as the agent works." },
];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-hero px-wrap">
      <div className="mx-auto max-w-4xl text-center">
        <p className="px-index justify-center">
          <strong>01</strong>
          <span>
            {site.shortName} · {site.version}
          </span>
        </p>

        <h1 id="hero-title" className="px-hero-title">
          {LINES.map((line, i) => (
            <span key={line} className="px-hero-line">
              {i === 1 ? (
                <em>
                  <RevealWords text={line} start={LINE_STARTS[i]!} />
                </em>
              ) : (
                <RevealWords text={line} start={LINE_STARTS[i]!} />
              )}
            </span>
          ))}
        </h1>

        <p className="px-hero-copy mx-auto text-center">
          A private assistant for code, files and long questions. It runs commands in a real
          workspace, edits real files, and shows its work as it goes.
        </p>

        <div className="px-hero-actions justify-center">
          <Magnetic>
            <ButtonLink href="/app" className="px-4 py-3">
              Open {site.shortName} <ArrowRight weight="bold" aria-hidden />
            </ButtonLink>
          </Magnetic>
          <Magnetic>
            <ButtonLink href="#skills" variant="secondary" className="px-4 py-3">
              See what it does
            </ButtonLink>
          </Magnetic>
        </div>

        <p className="px-byline">
          Designed &amp; built by <span>{site.developer}</span>
        </p>
      </div>

      <div className="glass-panel mx-auto mt-10 grid max-w-4xl gap-0 rounded-2xl sm:grid-cols-3">
        {FACTS.map((fact, i) => (
          <div
            key={fact.label}
            className={i > 0 ? "border-t border-line px-5 py-4 sm:border-t-0 sm:border-l sm:px-6" : "px-5 py-4 sm:px-6"}
          >
            <p className="font-mono text-[11px] font-bold tracking-[0.14em] text-accent uppercase">
              {fact.label}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{fact.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
