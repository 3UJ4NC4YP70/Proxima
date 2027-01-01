/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { site } from "@/lib/site";
import { SectionMark } from "./section-mark";

/**
 * Six capabilities, drawn as a ledger — not as six rounded cards in a row.
 *
 * The grid here is the page's own: a numbered index column, a name column, a
 * description column and a technical note on the right. Rows are separated by
 * hairlines, and hovering a row draws a single accent rule across its top edge
 * (`.ledger-row`). The composition says "this is the spec sheet of the
 * instrument"; six identical cards would have said "we had six things".
 */
const CAPABILITIES = [
  {
    title: "Debugging",
    text: "Paste the error and the file it came from. Proxima finds the cause and patches it.",
    note: "stack traces · edge cases",
  },
  {
    title: "Code review",
    text: "Reads a diff the way a senior reviewer does: naming, safety, and the tests nobody wrote.",
    note: "TypeScript · Python · SQL",
  },
  {
    title: "Refactors",
    text: "Turns one 200-line function into five you can actually name, without changing behaviour.",
    note: "small steps",
  },
  {
    title: "Data modelling",
    text: "Schemas and queries that still make sense a year later, with the indexes they need.",
    note: "Postgres · Prisma",
  },
  {
    title: "Voice",
    text: "Ask out loud on a phone, edit the words it heard, then send. Replies can be spoken back.",
    note: "hands-free",
  },
  {
    title: "File context",
    text: "Attach the real file and ask about the real code — three text files, read in full.",
    note: "100 KB each · never stored",
  },
] as const;

export function Skills() {
  return (
    <section
      id="capabilities"
      aria-labelledby="capabilities-title"
      className="cv-auto px-6 py-24 sm:px-10 sm:py-32"
    >
      <div className="ruled mx-auto max-w-[1240px] px-0 sm:px-10">
        <SectionMark
          index="01"
          id="capabilities-title"
          label="Capabilities"
          title="Six jobs, done properly."
          text={`The work ${site.shortName} is actually built for. Each one is a real feature, not a roadmap promise.`}
        />

        <ol className="mt-14 border-b border-line">
          {CAPABILITIES.map((item, i) => (
            <li key={item.title} className="ledger-row group border-t border-line">
              <div className="grid grid-cols-12 items-baseline gap-x-6 gap-y-2 py-6 sm:py-7">
                <span className="measure col-span-2 text-subtle transition-colors duration-300 group-hover:text-[var(--accent-text)] sm:col-span-1">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="col-span-10 text-[17px] font-medium tracking-tight sm:col-span-3 sm:text-lg">
                  {item.title}
                </h3>
                <p className="col-span-12 text-[14.5px] leading-relaxed text-pretty text-muted sm:col-span-5">
                  {item.text}
                </p>
                <p className="measure col-span-12 text-subtle sm:col-span-3 sm:text-right">{item.note}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
