/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  upsert: vi.fn(),
  findUnique: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { rateLimit: dbMock },
}));

import {
  checkRateLimit,
  pruneRateLimitRows,
  RATE_LIMIT_MAX_WINDOW_MS,
  RATE_LIMITS,
} from "./rate-limit";

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.deleteMany.mockResolvedValue({ count: 0 });
});

describe("pruneRateLimitRows", () => {
  it("retains rows for ten of the LONGEST window, not the current rule's", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    await pruneRateLimitRows(now);
    expect(dbMock.deleteMany).toHaveBeenCalledOnce();
    const cutoff = dbMock.deleteMany.mock.calls[0][0].where.windowStart.lt as Date;
    expect(RATE_LIMIT_MAX_WINDOW_MS).toBe(RATE_LIMITS.sandboxProof.windowMs);
    expect(cutoff.getTime()).toBe(now.getTime() - 10 * RATE_LIMIT_MAX_WINDOW_MS);
    // The old per-rule cutoff for a 60s rule would have been only 10 minutes
    // back — deleting still-active hourly counters. The new cutoff is 10h.
    expect(now.getTime() - cutoff.getTime()).toBe(10 * 60 * 60 * 1000);
  });
});

describe("checkRateLimit", () => {
  const now = new Date("2026-01-01T00:00:30.000Z");

  it("counts the current window and reports remaining quota", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99); // no prune this call
    dbMock.upsert.mockResolvedValue({ count: 3 });
    dbMock.findUnique.mockResolvedValue(null);
    const result = await checkRateLimit("chat:user:u1", RATE_LIMITS.chatUser, now);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(17);
    expect(dbMock.deleteMany).not.toHaveBeenCalled();
  });

  it("weights the previous window's tail into burst protection", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    dbMock.upsert.mockResolvedValue({ count: 1 });
    dbMock.findUnique.mockResolvedValue({ count: 40 });
    // Half-way through the window: 40 * 0.5 + 1 = 21 > limit 20.
    const result = await checkRateLimit("chat:user:u1", RATE_LIMITS.chatUser, now);
    expect(result.allowed).toBe(false);
  });

  it("triggers the long-retention prune only on the occasional tidy call", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.01);
    dbMock.upsert.mockResolvedValue({ count: 1 });
    dbMock.findUnique.mockResolvedValue(null);
    await checkRateLimit("chat:user:u1", RATE_LIMITS.chatUser, now);
    expect(dbMock.deleteMany).toHaveBeenCalledOnce();
    const cutoff = dbMock.deleteMany.mock.calls[0][0].where.windowStart.lt as Date;
    expect(cutoff.getTime()).toBe(now.getTime() - 10 * RATE_LIMIT_MAX_WINDOW_MS);
  });
});
