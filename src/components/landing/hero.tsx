/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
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

/** A quiet printed transcript — an illustration of a session, not a fake terminal. */
function SessionSpecimen() {
  return (
    <aside className="px-specimen" aria-label="Example session">
      <div className="px-specimen-head">
        <span>A session, in brief</span>
        <span>Illustrative</span>
      </div>

      <div className="px-specimen-q">
        <span className="px-speaker">You</span>
        <p>Fix the failing test in the image provider chain.</p>
      </div>

      <div className="px-specimen-a">
        <span className="px-speaker">{site.shortName}</span>
        <p>Reads the failing file, runs the suite, patches the fallback, and checks it again.</p>
        <div className="px-diff" aria-hidden="true">
          <div className="del">- if (provider.error) return fallback();</div>
          <div className="add">+ if (provider.error &amp;&amp; !aborted) return next();</div>
          <div>  vitest run src/lib/image → 55 passed</div>
        </div>
      </div>

      <p className="px-specimen-foot">Real shell · real files · replies streamed live</p>
    </aside>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-hero px-wrap">
      <div className="px-hero-grid">
        <div className="animate-fade-up">
          <p className="px-index">
            <strong>01</strong>
            <span>
              {site.shortName} · {site.version}
            </span>
          </p>

          <h1 id="hero-title" className="px-hero-title">
            {LINES.map((line, i) => (
              <span key={line} className="px-hero-line">
                {i === 1 ? <em><RevealWords text={line} start={LINE_STARTS[i]!} /></em> : <RevealWords text={line} start={LINE_STARTS[i]!} />}
              </span>
            ))}
          </h1>

          <p className="px-hero-copy">
            A private assistant for code, files and long questions. It runs commands in a real
            workspace, edits real files, and shows its work as it goes.
          </p>

          <div className="px-hero-actions">
            <Magnetic>
              <Link href="/app" className="px-btn-primary">
                Open {site.shortName} <ArrowRight weight="bold" aria-hidden />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link href="#demo" className="px-btn-secondary">
                Try the live demo
              </Link>
            </Magnetic>
          </div>

          <p className="px-byline">
            Designed &amp; built by <span>{site.developer}</span>
          </p>
        </div>

        <div data-reveal className="animate-fade-up" style={{ animationDelay: "250ms" }}>
          <SessionSpecimen />
        </div>
      </div>
    </section>
  );
}
