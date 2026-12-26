/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { CheckCircle, ListChecks, Robot, ShieldCheck, Wrench } from "@phosphor-icons/react/ssr";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/primitives";
import { SectionHeading } from "./magnetic";

/**
 * The autonomous agent, described exactly as it runs on the server:
 * a goal becomes 1–5 ordered steps, each step may call one sandboxed tool,
 * every observation lands in a checkpoint, and the final answer is grounded
 * in what the tools really returned (see src/lib/ai/agent/*).
 */

const STAGES = [
  {
    icon: ListChecks,
    title: "Plan",
    text: "Your goal breaks into one to five ordered steps you can read before anything runs.",
  },
  {
    icon: Wrench,
    title: "Act",
    text: "Each step may call one sandboxed tool — arithmetic, JSON, units, text analysis, or a command in the isolated shell.",
  },
  {
    icon: CheckCircle,
    title: "Verify",
    text: "Every tool result is checked and written into a checkpoint, so a dropped connection resumes instead of restarting.",
  },
  {
    icon: Robot,
    title: "Answer",
    text: "The final reply is grounded strictly in what the tools actually returned — never in imagined results.",
  },
];

const TOOLS = [
  { name: "calculate", desc: "arithmetic" },
  { name: "validate_json", desc: "JSON lint" },
  { name: "convert_units", desc: "units" },
  { name: "analyze_text", desc: "word stats" },
  { name: "extract_structured", desc: "emails · urls · dates" },
  { name: "format_table", desc: "markdown tables" },
  { name: "current_time", desc: "UTC clock" },
  { name: "run_command", desc: "sandbox shell" },
];

const GUARDS = [
  "Every tool argument is validated against a strict schema — malformed calls are rejected cleanly.",
  "Destructive or gated actions cannot run without an explicit approval.",
  "Output is bounded and timeout-guarded; no tool exposes arbitrary shell or server files.",
];

export function Agents() {
  return (
    <section id="agents" aria-labelledby="agents-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading
        id="agents-title"
        eyebrow="Autonomous agent"
        title="Give it a goal. Watch it work."
        text="Prefix a message with /agent — or switch on agent mode — and Proxima plans the job, runs it one verified step at a time, and reports back with receipts."
        className="max-w-3xl"
      />

      {/* Workflow: four numbered stages, arriving in sequence */}
      <div className="mx-auto mt-14 max-w-6xl">
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STAGES.map(({ icon: Icon, title, text }, i) => (
            <StaggerItem key={title}>
              <div className="spotlight halo-card relative flex h-full flex-col rounded-3xl classy-card p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl bg-inverse text-on-inverse">
                    <Icon weight="bold" className="size-5" aria-hidden />
                    <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-line bg-surface-solid font-mono text-[10px] font-bold text-fg">
                      {i + 1}
                    </span>
                  </span>
                  <h3 className="text-lg font-black tracking-tight">{title}</h3>
                </div>
                <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{text}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>

      {/* Tools + safety, side by side */}
      <div className="mx-auto mt-6 grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <Reveal className="rounded-3xl glass-card p-6 sm:p-7">
          <div className="flex items-center gap-2.5">
            <Wrench weight="bold" className="size-5 text-accent" aria-hidden />
            <h3 className="text-lg font-black tracking-tight">The tool bench</h3>
          </div>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
            Eight read-only tools the agent can call. Each one is small, deterministic and
            sandboxed — the list is fixed on the server, so a model can never invent a tool that
            isn&apos;t there.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {TOOLS.map((tool) => (
              <li
                key={tool.name}
                className="rounded-full border border-line bg-surface-solid px-3 py-1.5 font-mono text-[11.5px] font-bold text-fg"
              >
                {tool.name}
                <span className="ml-1.5 font-normal text-subtle">{tool.desc}</span>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.1} className="rounded-3xl classy-card p-6 sm:p-7">
          <div className="flex items-center gap-2.5">
            <ShieldCheck weight="bold" className="size-5 text-accent" aria-hidden />
            <h3 className="text-lg font-black tracking-tight">Guardrails</h3>
          </div>
          <ul className="mt-4 space-y-3">
            {GUARDS.map((guard) => (
              <li key={guard} className="flex gap-2.5 text-[14px] leading-relaxed text-muted">
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                {guard}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
