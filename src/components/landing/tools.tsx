/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import {
  Brain,
  DownloadSimple,
  ImageSquare,
  Microphone,
  Plus,
  PuzzlePiece,
  TerminalWindow,
} from "@phosphor-icons/react/ssr";
import { Reveal } from "@/components/motion/primitives";
import { SectionHeading } from "./magnetic";

/**
 * Tools & productivity as an asymmetric bento of native <details> panels —
 * they open one-by-one, work without JavaScript, and reuse the FAQ's
 * open/close animation so accordions feel like one control everywhere.
 */

type Tool = {
  icon: typeof Brain;
  title: string;
  oneLiner: string;
  detail: string;
  fact: string;
  /** Grid span on md+ (the bento rhythm: 4+2 / 2+2+2 / 6). */
  span: string;
};

const TOOLS: Tool[] = [
  {
    icon: PuzzlePiece,
    title: "Skills marketplace",
    oneLiner: "Ten built-in skills steer how a reply is written.",
    detail: "Install what you need, enable up to three per chat, and read each skill's exact permissions — what it can see and what it composes — before it runs. Categories cover coding, research, writing, math, data, documents, productivity, creative work, images and developer tooling.",
    fact: "10 skills · 3 active per chat · permissions listed",
    span: "md:col-span-4",
  },
  {
    icon: ImageSquare,
    title: "Image Studio",
    oneLiner: "Generate a picture, or change one you already have.",
    detail: "Describe the shot, pick a size and style, or edit an existing image with a follow-up instruction. Everything lands in a private gallery where you can download it, edit again, or attach it to a conversation.",
    fact: "Create · edit · gallery · use in chat",
    span: "md:col-span-2",
  },
  {
    icon: TerminalWindow,
    title: "Live sandbox",
    oneLiner: "Code from Coding mode runs in its own workspace.",
    detail: "A full-screen sandbox with a responsive live preview and a command prompt that understands ls, tree, grep, find, npm, node, pipes and redirects — bounded to four command rounds per task, always in an isolated workspace.",
    fact: "Isolated · 4 command rounds · live preview",
    span: "md:col-span-2",
  },
  {
    icon: Microphone,
    title: "Voice, both directions",
    oneLiner: "Ask with your hands, listen with your eyes closed.",
    detail: "Speak your question in browsers that support speech recognition and edit the transcript before sending. Finished answers can be read back with a girl or boy voice — natural neural quality, or on-device quality that works offline.",
    fact: "Chrome · Edge · Safari · read-aloud per reply",
    span: "md:col-span-2",
  },
  {
    icon: Brain,
    title: "Memory",
    oneLiner: "Optional memory for facts worth keeping.",
    detail: "Turn it on and Proxima saves useful facts from your conversations, then brings the relevant ones into later replies. Review, edit or delete every memory in Settings — consent lives on the server, so a page can never switch itself on.",
    fact: "Opt-in · review · edit · delete",
    span: "md:col-span-2",
  },
  {
    icon: DownloadSimple,
    title: "Export & privacy",
    oneLiner: "Your conversations leave when you say so.",
    detail: "Export any conversation as Markdown or JSON straight from the app, delete a single chat or your whole history, and rest easy knowing everything lives in a database tied only to your account.",
    fact: "Markdown · JSON · delete anytime",
    span: "md:col-span-6",
  },
];

function ToolPanel({ tool }: { tool: Tool }) {
  const Icon = tool.icon;
  return (
    <details
      className={`faq group rounded-3xl glass-card open:border-line-strong ${tool.span}`}
    >
      <summary className="flex tap cursor-pointer items-center justify-between gap-4 px-5 py-4.5 sm:px-6">
        <span className="flex min-w-0 items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-line bg-bg transition-transform duration-500 ease-premium group-hover:scale-105">
            <Icon weight="bold" className="size-5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-black tracking-tight">{tool.title}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">
              {tool.oneLiner}
            </span>
          </span>
        </span>
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line transition-colors duration-300 group-hover:bg-surface-hover"
        >
          <Plus weight="bold" className="faq-icon size-4" />
        </span>
      </summary>
      <div className="faq-body px-5 pb-5 sm:px-6 sm:pb-6">
        <p className="max-w-3xl pl-0 text-[14.5px] leading-relaxed text-muted sm:pl-14.5">
          {tool.detail}
        </p>
        <p className="mt-3 font-mono text-[11px] font-bold tracking-wider text-subtle uppercase sm:pl-14.5">
          {tool.fact}
        </p>
      </div>
    </details>
  );
}

export function Tools() {
  return (
    <section id="tools" aria-labelledby="tools-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading
        id="tools-title"
        eyebrow="Tools & productivity"
        title="Everything around the answer."
        text="The reply is the product; these are the parts that make living with it pleasant — from the skills that shape it to the export that lets you take it all with you."
        className="max-w-3xl"
      />

      <Reveal className="mx-auto mt-12 grid max-w-6xl grid-cols-1 gap-3 md:grid-cols-6">
        {TOOLS.map((tool) => (
          <ToolPanel key={tool.title} tool={tool} />
        ))}
      </Reveal>
    </section>
  );
}
