/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireApiUserId: vi.fn(),
  enforceRateLimit: vi.fn(),
  setMemoryEnabled: vi.fn(),
  deleteAllMemories: vi.fn(),
  listMemories: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("@/lib/auth/api", () => ({ requireApiUserId: state.requireApiUserId }));
vi.mock("@/lib/rate-limit", () => ({
  RATE_LIMITS: { api: { limit: 120, windowMs: 60_000 } },
  enforceRateLimit: state.enforceRateLimit,
}));
vi.mock("@/lib/memory/store", () => ({
  setMemoryEnabled: state.setMemoryEnabled,
  deleteAllMemories: state.deleteAllMemories,
  listMemories: state.listMemories,
}));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: state.findUnique } } }));

const { ApiError } = await import("@/lib/api/http");
const { POST, DELETE } = await import("./route");

function request(method: "POST" | "DELETE", body?: unknown) {
  return new Request("http://localhost/api/memory", {
    method,
    headers: {
      host: "localhost",
      origin: "http://localhost",
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.requireApiUserId.mockReset();
  state.enforceRateLimit.mockReset();
  state.setMemoryEnabled.mockReset();
  state.deleteAllMemories.mockReset();
  state.listMemories.mockReset();
  state.findUnique.mockReset();
  state.requireApiUserId.mockResolvedValue("user-1");
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 120,
    remaining: 119,
    resetAt: new Date(Date.now() + 60_000),
    retryAfterSeconds: 60,
  });
  state.setMemoryEnabled.mockResolvedValue({
    memoryEnabled: true,
    memoryConsentAt: new Date("2026-12-09T00:00:00.000Z"),
  });
  state.deleteAllMemories.mockResolvedValue(2);
});

describe("POST /api/memory", () => {
  it("rate-limits and updates memory consent", async () => {
    const response = await POST(request("POST", { enabled: true }), undefined as never);

    expect(response.status).toBe(200);
    expect(state.enforceRateLimit).toHaveBeenCalledWith("api:user:user-1", {
      limit: 120,
      windowMs: 60_000,
    });
    expect(state.setMemoryEnabled).toHaveBeenCalledWith("user-1", true);
  });

  it("returns 400 for malformed JSON instead of failing with 500", async () => {
    const response = await POST(request("POST", "{"), undefined as never);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "bad_request" } });
    expect(state.setMemoryEnabled).not.toHaveBeenCalled();
  });

  it("rejects oversized JSON before parsing or writing", async () => {
    const response = await POST(
      request("POST", { enabled: true, padding: "x".repeat(70_000) }),
      undefined as never,
    );

    expect(response.status).toBe(413);
    expect(state.setMemoryEnabled).not.toHaveBeenCalled();
  });

  it("does not write when the rate limit is exceeded", async () => {
    state.enforceRateLimit.mockRejectedValue(new ApiError(429, "rate_limited", "Slow down."));

    const response = await POST(request("POST", { enabled: true }), undefined as never);

    expect(response.status).toBe(429);
    expect(state.setMemoryEnabled).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/memory", () => {
  it("rate-limits and clears only the signed-in user's memories", async () => {
    const response = await DELETE(request("DELETE"), undefined as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ deleted: 2, cleared: true });
    expect(state.enforceRateLimit).toHaveBeenCalledWith("api:user:user-1", {
      limit: 120,
      windowMs: 60_000,
    });
    expect(state.deleteAllMemories).toHaveBeenCalledWith("user-1");
  });

  it("does not clear memories when the rate limit is exceeded", async () => {
    state.enforceRateLimit.mockRejectedValue(new ApiError(429, "rate_limited", "Slow down."));

    const response = await DELETE(request("DELETE"), undefined as never);

    expect(response.status).toBe(429);
    expect(state.deleteAllMemories).not.toHaveBeenCalled();
  });
});
