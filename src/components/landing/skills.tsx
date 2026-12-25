/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Reveal, Stagger, StaggerItem } from "./home-motion";
import { site } from "@/lib/site";

const CAPABILITIES = [
  {
    title: "Debugging",
    text: `Paste the error and the file. ${site.shortName} finds the cause and patches it.`,
    tag: "Stack traces, edge cases",
  },
  {
    title: "Code review",
    text: "Reads your diff the way a careful reviewer would: naming, safety, missing tests.",
    tag: "Python, TypeScript, SQL",
  },
  {
    title: "Refactors",
    text: "Turns one long function into a few you can actually name.",
    tag: "Small steps, no behaviour change",
  },
  {
    title: "Data modelling",
    text: "Designs schemas and queries that still make sense a year later.",
    tag: "Postgres, Prisma, indexes",
  },
  {
    title: "Voice input",
    text: "Speak the question on your phone, look it over, then send it.",
    tag: "Chrome, Edge, Safari",
  },
  {
    title: "File context",
    text: "Attach text and code files and ask about your actual code.",
    tag: "Up to 3 files, 100 KB each",
  },
];

export function Skills() {
  return (
    <section id="skills" aria-labelledby="skills-title" className="px-band px-top-rule">
      <div className="px-wrap px-cap-layout">
        <Reveal className="px-cap-intro">
          <p className="px-label">
            <b>03</b>
            <span>Capabilities</span>
          </p>
          <h2 id="skills-title" className="px-display mt-5">
            Six things,
            <br />
            done well.
          </h2>
          <p className="px-body mt-5">
            The work {site.shortName} is asked to do most often, kept small and deliberate.
          </p>
        </Reveal>

        <Stagger className="px-cap-list">
          {CAPABILITIES.map(({ title, text, tag }, i) => (
            <StaggerItem key={title}>
              <article className="px-cap-row group">
                <span className="px-cap-num">0{i + 1}</span>
                <h3 className="px-cap-name transition-transform duration-300 ease-premium group-hover:translate-x-1">
                  {title}
                </h3>
                <div>
                  <p className="px-cap-desc">{text}</p>
                  <p className="px-cap-tag">{tag}</p>
                </div>
              </article>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
