/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Stagger, StaggerItem } from "@/components/motion/primitives";
import { site } from "@/lib/site";

const CAPABILITIES = [
  {
    title: "Debugging",
    text: `Paste the error and the file. ${site.shortName} finds the cause and patches it.`,
    tag: "Stack traces · edge cases",
  },
  {
    title: "Code review",
    text: "Reads your diff like a senior reviewer: naming, safety, missing tests.",
    tag: "Python · TypeScript · SQL",
  },
  {
    title: "Refactors",
    text: "Turns one 200-line function into five you can actually name.",
    tag: "Small steps · no behaviour change",
  },
  {
    title: "Data modelling",
    text: "Designs schemas and queries that still make sense a year later.",
    tag: "Postgres · Prisma · indexes",
  },
  {
    title: "Voice input",
    text: "Speak the question on your phone. Edit it, then send.",
    tag: "Chrome · Edge · Safari",
  },
  {
    title: "File context",
    text: "Attach text and code files and ask about your actual code.",
    tag: "Up to 3 files · 100 KB each",
  },
];

export function Skills() {
  return (
    <section id="skills" aria-labelledby="skills-title" className="px-section px-rule-top px-5 sm:px-8">
      <div data-reveal className="px-wrap">
        <p className="px-index">
          <strong>02</strong>
          <span>Capabilities</span>
        </p>
        <h2 id="skills-title" className="px-title">
          Six things, <em>done well.</em>
        </h2>
        <p className="px-lead">
          The six jobs {site.shortName} does every day — done properly, with nothing padded in.
        </p>
      </div>

      <Stagger className="px-wrap px-cap-list">
        {CAPABILITIES.map(({ title, text, tag }, i) => (
          <StaggerItem key={title}>
            <article className="px-cap-row">
              <span className="px-cap-num">0{i + 1}</span>
              <h3 className="px-cap-name">{title}</h3>
              <p className="px-cap-desc">{text}</p>
              <p className="px-cap-tag">{tag}</p>
            </article>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}
