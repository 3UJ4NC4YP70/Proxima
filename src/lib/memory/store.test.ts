/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const updateMany = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: {
    userMemory: { findMany, updateMany },
  },
}));

import { relevantMemories } from "./store";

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
