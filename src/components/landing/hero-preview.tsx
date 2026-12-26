/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowUp, Microphone, Paperclip, Sparkle } from "@phosphor-icons/react/ssr";

/**
 * The floating product card in the hero: a still picture of the real chat
 * workspace (session bar, a question, a streaming-style answer, the composer
 * with its mode chip). Pure markup — no state, no images — so it paints with
 * the first HTML and costs nothing to animate in.
 *
 * It is decorative (aria-hidden): the section's real copy carries the meaning
 * for screen readers and search engines.
 */
export function HeroPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md lg:max-w-none">
      {/* Floating capability chips — a few pixels of life around the card. */}
      <span className="glass-pill absolute -top-5 -left-4 hidden gentle-float items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-fg sm:inline-flex">
        <Sparkle weight="fill" className="size-3.5 text-accent" />
        10 built-in skills
      </span>
      <span className="glass-pill absolute -right-3 top-16 hidden gentle-float gentle-float--slow items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-fg lg:inline-flex">
        <Microphone weight="fill" className="size-3.5" />
        Voice input
      </span>
      <span className="glass-pill absolute -bottom-4 left-8 hidden gentle-float items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-fg sm:inline-flex">
        <span className="thinking-orb" />
        Replies stream live
      </span>

      <div className="glass-panel overflow-hidden rounded-[1.75rem] p-1.5 shadow-[var(--glass-shadow-elevated)]">
        {/* Window bar */}
        <div className="flex items-center gap-2 px-3.5 pt-2.5 pb-1.5">
          <span className="flex gap-1.5" aria-hidden>
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="size-2 rounded-full bg-line-strong" />
          </span>
          <span className="mx-auto truncate font-mono text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
            fix-flaky-ci-test
          </span>
          <span className="glass-pill inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[10px] font-bold text-muted">
            Thinking
          </span>
        </div>

        {/* Conversation */}
        <div className="space-y-3.5 px-4 pt-3 pb-4">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-inverse px-3.5 py-2.5 text-[13px] leading-snug font-semibold text-on-inverse">
              Why does this test pass locally but fail in CI?
            </p>
          </div>

          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
              <span className="thinking-orb" />
              Thought for 3s
            </span>
            <p className="text-[13px] leading-relaxed font-semibold text-muted">
              Timezone drift. CI runs <span className="font-mono text-[12px] text-fg">TZ=UTC</span>,
              your machine doesn&apos;t — and the assertion crosses midnight in local time.
            </p>
            <div className="rounded-xl border border-line bg-[var(--code-bg)] px-3 py-2.5 font-mono text-[11.5px] leading-relaxed font-bold">
              <span className="text-[var(--tok-keyword)]">test</span>
              <span className="text-[var(--tok-punct)]">(</span>
              <span className="text-[var(--tok-string)]">&quot;rolls over at UTC midnight&quot;</span>
              <span className="text-[var(--tok-punct)]">, () =&gt; </span>
              <span className="text-[var(--tok-function)]">expect</span>
              <span className="text-[var(--tok-punct)]">(</span>
              <span className="text-[var(--tok-function)]">dayAfter</span>
              <span className="text-[var(--tok-punct)]">(</span>
              <span className="text-[var(--tok-number)]">now</span>
              <span className="text-[var(--tok-punct)]">)).</span>
              <span className="text-[var(--tok-function)]">toBe</span>
              <span className="text-[var(--tok-punct)]">(</span>
              <span className="text-[var(--tok-string)]">&quot;2026-12-22&quot;</span>
              <span className="text-[var(--tok-punct)]">)</span>
            </div>
          </div>
        </div>

        {/* Composer */}
        <div className="mx-3 mb-3 flex items-center gap-2 rounded-2xl glass-input px-3 py-2">
          <Paperclip weight="bold" className="size-4 shrink-0 text-subtle" />
          <span className="flex-1 truncate text-[13px] font-semibold text-subtle">Ask anything…</span>
          <span className="hidden items-center gap-1 rounded-full border border-line bg-surface-hover px-2 py-1 font-mono text-[10px] font-bold text-muted sm:inline-flex">
            Thinking ▾
          </span>
          <Microphone weight="bold" className="size-4 shrink-0 text-subtle" />
          <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-inverse text-on-inverse">
            <ArrowUp weight="bold" className="size-4" />
          </span>
        </div>
      </div>
    </div>
  );
}
