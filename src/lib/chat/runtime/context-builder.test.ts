/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  estimateTokens,
  fitHistoryToBudget,
  historyBudgetForMode,
  selectContextImageIds,
  summarizeDroppedUserTurns,
} from "./context-builder";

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

describe("selectContextImageIds", () => {
  const base = {
    userId: "u1",
    hasNewImages: false,
    conversationId: "c1",
    temporary: false,
    priorMessages: [] as never[],
    userMessageId: "m-current",
    history: undefined,
    historyLimit: 20,
    perMessageLimit: 4,
  };
  const img = (id: string, extra: object = {}) => ({ kind: "image", imageId: id, ...extra });

  it("returns [] for guests and when new images are attached", () => {
    expect(selectContextImageIds({ ...base, userId: null })).toEqual([]);
    expect(selectContextImageIds({ ...base, hasNewImages: true })).toEqual([]);
  });

  it("finds the newest earlier image turn in a saved conversation, skipping the current turn", () => {
    const prior = [
      { id: "m-current", role: "user", attachments: [img("current")] },
      { id: "m2", role: "assistant", attachments: null },
      { id: "m3", role: "user", attachments: [img("shot-1"), { kind: "file", name: "x.pdf" }] },
      { id: "m4", role: "user", attachments: [img("older")] },
    ];
    expect(selectContextImageIds({ ...base, priorMessages: prior })).toEqual(["shot-1"]);
  });

  it("caps ids at the per-message limit and ignores malformed attachments", () => {
    const prior = [
      {
        id: "m2",
        role: "user",
        attachments: [img("1"), img("2"), img("3"), img("4"), img("5"), null, "junk", { kind: "image" }],
      },
    ];
    expect(selectContextImageIds({ ...base, priorMessages: prior })).toEqual(["1", "2", "3", "4"]);
  });

  it("uses the browser history window for temporary chats", () => {
    const history = [
      { role: "user", images: [{ id: "old" }] },
      { role: "assistant" },
      { role: "user", images: [{ id: "recent" }] },
    ];
    expect(
      selectContextImageIds({ ...base, conversationId: null, temporary: true, history }),
    ).toEqual(["recent"]);
    // Outside the historyLimit window the turn is invisible.
    expect(
      selectContextImageIds({
        ...base,
        conversationId: null,
        temporary: true,
        history,
        historyLimit: 2,
      }),
    ).toEqual(["recent"]);
    expect(
      selectContextImageIds({
        ...base,
        conversationId: null,
        temporary: true,
        history: [{ role: "user", images: [{ id: "old" }] }, { role: "assistant" }],
        historyLimit: 1,
      }),
    ).toEqual([]);
  });

  it("returns [] when no earlier turn carries images", () => {
    const prior = [{ id: "m2", role: "user", attachments: [{ kind: "file", name: "a.txt" }] }];
    expect(selectContextImageIds({ ...base, priorMessages: prior })).toEqual([]);
  });
});

describe("summarizeDroppedUserTurns", () => {
  const u = (content: string) => ({ role: "user" as const, content });
  const a = (content: string) => ({ role: "assistant" as const, content });

  it("returns empty when nothing was dropped or no user turns were dropped", () => {
    expect(summarizeDroppedUserTurns([])).toBe("");
    expect(summarizeDroppedUserTurns([a("an old answer"), a("another")])).toBe("");
  });

  it("excerpts user turns with whitespace collapsed, ignoring assistant turns", () => {
    const note = summarizeDroppedUserTurns([
      u("Always answer in French."),
      a("D'accord."),
      u("My   project\nuses TypeScript."),
    ]);
    expect(note).toContain("Always answer in French.");
    expect(note).toContain("My project uses TypeScript.");
    expect(note).not.toContain("D'accord");
    expect(note).toContain("still in effect");
  });

  it("truncates long excerpts at a word boundary with an ellipsis", () => {
    const long = `please ${"word ".repeat(60)}end`;
    const note = summarizeDroppedUserTurns([u(long)]);
    expect(note).toContain("…");
    expect(note.length).toBeLessThan(300);
    expect(note).not.toContain("end");
  });

  it("keeps at most four excerpts: the first two and the last two dropped user turns", () => {
    const turns = [1, 2, 3, 4, 5, 6, 7].map((n) => u(`instruction number ${n}`));
    const note = summarizeDroppedUserTurns(turns);
    expect(note).toContain("instruction number 1");
    expect(note).toContain("instruction number 2");
    expect(note).toContain("instruction number 6");
    expect(note).toContain("instruction number 7");
    expect(note).not.toContain("instruction number 3");
    expect(note).not.toContain("instruction number 4");
    expect(note).not.toContain("instruction number 5");
  });
});
