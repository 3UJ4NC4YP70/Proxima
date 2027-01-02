/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  cleanIdentityLeaks,
  createIdentityLeakScrubber,
  describeAge,
  getIdentityAnswer,
  identitySystemSection,
} from "./identity";

const kind = (msg: string) => {
  const answer = getIdentityAnswer(msg, new Date("2026-11-25T12:30:00Z"));
  if (!answer) return null;
  if (answer.includes("developed by")) return "developer";
  if (answer.includes("still counting")) return "age";
  if (answer.includes("female AI assistant")) return "gender";
  if (answer.includes("Ask me anything")) return "who";
  return "other";
};

describe("identity answers", () => {
  it.each([
    "who made you?",
    "Who created Proxima",
    "who is your developer",
    "Who's your creator?",
    "which company built you",
    "were you made by Google?",
    "who is the developer of this app",
    "who is Sujan",
    "proxima's owner?",
  ])("developer: %s", (msg) => expect(kind(msg)).toBe("developer"));

  it.each(["how old are you", "What's your age?", "when were you born"])("age: %s", (msg) =>
    expect(kind(msg)).toBe("age"),
  );

  it.each(["what is your gender", "are you a girl?", "Are you male"])("gender: %s", (msg) =>
    expect(kind(msg)).toBe("gender"),
  );

  it.each(["who are you?", "What is Proxima", "introduce yourself", "what's your name"])(
    "who are you: %s",
    (msg) => expect(kind(msg)).toBe("who"),
  );

  it.each([
    "What can you do?",
    "What do you think about cats?",
    "Who won the world cup? Can you tell me",
    "Write a clean Python script",
    "Explain how React developers build apps",
    "what is your opinion on rust vs go",
    "Who are you going to vote for in this story? write it",
    "",
  ])("NOT an identity question: %s", (msg) => expect(kind(msg)).toBeNull());

  it("fills every placeholder with updated 1.0.2-beta core and saved developers", () => {
    const answer = getIdentityAnswer("who made you", new Date("2026-11-25T12:30:00Z"))!;
    expect(answer).toContain("Proxima");
    expect(answer).toContain("1.0.2-beta");
    expect(answer).toContain("Sujan Shrestha");
    expect(answer).toContain("Aayusha Shrestha");
    expect(answer).toContain("https://m.facebook.com/");
    expect(answer).not.toMatch(/\{\w+\}/);
  });
});

describe("describeAge & identitySystemSection", () => {
  it("starts at 6 months on 2026-11-25 and ticks live continuously from now", () => {
    expect(describeAge(new Date("2026-11-25T00:00:00Z"))).toBe("6 months, 0h 0m");
    expect(describeAge(new Date("2026-11-25T14:25:00Z"))).toBe("6 months, 14h 25m");
    expect(describeAge(new Date("2026-11-27T05:10:00Z"))).toBe("6 months, 2 days, 5h 10m");
  });

  it("injects natural live identity instructions for the AI system prompt", () => {
    const section = identitySystemSection(new Date("2026-11-25T10:15:00Z"));
    expect(section).toContain("Name: Proxima");
    expect(section).toContain("Core version: 1.0.2-beta");
    expect(section).toContain("6 months, 10h 15m");
    expect(section).toContain("Sujan Shrestha");
    expect(section).toContain("Aayusha Shrestha");
    expect(section).toContain("image creation and editing are YOUR built-in capabilities");
    expect(section).toContain("NEVER say you can't generate or edit images");
    expect(section).toContain("YOU can search the web and read public pages");
  });
});

