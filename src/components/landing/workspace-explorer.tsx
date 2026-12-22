"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useState } from "react";
import {
  ArrowUp,
  ImageSquare,
  Microphone,
  Paperclip,
  PuzzlePiece,
  TerminalWindow,
} from "@phosphor-icons/react/ssr";
import { m } from "motion/react";
import { Reveal } from "@/components/motion/primitives";
import { EASE } from "@/lib/motion/tokens";

/**
 * Product-preview section: a faithful, static picture of the four surfaces
 * behind one login (chat, skills, Image Studio, sandbox). Tabs are real
 * controls with proper ARIA; the panels themselves are decorative mock-ups —
 * no fake buttons that pretend to do something.
 *
 * One keyed `m.div` per panel gives each switch a short fade-and-lift; no
 * AnimatePresence, no exit animation, no layout work.
 */

const TABS = [
  { id: "chat", label: "Chat", slug: "fix-flaky-ci-test", icon: Paperclip },
  { id: "skills", label: "Skills", slug: "skills", icon: PuzzlePiece },
  { id: "studio", label: "Image Studio", slug: "studio", icon: ImageSquare },
  { id: "sandbox", label: "Sandbox", slug: "sandbox", icon: TerminalWindow },
] as const;

const SKILLS = [
  { name: "Coding assistant", cat: "Coding", on: true },
  { name: "Web research", cat: "Research", on: false },
  { name: "Writing assistant", cat: "Writing", on: true },
  { name: "Mathematics", cat: "Math", on: false },
  { name: "Data analysis", cat: "Data", on: true },
  { name: "Document assistant", cat: "Docs", on: false },
  { name: "Productivity", cat: "Planning", on: false },
  { name: "Creative assistant", cat: "Ideas", on: false },
  { name: "Image understanding", cat: "Vision", on: false },
  { name: "Developer tools", cat: "Debugging", on: false },
] as const;

function WindowBar({ slug }: { slug: string }) {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-3 pb-2">
      <span className="flex gap-1.5" aria-hidden>
        <span className="size-2 rounded-full bg-line-strong" />
        <span className="size-2 rounded-full bg-line-strong" />
        <span className="size-2 rounded-full bg-line-strong" />
      </span>
      <span className="mx-auto truncate font-mono text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
        proxima — {slug}
      </span>
      <span className="font-mono text-[10px] font-bold text-subtle">v1</span>
    </div>
  );
}

function Composer() {
  return (
    <div className="mx-3 mb-3 flex items-center gap-2 rounded-2xl glass-input px-3 py-2">
      <Paperclip weight="bold" className="size-4 shrink-0 text-subtle" aria-hidden />
      <span className="flex-1 truncate text-[13px] font-semibold text-subtle">Ask anything…</span>
      <span className="hidden items-center gap-1 rounded-full border border-line bg-surface-hover px-2 py-1 font-mono text-[10px] font-bold text-muted sm:inline-flex">
        Thinking ▾
      </span>
      <Microphone weight="bold" className="size-4 shrink-0 text-subtle" aria-hidden />
      <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-inverse text-on-inverse">
        <ArrowUp weight="bold" className="size-4" aria-hidden />
      </span>
    </div>
  );
}

/* ---------------------------------- panels --------------------------------- */

