/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Bug, CodeBlock, Database, GitBranch, Microphone, Paperclip } from "@phosphor-icons/react/ssr";
import { Stagger, StaggerItem } from "@/components/motion/primitives";
import { site } from "@/lib/site";
import { SectionHeading } from "./magnetic";

const CAPABILITIES = [
  {
    icon: Bug,
    title: "Debugging",
    text: `Paste an error message and ${site.shortName} explains what went wrong and suggests a fix.`,
  },
  {
    icon: CodeBlock,
    title: "Code review",
    text: "Paste a diff and Proxima checks it for bugs, unclear names and missing tests.",
  },
  {
    icon: GitBranch,
    title: "Refactors",
    text: "Ask Proxima to break a long function into smaller ones, without changing what it does.",
  },
  {
    icon: Database,
    title: "Data modelling",
    text: "Describe what you need to store and Proxima drafts the tables and the queries.",
  },
  {
    icon: Microphone,
    title: "Voice input",
    text: "Tap the microphone, say the question, check the text, then send it.",
  },
  {
    icon: Paperclip,
    title: "File context",
    text: "Attach up to three text files. Proxima reads them and answers from what is in them.",
  },
];

export function Skills() {
  return (
    <section id="skills" aria-labelledby="skills-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading
        id="skills-title"
        index="01"
        eyebrow="Capabilities"
        title="What it can do"
        text="These are the things people actually open Proxima for."
      />
      <Stagger className="mx-auto mt-14 grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {CAPABILITIES.map(({ icon: Icon, title, text }) => (
          <StaggerItem key={title}>
            <article className="group spotlight flex h-full flex-col rounded-3xl classy-card p-6 transition-[transform,border-color,box-shadow] duration-500 ease-premium hover:-translate-y-1 hover:border-line-strong sm:p-7">
              <div className="flex size-12 items-center justify-center rounded-2xl border border-line bg-bg transition-transform duration-500 ease-premium group-hover:scale-105">
                <Icon weight="bold" className="size-6" aria-hidden />
              </div>
              <h3 className="mt-6 text-xl font-black tracking-tight">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
            </article>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}