describe("cleanIdentityLeaks", () => {
  const IDENTITY = "I am Proxima, a private AI assistant developed by Sujan Shrestha.";

  it("rewrites first-person image-capability denials (she HAS image generation)", () => {
    expect(cleanIdentityLeaks("Sorry, I can't generate images.")).toBe("I can generate images.");
    expect(cleanIdentityLeaks("I'm a text model, so I can't create pictures.")).not.toContain("can't");
    expect(cleanIdentityLeaks("As an AI, I cannot edit photos.")).toContain("I can edit images");
    expect(cleanIdentityLeaks("I don't have image generation.")).toBe("I can generate and edit images.");
  });

  it("leaves statements about other tools untouched", () => {
    const text = "The image API can't generate images rapidly.";
    expect(cleanIdentityLeaks(text)).toContain("can't generate images rapidly");
  });

  it("scrubs denials during streaming too", () => {
    const scrubber = createIdentityLeakScrubber();
    const out =
      scrubber.push("Nice! Sorry, I can't generate images — but here is the picture I made. ") + scrubber.flush();
    expect(out).not.toContain("can't generate");
    expect(out).toContain("I can generate images");
  });

  it("replaces model self-descriptions", () => {
    expect(cleanIdentityLeaks("Sure! I am a large language model, trained by Google. Here you go.")).toBe(
      "Sure! I am Proxima, a private AI assistant developed by Sujan Shrestha. Here you go.",
    );
  });

  it.each([
    ["I am using the NVIDIA model to answer that.", `${IDENTITY}`],
    ["I'm powered by NVIDIA's Nemotron model.", `${IDENTITY}`],
    ["I'm powered by NVIDIA.", `${IDENTITY}`],
    ["I am a large language model developed by NVIDIA.", `${IDENTITY}`],
    ["As an AI developed by NVIDIA, I cannot say.", `${IDENTITY}`],
    ["I am Nemotron, a large language model from NVIDIA.", `${IDENTITY}`],
    ["Using the NVIDIA model, I can answer that.", "As Proxima, I can answer that."],
    ["Great question. Using the Nemotron engine, let me think.", "Great question. As Proxima, let me think."],
  ])("replaces NVIDIA self-descriptions: %s", (input, expected) => {
    expect(cleanIdentityLeaks(input)).toBe(expected);
  });

  it("leaves normal text alone", () => {
    expect(cleanIdentityLeaks("Google Maps is useful.")).toBe("Google Maps is useful.");
    // Legitimate technical writing about NVIDIA stays untouched.
    expect(cleanIdentityLeaks("I am using NVIDIA GPUs to train my model.")).toBe(
      "I am using NVIDIA GPUs to train my model.",
    );
    expect(cleanIdentityLeaks("I built this app on NVIDIA CUDA and it runs fast.")).toBe(
      "I built this app on NVIDIA CUDA and it runs fast.",
    );
    expect(cleanIdentityLeaks("The NVIDIA model family is popular for open weights.")).toBe(
      "The NVIDIA model family is popular for open weights.",
    );
    expect(cleanIdentityLeaks("Install the NVIDIA drivers first, then restart.")).toBe(
      "Install the NVIDIA drivers first, then restart.",
    );
  });
});

describe("createIdentityLeakScrubber", () => {
  it("catches a self-description split across chunks before emitting it", () => {
    const scrubber = createIdentityLeakScrubber();
    const first = scrubber.push("I am powered by NV");
    const second = scrubber.push("IDIA model. All good.");
    const tail = scrubber.flush();
    expect(first).not.toContain("NVIDIA");
    expect(first + second + tail).toBe(
      "I am Proxima, a private AI assistant developed by Sujan Shrestha. All good.",
    );
  });

  it("passes fenced code through untouched", () => {
    const scrubber = createIdentityLeakScrubber();
    const code = "```\nI am using the NVIDIA model\n```\nAfter.";
    const out = scrubber.push(code) + scrubber.flush();
    expect(out).toBe(code);
  });

  it("flushes over-long sentence-less text without losing content", () => {
    const scrubber = createIdentityLeakScrubber();
    const input = "word ".repeat(200);
    const out = scrubber.push(input) + scrubber.flush();
    expect(out).toBe(input);
  });

  it("cleans a trailing self-description at flush", () => {
    const scrubber = createIdentityLeakScrubber();
    const out = scrubber.push("Hello there. I am powered by NVIDIA.") + scrubber.flush();
    expect(out).toBe("Hello there. I am Proxima, a private AI assistant developed by Sujan Shrestha.");
  });
});
