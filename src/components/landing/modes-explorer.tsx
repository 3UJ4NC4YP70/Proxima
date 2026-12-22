"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useState } from "react";
import { m } from "motion/react";
import { MODE_LIST, type ChatMode } from "@/lib/ai/modes";
import { EASE } from "@/lib/motion/tokens";

/**
 * The four response modes as an interactive explainer: pick a mode on the
 * left, see how the answer actually changes on the right. Labels and
 * summaries come straight from MODE_CONFIG, so the page can never drift from
 * the product. Panels swap with one short fade-and-lift — no exit animation.
 */

type ModeDetail = {
  /** What the mode is for, in plain words. */
  best: string;
  /** How the reply is shaped. */
  shape: string;
  /** Context sent per request. */
  context: string;
};

const DETAILS: Record<ChatMode, ModeDetail> = {
  thinking: {
    best: "Anything where being right matters more than being first — design questions, tricky bugs, trade-offs.",
    shape: "Works the problem through privately, then answers directly with only the reasoning the question needed.",
    context: "Last 20 turns",
  },
  fast: {
    best: "Quick lookups, definitions, and yes/no questions you want answered before you finish reading.",
    shape: "One to three sentences, no preamble. Offers to go deeper instead of writing the long version up front.",
    context: "Last 12 turns",
  },
  coding: {
    best: "Code that has to run — components, scripts, fixes, whole files.",
    shape: "The code is the answer: complete, runnable files first, a few lines of explanation after.",
    context: "Last 16 turns",
  },
  analyze: {
    best: "Comparisons, root-cause questions, and anything with evidence on more than one side.",
    shape: "Breaks the question into parts, separates facts from assumptions, and ends with a recommendation.",
    context: "Last 20 turns",
  },
};

