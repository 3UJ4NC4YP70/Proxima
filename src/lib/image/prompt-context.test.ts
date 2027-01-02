/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { chatImageSubject, expandChatImagePrompt } from "./prompt-context";

const nuclearChat = [
  { role: "user" as const, content: "what is nuclear" },
  {
    role: "assistant" as const,
    content:
      "Nuclear power is energy released from splitting atoms. It is used to generate electricity in power plants around the world.",
  },
];

describe("expandChatImagePrompt", () => {
  it("grounds a referential follow-up in the conversation subject", () => {
    const expanded = expandChatImagePrompt("make example picture", nuclearChat);
    expect(expanded).toContain("nuclear");
    expect(expanded).toContain("make example picture");
  });

  it("leaves a detailed, self-contained prompt untouched", () => {
    const prompt = "A red sports car driving through a desert at sunset, cinematic photograph";
    expect(expandChatImagePrompt(prompt, nuclearChat)).toBe(prompt);
  });

  it("leaves the prompt untouched with no conversation history", () => {
    expect(expandChatImagePrompt("make example picture", [])).toBe("make example picture");
  });

  it("falls back to the assistant's opening sentence without a what-is question", () => {
    const recent = [
      {
        role: "assistant" as const,
        content: "Photosynthesis is how plants turn sunlight into food. It happens inside chloroplasts.",
      },
    ];
    const expanded = expandChatImagePrompt("draw a picture of that", recent);
    expect(expanded).toContain("Photosynthesis is how plants turn sunlight into food");
  });

  it("extracts the subject of a what-is question", () => {
    expect(chatImageSubject(nuclearChat)).toBe("nuclear");
  });
});
