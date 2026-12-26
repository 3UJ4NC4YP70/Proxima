/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import {
  ArrowDown,
  ArrowRight,
  Brain,
  ClockCounterClockwise,
  Lightning,
  Timer,
} from "@phosphor-icons/react/ssr";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/primitives";
import { SectionHeading } from "./magnetic";

/**
 * The provider chain exactly as configured (config.json → src/lib/ai):
 * NVIDIA NIM is primary, OpenRouter answers only if the primary stalls
 * before its first word, and a reply is never stitched from two models.
 */

const FACTS = [
  {
    icon: Lightning,
    title: "Streaming, always",
    text: "Replies arrive token by token — you read while it writes, in every mode.",
  },
  {
    icon: Timer,
    title: "First-word deadline",
    text: "45s on the primary, 20s on the fallback. A silent request can't eat the whole budget.",
  },
  {
    icon: ClockCounterClockwise,
    title: "One voice per reply",
    text: "The fallback answers only before the first word — a reply is never stitched from two models.",
  },
  {
    icon: Brain,
    title: "Reasoning on a dial",
    text: "Thinking effort low · medium · high = 1,024 / 4,096 / 16,384 hidden reasoning tokens.",
  },
];

export function Models() {
  return (
    <section
      id="models"
      aria-labelledby="models-title"
      className="cv-auto relative overflow-hidden px-5 py-24 sm:px-8 sm:py-32"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute top-8 left-1/2 -z-10 size-[60vmax] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--accent)_10%,transparent)_0%,transparent_60%)] opacity-60"
      />

      <SectionHeading
        id="models-title"
        eyebrow="Model intelligence"
        title="Two providers. One steady answer."
        text="Proxima runs on NVIDIA's NIM endpoint with OpenRouter standing behind it — a chain built for one thing: you still get an answer when a provider is having a bad minute."
        className="max-w-3xl"
      />

      {/* The chain */}
      <div className="mx-auto mt-12 grid max-w-5xl items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Reveal className="glass-card rounded-3xl p-6 sm:p-7">
          <span className="inline-flex rounded-full bg-inverse px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider text-on-inverse uppercase">
            Primary
          </span>
          <h3 className="mt-4 text-2xl font-black tracking-tight">NVIDIA NIM</h3>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
            Everyday chat, careful reasoning and complete code — streamed from NVIDIA&apos;s
            hosted endpoint.
          </p>
          <dl className="mt-5 space-y-2.5 border-t border-line pt-4 font-mono text-[11.5px] leading-relaxed">
            <div>
              <dt className="inline font-bold text-subtle">chat · </dt>
              <dd className="inline break-all font-bold text-fg">nvidia/nemotron-3.5-lightning-30b-a3b</dd>
            </div>
            <div>
              <dt className="inline font-bold text-subtle">vision · </dt>
              <dd className="inline break-all font-bold text-fg">
                nvidia/nemotron-3-nano-omni-30b-a3b-reasoning
              </dd>
            </div>
          </dl>
        </Reveal>

        {/* Handoff */}
        <div
          aria-hidden
          className="flex items-center justify-center gap-2 px-2 lg:flex-col lg:gap-2.5 lg:px-0"
        >
          <ArrowRight weight="bold" className="hidden size-5 text-subtle lg:block" />
          <ArrowDown weight="bold" className="size-5 text-subtle lg:hidden" />
          <span className="font-mono text-[9.5px] font-bold tracking-[0.14em] text-subtle uppercase lg:max-w-[7.5rem] lg:text-center">
            if the first word stalls
          </span>
        </div>

        <Reveal delay={0.1} className="glass-card rounded-3xl p-6 sm:p-7">
          <span className="inline-flex rounded-full border border-line-strong px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider text-muted uppercase">
            Fallback
          </span>
          <h3 className="mt-4 text-2xl font-black tracking-tight">OpenRouter</h3>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
            Steps in only when the primary produces nothing before its deadline — one short
            delay instead of an error.
          </p>
          <dl className="mt-5 space-y-2.5 border-t border-line pt-4 font-mono text-[11.5px] leading-relaxed">
            <div>
              <dt className="inline font-bold text-subtle">chat · </dt>
              <dd className="inline break-all font-bold text-fg">
                nvidia/nemotron-3.5-lightning:free
              </dd>
            </div>
            <div>
              <dt className="inline font-bold text-subtle">window · </dt>
              <dd className="inline font-bold text-fg">first-token only, never mid-reply</dd>
            </div>
          </dl>
        </Reveal>
      </div>

      {/* Facts */}
      <Stagger className="mx-auto mt-4 grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FACTS.map(({ icon: Icon, title, text }) => (
          <StaggerItem key={title}>
            <div className="spotlight halo-card h-full rounded-3xl classy-card p-5">
              <Icon weight="bold" className="size-5 text-accent" aria-hidden />
              <h3 className="mt-3 text-[15px] font-black tracking-tight">{title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{text}</p>
            </div>
          </StaggerItem>
        ))}
      </Stagger>

      <Reveal className="mx-auto mt-8 max-w-3xl text-center">
        <p className="font-mono text-[11px] leading-relaxed font-bold tracking-[0.1em] text-subtle uppercase">
          Context: 12–20 earlier turns per request · both providers configured in config.json ·
          no others wired in
        </p>
      </Reveal>
    </section>
  );
}
