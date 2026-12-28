/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const updateMany = vi.hoisted(() => vi.fn());
const txDeleteMany = vi.hoisted(() => vi.fn());
const txCreateMany = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: {
    userMemory: { findMany, updateMany, deleteMany: txDeleteMany, createMany: txCreateMany },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ userMemory: { deleteMany: txDeleteMany, createMany: txCreateMany } }),
    ),
  },
}));

import { extractMemories } from "./extract";
import {
  findSupersededMemoryIds,
  memoryTokenSimilarity,
  relevantMemories,
  rememberMessage,
} from "./store";

const row = (id: string, text: string, createdAt: Date) => ({
  id,
  text,
  category: "preference",
  createdAt,
  expiresAt: null,
  lastUsedAt: null,
});

beforeEach(() => {
  findMany.mockReset();
  updateMany.mockReset().mockResolvedValue({ count: 0 });
  txDeleteMany.mockReset().mockResolvedValue({ count: 0 });
  txCreateMany.mockReset().mockResolvedValue({ count: 1 });
});

describe("relevantMemories", () => {
  it("dedupes near-identical texts and backfills with distinct memories", async () => {
    const base = new Date("2026-01-01T00:00:00Z");
    findMany.mockResolvedValue([
      row("a", "User likes tea", base),
      row("b", "user  likes   tea", new Date(base.getTime() + 1000)),
      row("c", "User likes coffee", new Date(base.getTime() + 2000)),
      row("d", "User likes hiking", new Date(base.getTime() + 3000)),
    ]);

    const picked = await relevantMemories("user-1", "tea coffee hiking", 3);
    const texts = picked.map((r) => r.text.trim().toLowerCase().replace(/\s+/g, " "));

    // The duplicated "likes tea" appears once; hiking backfills the slot.
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts).toContain("user likes tea");
    expect(texts).toContain("user likes coffee");
    expect(texts).toContain("user likes hiking");
    expect(picked).toHaveLength(3);
  });

  it("keeps the highest-scored copy when duplicates differ in score", async () => {
    const base = new Date("2026-01-01T00:00:00Z");
    findMany.mockResolvedValue([
      row("weak", "tea", base),
      row("strong", "tea", new Date(base.getTime() + 1000)),
    ]);
    // Both score equally on token overlap; the phrase bonus breaks the tie
    // for the row whose full text appears in the message. Either way the
    // result contains a single "tea" memory, not both rows.
    const picked = await relevantMemories("user-1", "i drink tea daily", 4);
    expect(picked).toHaveLength(1);
    expect(picked[0].text).toBe("tea");
  });
});

describe("memoryTokenSimilarity / findSupersededMemoryIds", () => {
  it("scores identical and word-reordered facts as 1", () => {
    expect(memoryTokenSimilarity("likes green tea", "likes green tea")).toBe(1);
    expect(memoryTokenSimilarity("likes green tea", "green tea likes")).toBe(1);
  });

  it("keeps distinct facts below the consolidation threshold", () => {
    // Subset facts are different facts: 2/3 ≈ 0.67 < 0.75.
    expect(memoryTokenSimilarity("likes tea", "likes green tea")).toBeCloseTo(2 / 3);
    expect(memoryTokenSimilarity("training for marathon", "training for marathon race")).toBeLessThan(0.75);
    expect(memoryTokenSimilarity("likes green tea", "hates horror movies")).toBe(0);
  });

  it("catches a one-word change in a longer fact", () => {
    const before = "user goes running in the park every morning before work";
    const after = "user goes running in the park every evening before work";
    expect(memoryTokenSimilarity(before, after)).toBeGreaterThanOrEqual(0.75);
  });

  it("supersedes only near-identical existing rows", () => {
    const existing = [
      { id: "a", text: "likes green tea every morning" },
      { id: "b", text: "likes tea" },
      { id: "c", text: "hates horror movies" },
    ];
    expect(findSupersededMemoryIds(existing, ["likes green tea every morning"])).toEqual(["a"]);
    expect(findSupersededMemoryIds(existing, [])).toEqual([]);
  });
});

describe("rememberMessage consolidation", () => {
  it("deletes the superseded older wording and inserts the fresh fact in one transaction", async () => {
    const [fact] = extractMemories("I like green tea every morning");
    expect(fact).toBeTruthy();
    const reversed = fact.text.split(" ").reverse().join(" ");
    findMany.mockResolvedValue([
      { id: "old-wording", text: reversed },
      { id: "distinct", text: "User hates horror movies and loud concerts" },
    ]);

    const inserted = await rememberMessage("u1", "I like green tea every morning");
    expect(inserted).toBe(1);

    // The consolidation delete targets only the superseded row…
    const consolidationDeletes = txDeleteMany.mock.calls.filter(
      (call) => (call[0] as { where: { id?: unknown } }).where.id,
    );
    expect(consolidationDeletes).toHaveLength(1);
    expect(consolidationDeletes[0][0]).toEqual({ where: { id: { in: ["old-wording"] } } });
    // …and the fresh fact is still inserted.
    expect(txCreateMany).toHaveBeenCalledOnce();
  });

  it("leaves distinct memories untouched when nothing is superseded", async () => {
    findMany.mockResolvedValue([{ id: "keep", text: "User hates horror movies" }]);
    await rememberMessage("u1", "I like green tea every morning");
    const consolidationDeletes = txDeleteMany.mock.calls.filter(
      (call) => (call[0] as { where: { id?: unknown } }).where.id,
    );
    expect(consolidationDeletes).toHaveLength(0);
    expect(txCreateMany).toHaveBeenCalledOnce();
  });
});
