"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { ArrowRight } from "@phosphor-icons/react";
import { ApertureMark } from "@/components/brand/aperture-mark";
import { site } from "@/lib/site";

/**
 * A new chat is the emptiest screen in the product, so it is the one that
 * deserves a composition rather than a centred paragraph.
 *
 * The layout is left-aligned on the same measure as the conversation, opens
 * with the aperture mark, and offers three *real* first questions — pressing
 * one sends it. There is no card grid, no example gallery and no fake button:
 * the fastest path to a first answer is one tap.
 */
const STARTERS = [
  "Explain how Postgres decides which index to use, with one concrete example.",
  "Write a Python function that finds the longest palindromic substring, plus tests.",
  "Here is a bug I keep hitting — help me find the cause before I change anything.",
] as const;

export function EmptyState({ name, onStart }: { name?: string; onStart?: (text: string) => void }) {
  return (
    <div className="flex min-h-0 flex-1 items-start overflow-y-auto px-4 py-6 sm:items-center sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-[46rem] animate-fade-up">
        <ApertureMark size={56} className="text-fg" />

        <p className="measure mt-6 text-subtle">
          {name ? `welcome back, ${name.toLowerCase()}` : "new conversation"}
          <span aria-hidden className="px-2 text-line-strong">/</span>
          {site.shortName}
        </p>

        <h2 className="display mt-3 max-w-[22ch] text-[clamp(1.75rem,4.4vw,2.6rem)] leading-[1.06] text-balance">
          Ask anything. Attach the real thing.
        </h2>

        <p className="mt-3.5 max-w-[52ch] text-[14.5px] leading-[1.7] text-pretty text-muted">
          Code, files, a screenshot, or a question you have been avoiding. Replies stream in as
          they are written.
        </p>

        {onStart && (
          <div className="mt-9 border-t border-line">
            <p className="measure pt-4 pb-1 text-subtle">start with one of these</p>
            <ul>
              {STARTERS.map((starter, i) => (
                <li key={starter} className="border-b border-line">
                  <button
                    type="button"
                    onClick={() => onStart(starter)}
                    className="group flex w-full items-center gap-4 py-3.5 text-left transition-colors duration-200"
                  >
                    <span className="measure shrink-0 text-subtle transition-colors duration-200 group-hover:text-[var(--accent-text)]">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-muted transition-colors duration-200 group-hover:text-fg">
                      {starter}
                    </span>
                    <ArrowRight
                      weight="bold"
                      className="size-3.5 shrink-0 text-subtle transition-[transform,color] duration-300 ease-premium group-hover:translate-x-1 group-hover:text-fg"
                      aria-hidden
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
