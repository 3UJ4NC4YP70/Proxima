/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { DrawnRule, Reveal } from "./home-motion";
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
    <section id="how" aria-labelledby="how-title" className="px-band px-band--deep px-top-rule">
      <div className="px-wrap">
        <Reveal>
          <p className="px-label">
            <b>04</b>
            <span>How it works</span>
          </p>
          <h2 id="how-title" className="px-display mt-5">
            Ready in three steps.
          </h2>
          <p className="px-body mt-4">From arriving here to your first answer in under a minute.</p>
        </Reveal>

        <Reveal delay={0.1}>
          <ol className="px-process">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="px-process-step">
                <div className="px-process-num" aria-hidden="true">
                  0{i + 1}
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <DrawnRule />
        </Reveal>
      </div>
    </section>
  );
}
