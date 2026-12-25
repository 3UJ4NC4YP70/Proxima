/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Bug, CodeBlock, Database, GitBranch, Microphone, Paperclip } from "@phosphor-icons/react/ssr";
import { Stagger, StaggerItem } from "@/components/motion/primitives";
import { site } from "@/lib/site";

const CAPABILITIES = [
  {
    icon: Bug,
    title: "Debugging",
    text: `Paste the error and the file. ${site.shortName} finds the cause and patches it.`,
    tag: "Stack traces · edge cases",
  },
  {
    icon: CodeBlock,
    title: "Code review",
    text: "Reads your diff like a senior reviewer: naming, safety, missing tests.",
    tag: "Python · TypeScript · SQL",
  },
  {
    icon: GitBranch,
    title: "Refactors",
    text: "Turns one 200-line function into five you can actually name.",
    tag: "Small steps · no behaviour change",
  },
  {
    icon: Database,
    title: "Data modelling",
    text: "Designs schemas and queries that still make sense a year later.",
    tag: "Postgres · Prisma · indexes",
  },
  {
    icon: Microphone,
    title: "Voice input",
    text: "Speak the question on your phone. Edit it, then send.",
    tag: "Hands-free",
  },
  {
    icon: Paperclip,
    title: "File context",
    text: "Attach up to three text files and ask about your actual code.",
    tag: "100 KB each · never stored",
  },
];

export function Skills() {
  return (
    <section id="skills" aria-labelledby="skills-title" className="px-section px-5 sm:px-8">
      <div data-reveal className="mx-auto max-w-6xl">
        <p className="px-eyebrow">Capabilities</p>
        <h2 id="skills-title" className="px-title">
          Six things, <em>done well.</em>
        </h2>
        <p className="px-lead">
          The six jobs {site.shortName} does every day — done properly, with nothing padded in.
        </p>
      </div>

      <Stagger className="mx-auto px-bento max-w-6xl">
        {CAPABILITIES.map(({ icon: Icon, title, text, tag }, i) => (
          <StaggerItem key={title}>
            <article className="px-card group h-full">
              <span className="px-card-index">0{i + 1}</span>
              <div className="px-card-icon">
                <Icon weight="bold" className="size-6" aria-hidden />
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
              <p className="px-card-tag">{tag}</p>
            </article>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}