function Example({ mode }: { mode: ChatMode }) {
  if (mode === "fast") {
    return (
      <p className="text-[14.5px] leading-relaxed font-semibold text-muted">
        It&apos;s a timezone mismatch. Set <span className="font-mono text-[13px] text-fg">TZ=UTC</span>{" "}
        in CI and the test will pass — nothing in the code itself is wrong.
      </p>
    );
  }
  if (mode === "coding") {
    return (
      <div className="overflow-x-auto rounded-xl border border-line bg-[var(--code-bg)] px-3.5 py-3 font-mono text-[12px] leading-relaxed font-bold">
        <p>
          <span className="text-[var(--tok-keyword)]">export async function</span>
          <span className="text-[var(--tok-function)]"> retry</span>
          <span className="text-[var(--tok-punct)]">(fn, attempts = </span>
          <span className="text-[var(--tok-number)]">3</span>
          <span className="text-[var(--tok-punct)]">{") {"}</span>
        </p>
        <p className="pl-4">
          <span className="text-[var(--tok-keyword)]">for</span>
          <span className="text-[var(--tok-punct)]">(</span>
          <span className="text-[var(--tok-keyword)]">let</span> i ={" "}
          <span className="text-[var(--tok-number)]">0</span>
          <span className="text-[var(--tok-punct)]">; i &lt; attempts; i++) {"{"}</span>
        </p>
        <p className="pl-8">
          <span className="text-[var(--tok-keyword)]">try</span>
          <span className="text-[var(--tok-punct)]"> {"{ await fn(); }"} </span>
          <span className="text-[var(--tok-keyword)]">catch</span>
          <span className="text-[var(--tok-punct)]">(e) {"{ if (i === attempts - 1) "}</span>
          <span className="text-[var(--tok-keyword)]">throw</span> e;
          <span className="text-[var(--tok-punct)]">{" }"}</span>
        </p>
        <p className="pl-4 text-[var(--tok-punct)]">{"}"}</p>
        <p className="text-[var(--tok-punct)]">{"}"}</p>
        <p className="pt-1 text-[var(--tok-comment)]">
          {"// complete file — explanation comes after"}
        </p>
      </div>
    );
  }
  if (mode === "analyze") {
    return (
      <ul className="space-y-2 text-[14.5px] leading-relaxed font-semibold text-muted">
        <li>
          <span className="font-black text-fg">Cause — </span>the assertion reads a local date,
          CI runs UTC.
        </li>
        <li>
          <span className="font-black text-fg">Evidence — </span>passes locally, fails only on the
          runner, always after 23:00 UTC.
        </li>
        <li>
          <span className="font-black text-fg">Recommendation — </span>pin TZ in the test config;
          keep one regression test for the rollover.
        </li>
      </ul>
    );
  }
  return (
    <div className="space-y-2.5">
      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
        <span className="thinking-orb" aria-hidden />
        Thought for 4s
      </span>
      <p className="text-[14.5px] leading-relaxed font-semibold text-muted">
        The assertion reads a local date while CI runs UTC, so the expected day flips after
        23:00 UTC. Pin <span className="font-mono text-[13px] text-fg">TZ=UTC</span> in the test
        config and it stops mattering where the test runs.
      </p>
    </div>
  );
}

export function ModesExplorer() {
  const [active, setActive] = useState<ChatMode>("thinking");
  const mode = MODE_LIST.find((m) => m.id === active)!;
  const detail = DETAILS[active];

  /** Roving focus: arrow keys move between mode tabs, like a native tablist. */
  const onKeyDown = (event: React.KeyboardEvent) => {
    const index = MODE_LIST.findIndex((m) => m.id === active);
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % MODE_LIST.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
      next = (index - 1 + MODE_LIST.length) % MODE_LIST.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = MODE_LIST.length - 1;
    else return;
    event.preventDefault();
    const target = MODE_LIST[next]!;
    setActive(target.id);
    document.getElementById(`mode-tab-${target.id}`)?.focus();
  };

  return (
    <>
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-8">
        {/* Mode picker */}
        <div
          role="tablist"
          aria-label="Response modes"
          onKeyDown={onKeyDown}
          className="flex flex-col gap-2.5"
        >
          {MODE_LIST.map((item) => {
            const selected = item.id === active;
            return (
              <button
                key={item.id}
                id={`mode-tab-${item.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls="modes-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(item.id)}
                className={`group rounded-2xl border px-4 py-4 text-left transition-[border-color,background-color,transform] duration-300 ease-premium ${
                  selected
                    ? "border-line-strong bg-surface-solid shadow-[0_14px_34px_-14px_rgb(15_23_42/0.18)]"
                    : "border-line bg-transparent hover:border-line-strong hover:bg-surface-hover"
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className={`size-2 rounded-full transition-colors duration-300 ${
                        selected ? "bg-accent shadow-glow" : "bg-line-strong"
                      }`}
                    />
                    <span className="text-[15px] font-black tracking-tight">{item.label}</span>
                  </span>
                  <span className="font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
                    {item.summary}
                  </span>
                </span>
              </button>
            );
          })}
          <p className="mt-1 px-1 font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
            Thinking effort: low · medium · high
          </p>
        </div>

        {/* Preview panel */}
        <div
          id="modes-panel"
          role="tabpanel"
          aria-label={`${mode.label} example`}
          className="glass-panel flex flex-col overflow-hidden rounded-3xl p-1.5"
        >
          <m.div
            key={active}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE }}
            className="flex h-full flex-col"
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
              <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-subtle uppercase">
                mode · {mode.label.toLowerCase()}
              </span>
              <span className="glass-pill inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold text-muted">
                {mode.waiting}
              </span>
            </div>

            <div className="flex-1 rounded-[1.15rem] border border-line bg-bg px-4 py-4 sm:px-5">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-inverse px-3.5 py-2.5 text-[13px] leading-snug font-semibold text-on-inverse">
                  Why does this test pass locally but fail in CI?
                </p>
              </div>
              <div className="mt-4">
                <Example mode={active} />
              </div>
            </div>

            <dl className="grid gap-3 px-4 pt-4 pb-3 sm:grid-cols-2 sm:px-5">
              <div>
                <dt className="font-mono text-[10px] font-bold tracking-[0.16em] text-subtle uppercase">
                  Best for
                </dt>
                <dd className="mt-1 text-[13px] leading-relaxed text-muted">{detail.best}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] font-bold tracking-[0.16em] text-subtle uppercase">
                  Context · shape
                </dt>
                <dd className="mt-1 text-[13px] leading-relaxed text-muted">
                  {detail.context} · {detail.shape}
                </dd>
              </div>
            </dl>
          </m.div>
        </div>
      </div>
    </>
  );
}
