/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { site } from "@/lib/site";

const STEPS = [
  {
    title: "Sign in with Google",
    text: "One tap. No new password to remember.",
  },
  {
    title: `Tell ${site.shortName} about you`,
    text: "Your name and age, so answers fit you. Takes ten seconds.",
  },
  {
    title: "Ask anything",
    text: "Replies stream in live. Every chat is saved to your account, on every device.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="px-section px-rule-top px-5 sm:px-8">
      <div className="px-wrap">
        <div data-reveal>
          <p className="px-index">
            <strong>03</strong>
            <span>How it works</span>
          </p>
          <h2 id="how-title" className="px-title">
            Ready in <em>three steps.</em>
          </h2>
          <p className="px-lead">From landing here to your first answer in under a minute.</p>
        </div>

        <ol className="px-steps">
          {STEPS.map(({ title, text }, i) => (
            <li
              key={title}
              data-reveal
              style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
              className="px-step glass-card hover:border-[var(--glass-border-strong)]"
            >
              <div className="px-step-num" aria-hidden="true">
                0{i + 1}
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