function ChatPanel() {
  return (
    <div className="flex h-full min-h-[400px] sm:min-h-[440px]">
      {/* Sidebar */}
      <aside className="hidden w-44 shrink-0 flex-col gap-1 border-r border-line p-3 md:flex">
        <span className="rounded-xl bg-inverse px-3 py-2 text-center text-[12px] font-black text-on-inverse">
          + New chat
        </span>
        <p className="mt-3 px-1 font-mono text-[9.5px] font-bold tracking-[0.16em] text-subtle uppercase">
          Recent
        </p>
        {["Fix flaky CI test", "Quarterly report notes", "Regex helper"].map((t, i) => (
          <span
            key={t}
            className={`truncate rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ${
              i === 0 ? "bg-surface-hover text-fg" : "text-muted"
            }`}
          >
            {t}
          </span>
        ))}
        <div className="mt-auto space-y-1 border-t border-line pt-3">
          {["Skills", "Image Studio", "Sandbox"].map((t) => (
            <span key={t} className="block truncate px-2.5 py-1.5 font-mono text-[11px] font-bold text-subtle">
              {t}
            </span>
          ))}
        </div>
      </aside>

      {/* Conversation */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <p className="truncate text-[13px] font-black">Fix flaky CI test</p>
          <span className="glass-pill inline-flex shrink-0 items-center px-2 py-0.5 font-mono text-[10px] font-bold text-muted">
            Thinking
          </span>
        </div>

        <div className="flex-1 space-y-4 px-4 py-4">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-inverse px-3.5 py-2.5 text-[13px] leading-snug font-semibold text-on-inverse">
              Why does this test pass locally but fail in CI?
            </p>
          </div>
          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
              <span className="thinking-orb" aria-hidden />
              Thought for 3s
            </span>
            <p className="text-[13px] leading-relaxed font-semibold text-muted">
              Timezone drift — CI runs <span className="font-mono text-[12px] text-fg">TZ=UTC</span>{" "}
              and the assertion crosses midnight in local time. Pin the timezone and the test
              stops depending on where it runs:
            </p>
            <div className="rounded-xl border border-line bg-[var(--code-bg)] px-3 py-2.5 font-mono text-[11.5px] leading-relaxed font-bold">
              <p>
                <span className="text-[var(--tok-keyword)]">process.env</span>
                <span className="text-[var(--tok-punct)]">.TZ = </span>
                <span className="text-[var(--tok-string)]">&quot;UTC&quot;</span>
                <span className="text-[var(--tok-punct)]">;</span>
              </p>
              <p className="text-[var(--tok-comment)]"># vitest.config.ts → test.env.TZ = &quot;UTC&quot;</p>
            </div>
            <p className="border-l-2 border-line-strong pl-3 font-mono text-[11px] leading-relaxed text-subtle">
              &gt; Step 1/2: locate the assertion — verified
            </p>
          </div>
        </div>

        <Composer />
      </div>
    </div>
  );
}

function SkillsPanel() {
  return (
    <div className="flex h-full min-h-[400px] flex-col px-4 py-4 sm:min-h-[440px] sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[15px] font-black">Skills</p>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Shape how replies are written — permissions listed before enable.
          </p>
        </div>
        <span className="glass-pill font-mono text-[10.5px] font-bold">3 of 3 selected</span>
      </div>

      <div className="mt-4 grid flex-1 content-start gap-2 sm:grid-cols-2">
        {SKILLS.map((skill) => (
          <div
            key={skill.name}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors duration-300 ${
              skill.on ? "border-line-strong bg-surface-hover" : "border-line bg-surface-solid"
            }`}
          >
            <span
              aria-hidden
              className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-black ${
                skill.on ? "border-transparent bg-inverse text-on-inverse" : "border-line-strong text-transparent"
              }`}
            >
              ✓
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-bold">{skill.name}</span>
              <span className="block font-mono text-[10px] font-bold tracking-wider text-subtle uppercase">
                {skill.cat}
              </span>
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
        Up to 3 active per chat · 10 built-in
      </p>
    </div>
  );
}

function StudioPanel() {
  return (
    <div className="flex h-full min-h-[400px] flex-col px-4 py-4 sm:min-h-[440px] sm:px-5">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-inverse px-3 py-1.5 font-mono text-[10.5px] font-bold text-on-inverse">
          Create
        </span>
        <span className="rounded-full border border-line px-3 py-1.5 font-mono text-[10.5px] font-bold text-muted">
          Edit
        </span>
        <span className="ml-auto font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
          Private gallery
        </span>
      </div>

      <div className="mt-3.5 flex items-center gap-2 rounded-2xl glass-input px-3.5 py-2.5">
        <span className="flex-1 truncate text-[13px] font-semibold text-fg">
          A neon city in the rain, cinematic
        </span>
        <span className="shrink-0 rounded-xl bg-inverse px-3 py-1.5 text-[12px] font-black text-on-inverse">
          Generate
        </span>
      </div>

      <div className="mt-4 grid flex-1 grid-cols-2 content-start gap-3 sm:grid-cols-3">
        <div className="col-span-2 aspect-[16/9] rounded-2xl border border-line bg-[linear-gradient(135deg,#1e1b4b_0%,#6d28d9_45%,#0ea5e9_100%)] sm:col-span-1 sm:aspect-square" />
        <div className="aspect-square rounded-2xl border border-line bg-[linear-gradient(160deg,#0f172a_0%,#334155_50%,#f59e0b_120%)]" />
        <div className="aspect-square rounded-2xl border border-line bg-[linear-gradient(200deg,#11141b_0%,#7c3aed_60%,#f472b6_130%)]" />
      </div>

      <p className="mt-3.5 font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
        Download · edit again · attach to a chat
      </p>
    </div>
  );
}

function SandboxPanel() {
  return (
    <div className="grid h-full min-h-[400px] gap-3 px-4 py-4 sm:min-h-[440px] sm:grid-cols-2 sm:px-5">
      {/* Terminal */}
      <div className="flex min-w-0 flex-col rounded-2xl border border-line bg-[var(--code-bg)] p-3.5 font-mono text-[11.5px] leading-relaxed font-bold">
        <p className="text-[var(--tok-comment)]"># isolated workspace · allowed commands only</p>
        <p className="mt-2">
          <span className="text-[var(--tok-function)]">$</span> ls
        </p>
        <p className="text-[var(--tok-punct)]">index.html styles.css app.js</p>
        <p className="mt-1.5">
          <span className="text-[var(--tok-function)]">$</span> node app.js
        </p>
        <p className="text-[var(--tok-string)]">server listening on :4173</p>
        <p className="mt-1.5">
          <span className="text-[var(--tok-function)]">$</span> grep -n TODO app.js
        </p>
        <p className="text-[var(--tok-number)]">12: // TODO: retry on 503</p>
        <p className="mt-1.5">
          <span className="text-[var(--tok-function)]">$</span> <span className="term-cursor" aria-hidden />
        </p>
      </div>

      {/* Live preview */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface-solid">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <span className="flex gap-1" aria-hidden>
            <span className="size-1.5 rounded-full bg-line-strong" />
            <span className="size-1.5 rounded-full bg-line-strong" />
            <span className="size-1.5 rounded-full bg-line-strong" />
          </span>
          <span className="truncate rounded-md bg-surface-hover px-2 py-0.5 font-mono text-[10px] font-bold text-subtle">
            localhost:4173
          </span>
        </div>
        <div className="relative flex-1 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_srgb,var(--accent)_28%,transparent),transparent_55%),radial-gradient(circle_at_75%_80%,color-mix(in_srgb,var(--accent)_16%,transparent),transparent_60%),var(--bg)]">
          <div className="absolute inset-3 rounded-xl border border-line bg-surface-solid/70 backdrop-blur-sm">
            <p className="p-3 font-mono text-[10.5px] font-bold tracking-wider text-subtle uppercase">
              live preview · your code, running
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

const PANELS: Record<(typeof TABS)[number]["id"], () => React.JSX.Element> = {
  chat: ChatPanel,
  skills: SkillsPanel,
  studio: StudioPanel,
  sandbox: SandboxPanel,
};

/* --------------------------------- section --------------------------------- */

export function WorkspaceExplorer() {
  const [active, setActive] = useState<(typeof TABS)[number]["id"]>("chat");
  const Active = PANELS[active];

  const onKeyDown = (event: React.KeyboardEvent) => {
    const index = TABS.findIndex((t) => t.id === active);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    setActive(TABS[next]!.id);
    document.getElementById(`workspace-tab-${TABS[next]!.id}`)?.focus();
  };

  return (
    <>
      {/* Tabs */}
      <div className="flex justify-center">
        <div
          role="tablist"
          aria-label="Workspace surfaces"
          onKeyDown={onKeyDown}
          className="glass flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1.5"
        >
          {TABS.map((tab) => {
            const selected = tab.id === active;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                id={`workspace-tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls="workspace-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(tab.id)}
                className={`tap inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 font-extrabold whitespace-nowrap transition-[background-color,color,box-shadow] duration-300 ease-premium sm:px-4 ${
                  selected
                    ? "bg-inverse text-on-inverse shadow-glow"
                    : "text-muted hover:bg-surface-hover hover:text-fg"
                }`}
              >
                <Icon weight="bold" className="size-4" aria-hidden />
                <span className="text-[13px]">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Window */}
      <Reveal className="mx-auto mt-8 w-full max-w-5xl">
        <div className="glass-panel overflow-hidden rounded-[1.75rem] p-1.5 shadow-[var(--glass-shadow-elevated)]">
          <WindowBar slug={TABS.find((t) => t.id === active)!.slug} />
          <div
            id="workspace-panel"
            role="tabpanel"
            aria-labelledby={`workspace-tab-${active}`}
            className="overflow-hidden rounded-[1.4rem] border border-line bg-bg"
          >
            <m.div
              key={active}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
            >
              <Active />
            </m.div>
          </div>
        </div>
      </Reveal>
    </>
  );
}
