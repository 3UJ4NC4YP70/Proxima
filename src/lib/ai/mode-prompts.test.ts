/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { MODE_GUIDANCE, modeSystemPrompt } from "./mode-prompts";
import { CHAT_MODES } from "./modes";

describe("modeSystemPrompt", () => {
  it("defines meaningful guidance for every selectable mode", () => {
    for (const mode of CHAT_MODES) {
      expect(MODE_GUIDANCE[mode]).toContain(`Mode: ${mode[0]!.toUpperCase()}${mode.slice(1)}`);
      expect(MODE_GUIDANCE[mode].length).toBeGreaterThan(80);
    }
  });

  it("makes Thinking explicitly sequential instead of Fast-like", () => {
    const thinking = modeSystemPrompt("Base prompt.", "thinking");
    expect(thinking).toContain("Base prompt.");
    expect(thinking).toContain("Work through the problem in explicit ordered steps");
    expect(thinking).toContain("instead of answering like Fast mode");
    expect(thinking).toContain("Take the time needed to reason privately and verify the result before answering.");
    expect(thinking).toContain("Keep the working private.");
  });

  it("keeps Fast immediate and keeps private reasoning out of public milestones", () => {
    expect(MODE_GUIDANCE.fast).toContain("Answer immediately");
    expect(MODE_GUIDANCE.fast).not.toContain("ordered steps");
    for (const mode of CHAT_MODES) {
      expect(MODE_GUIDANCE[mode]).not.toMatch(/raw reasoning|chain.of.thought|private reasoning/i);
    }
  });

  it("does not let optional mode guidance remove base instructions", () => {
    expect(modeSystemPrompt("  Base prompt.  ", "analyze")).toMatch(/^Base prompt\./);
    expect(modeSystemPrompt("  Base prompt.  ", "analyze")).toContain(MODE_GUIDANCE.analyze);
  });
});
