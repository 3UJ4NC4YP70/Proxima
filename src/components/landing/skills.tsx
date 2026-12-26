/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import {
  Bug,
  Database,
  GitBranch,
  ImageSquare,
  Microphone,
  Paperclip,
  ShieldCheck,
} from "@phosphor-icons/react/ssr";
import { Stagger, StaggerItem } from "@/components/motion/primitives";
import { site } from "@/lib/site";
import { SectionHeading } from "./magnetic";
import { Tilt } from "./tilt";

type Capability = {
  icon: typeof Bug;
  title: string;
  /** What it does — the mechanics. */
  text: string;
  /** Why it matters — the practical payoff. */
  why: string;
  tag: string;
  /** Featured card spans two columns and carries a mini visual. */
  featured?: boolean;
  wide?: boolean;
};

const CAPABILITIES: Capability[] = [
  {
    icon: Bug,
    title: "Debugging",
    text: "Paste the stack trace and the file it came from. Proxima names the root cause first, then shows the patch — including the edge case that would have bitten you next.",
    why: "A fix you understand beats a fix you paste.",
    tag: "Stack traces · flaky tests · race conditions",
    featured: true,
  },
  {
    icon: ShieldCheck,
    title: "Code review",
    text: "Reads your diff the way a senior reviewer would — naming, safety, missing tests, silent edge cases — then ranks what to change first.",
    why: "Catches the comment you'd have written in review, before the review.",
    tag: "Python · TypeScript · SQL",
  },
  {
    icon: GitBranch,
    title: "Refactors",
    text: "Turns one 200-line function into five you can actually name, in small steps that never change behaviour.",
    why: "Small steps mean you can read every hunk before you commit it.",
    tag: "Small steps · no behaviour change",
  },
  {
    icon: Database,
    title: "Data modelling",
    text: "Designs schemas, indexes and queries that still make sense a year later — and states the trade-off in one line.",
    why: "Schema decisions are the expensive ones to reverse.",
    tag: "Postgres · Prisma · indexes",
  },
  {
    icon: Microphone,
    title: "Voice input",
    text: "Speak the question on your phone, fix the transcript, send it. Finished answers can be read back in a natural or on-device voice.",
    why: "Half of real usage happens away from a keyboard.",
    tag: "Chrome · Edge · Safari",
  },
  {
    icon: ImageSquare,
    title: "Image understanding",
    text: "Attach a screenshot and ask what's wrong — a layout bug, a chart, a design. A vision-capable model reads it, and says so plainly when one isn't configured.",
    why: "UI problems are easier to show than to type out.",
    tag: "Vision model · honest fallback",
  },
  {
    icon: Paperclip,
    title: "File context",
    text: "Attach up to three text or code files — 100 KB each — and ask about what's actually in them. Files are read to compose the reply and never stored.",
    why: "Answers about your code, not about a similar snippet from someone else's project.",
    tag: "3 files × 100 KB · never stored",
    wide: true,
  },
];

/** Small "trace → fix" sketch on the featured card. Decorative only. */
function TraceVisual() {
  return (
    <div className="mt-6 space-y-1.5 rounded-2xl border border-line bg-[var(--code-bg)] px-4 py-3.5 font-mono text-[11.5px] leading-relaxed font-bold">
      <p className="text-[var(--tok-tag)]">✗ TypeError: cannot read &quot;id&quot; of undefined</p>
      <p className="text-[var(--tok-comment)]">at resolveSession (auth.ts:42)</p>
      <p className="pt-1 text-[var(--tok-string)]">→ const id = session?.id ?? redirect(&quot;/login&quot;)</p>
    </div>
  );
}

function Card({ capability: c }: { capability: Capability }) {
  const Icon = c.icon;
  // Featured always takes the full row; the wide file-context card joins it
  // on large screens only (two-up on tablets keeps the rows even).
  const span = c.featured ? "md:col-span-2 lg:col-span-2" : c.wide ? "lg:col-span-2" : "";

  const body = (
    <article
      className={`spotlight halo-card group flex h-full flex-col rounded-3xl classy-card p-6 transition-[transform,border-color] duration-500 ease-premium hover:-translate-y-1 hover:border-line-strong sm:p-7`}
    >
      <div className="flex size-12 items-center justify-center rounded-2xl border border-line bg-bg transition-[transform,border-color,box-shadow] duration-500 ease-premium group-hover:scale-105 group-hover:border-line-strong group-hover:shadow-glow">
        <Icon
          weight="bold"
          className="size-6 transition-transform duration-500 ease-premium group-hover:-rotate-6"
          aria-hidden
        />
      </div>
      <h3 className="mt-6 text-xl font-black tracking-tight">{c.title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">{c.text}</p>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        <span className="font-black text-fg">Why it matters.</span> {c.why}
      </p>
      {c.featured && <TraceVisual />}
      <p className="mt-auto pt-5 font-mono text-[11px] font-semibold text-subtle">{c.tag}</p>
    </article>
  );

  // The featured card leans subtly toward the pointer; the rest lift on hover.
  return (
    <StaggerItem className={span}>
      {c.featured ? <Tilt className="h-full">{body}</Tilt> : body}
    </StaggerItem>
  );
}

export function Skills() {
  return (
    <section id="skills" aria-labelledby="skills-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading
        id="skills-title"
        eyebrow="Capabilities"
        title="Seven jobs, done properly."
        text={`The work ${site.shortName} performs day in and day out — with the practical detail of what each one actually gives you.`}
      />
      <Stagger className="mx-auto mt-14 grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {CAPABILITIES.map((capability) => (
          <Card key={capability.title} capability={capability} />
        ))}
      </Stagger>
    </section>
  );
}
