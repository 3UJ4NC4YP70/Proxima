/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  CHAT_MODES,
  EFFORT_BUDGETS,
  DEFAULT_CHAT_MODE,
  DEFAULT_THINKING_EFFORT,
  isChatMode,
  MODE_CONFIG,
  modeModelSettings,
  resolveChatMode,
  resolveModeConfig,
} from "./modes";
import { MODE_GUIDANCE, modeSystemPrompt } from "./mode-prompts";

describe("answer modes", () => {
  it("has exactly the four documented modes, all unique", () => {
    expect(CHAT_MODES).toEqual(["thinking", "fast", "coding", "analyze"]);
    expect(new Set(CHAT_MODES).size).toBe(4);
    for (const mode of CHAT_MODES) expect(MODE_CONFIG[mode].id).toBe(mode);
  });

  it("defaults safely for missing or unknown values (old clients)", () => {
    expect(DEFAULT_CHAT_MODE).toBe("thinking");
    expect(resolveChatMode("fast")).toBe("fast");
    expect(resolveChatMode("nonsense")).toBe("thinking");
    expect(resolveChatMode(undefined)).toBe("thinking");
    expect(resolveChatMode(null, "coding")).toBe("coding");
    expect(isChatMode("analyze")).toBe(true);
    expect(isChatMode("Analyze")).toBe(false);
    expect(resolveModeConfig("nonsense").id).toBe("thinking");
  });

  it("appends the mode rules after the base prompt, so they win", () => {
    const prompt = modeSystemPrompt("You are Proxima.", "coding");
    expect(prompt.startsWith("You are Proxima.")).toBe(true);
    expect(prompt).toContain(MODE_GUIDANCE.coding);
    expect(prompt.trim().endsWith(MODE_GUIDANCE.coding.trim())).toBe(true);
    // Every mode has its own, non-empty guidance.
    for (const mode of CHAT_MODES) expect(MODE_GUIDANCE[mode].length).toBeGreaterThan(40);
  });

  it("gives fast mode less room and no private thinking", () => {
    const fast = modeModelSettings("fast");
    expect(fast.thinking).toBe(false);
    expect(fast.maxTokens).toBe(768);
    expect(MODE_CONFIG.fast.waiting).toBe("Replying");
    expect(fast.historyLimit).toBeLessThan(modeModelSettings("thinking").historyLimit);
    expect(modeModelSettings("thinking").thinking).toBe(true);
    expect(modeModelSettings("thinking").maxTokens).toBe(16_384);
    expect(modeModelSettings("coding").thinking).toBe(false);
  });

  it("scales Low / Medium / High thinking effort distinctly", () => {
    // Effort is fixed at High everywhere — clients send it, server falls back to it.
    expect(DEFAULT_THINKING_EFFORT).toBe("high");
    expect(EFFORT_BUDGETS.low).toBeLessThan(EFFORT_BUDGETS.medium);
    expect(EFFORT_BUDGETS.medium).toBeLessThan(EFFORT_BUDGETS.high);
    // Even High effort must leave room for the visible answer.
    expect(EFFORT_BUDGETS.high).toBeLessThan(modeModelSettings("thinking").maxTokens);
  });

  it("reserves coding mode's output budget for complete source files", () => {
    expect(modeModelSettings("coding").maxTokens).toBe(65_536);
    expect(modeModelSettings("coding").thinking).toBe(false);
    expect(MODE_GUIDANCE.coding).toContain('no "…"');
    expect(MODE_GUIDANCE.coding).toContain("one complete file at a time");
    expect(MODE_GUIDANCE.coding).toContain("every bracket closed");
  });

  it("never exceeds the environment's token ceiling", () => {
    expect(modeModelSettings("coding", 2048).maxTokens).toBe(2048);
    expect(modeModelSettings("fast", 8000).maxTokens).toBe(768);
    // A tiny ceiling still leaves enough for a real answer.
    expect(modeModelSettings("fast", 10).maxTokens).toBe(256);
  });
});
