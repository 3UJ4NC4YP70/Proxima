/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { estimateTokens, fitHistoryToBudget, historyBudgetForMode } from "./context-builder";

const turn = (content: string) => ({ role: "user" as const, content });

describe("estimateTokens", () => {
  it("estimates ~4 chars per token, rounded up", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcde")).toBe(2);
    expect(estimateTokens("a".repeat(400))).toBe(100);
  });
});

describe("fitHistoryToBudget", () => {
  it("keeps everything when the history fits", () => {
    const turns = [turn("one"), turn("two"), turn("three")];
    expect(fitHistoryToBudget(turns, 100)).toEqual(turns);
  });

  it("drops the oldest turns first and preserves order", () => {
    // Each turn is 100 chars ≈ 25 tokens; budget 50 keeps the newest two.
    const turns = [turn("a".repeat(100)), turn("b".repeat(100)), turn("c".repeat(100))];
    expect(fitHistoryToBudget(turns, 50)).toEqual([turns[1], turns[2]]);
  });

  it("always keeps the newest turn whole, even if it exceeds the budget", () => {
    const huge = turn("x".repeat(4000));
    const turns = [turn("old"), huge];
    expect(fitHistoryToBudget(turns, 10)).toEqual([huge]);
  });

  it("handles empty input and non-positive budgets", () => {
    expect(fitHistoryToBudget([], 100)).toEqual([]);
    expect(fitHistoryToBudget([turn("hi")], 0)).toEqual([]);
  });

  it("stops at the first turn that would overflow instead of skipping to smaller older ones", () => {
    // Keeping a small old turn while dropping a newer big one would
    // break conversational order — recency wins as a prefix cut.
    const turns = [turn("tiny"), turn("b".repeat(400)), turn("c".repeat(40))];
    const fitted = fitHistoryToBudget(turns, 30);
    expect(fitted).toEqual([turns[2]]);
  });
});

describe("historyBudgetForMode", () => {
  it("gives fast mode a smaller history budget than the reasoning modes", () => {
    expect(historyBudgetForMode("fast")).toBeLessThan(historyBudgetForMode("thinking"));
    expect(historyBudgetForMode("coding")).toBe(historyBudgetForMode("thinking"));
  });
});
