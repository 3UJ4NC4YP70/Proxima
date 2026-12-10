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
  updateMemory: vi.fn(),
  deleteMemory: vi.fn(),
}));

vi.mock("@/lib/auth/api", () => ({ requireApiUserId: state.requireApiUserId }));
vi.mock("@/lib/rate-limit", () => ({
  RATE_LIMITS: { api: { limit: 120, windowMs: 60_000 } },
  enforceRateLimit: state.enforceRateLimit,
}));
vi.mock("@/lib/memory/store", () => ({
  updateMemory: state.updateMemory,
  deleteMemory: state.deleteMemory,
}));

const { ApiError } = await import("@/lib/api/http");
const { PATCH, DELETE } = await import("./route");

const context = { params: Promise.resolve({ id: "memory-1" }) };

function request(method: "PATCH" | "DELETE", body?: unknown) {
  return new Request("http://localhost/api/memory/memory-1", {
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
  state.updateMemory.mockReset();
  state.deleteMemory.mockReset();
  state.requireApiUserId.mockResolvedValue("user-1");
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 120,
    remaining: 119,
    resetAt: new Date(Date.now() + 60_000),
    retryAfterSeconds: 60,
  });
  state.updateMemory.mockResolvedValue({
    id: "memory-1",
    text: "Remember this",
    category: "personal",
  });
  state.deleteMemory.mockResolvedValue(1);
});

describe("PATCH /api/memory/:id", () => {
  it("rate-limits and updates an owner-scoped memory", async () => {
    const response = await PATCH(request("PATCH", { text: "Remember this" }), context);

    expect(response.status).toBe(200);
    expect(state.enforceRateLimit).toHaveBeenCalledWith("api:user:user-1", {
      limit: 120,
      windowMs: 60_000,
    });
    expect(state.updateMemory).toHaveBeenCalledWith("user-1", "memory-1", "Remember this");
  });

  it("returns 400 for malformed JSON instead of failing with 500", async () => {
    const response = await PATCH(request("PATCH", "{"), context);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "bad_request" } });
    expect(state.updateMemory).not.toHaveBeenCalled();
  });

  it("rejects oversized JSON before parsing or writing", async () => {
    const response = await PATCH(
      request("PATCH", { text: "Remember this", padding: "x".repeat(70_000) }),
      context,
    );

    expect(response.status).toBe(413);
    expect(state.updateMemory).not.toHaveBeenCalled();
  });

  it("does not write when the rate limit is exceeded", async () => {
    state.enforceRateLimit.mockRejectedValue(new ApiError(429, "rate_limited", "Slow down."));

    const response = await PATCH(request("PATCH", { text: "Remember this" }), context);

    expect(response.status).toBe(429);
    expect(state.updateMemory).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/memory/:id", () => {
  it("rate-limits and deletes only the signed-in user's memory", async () => {
    const response = await DELETE(request("DELETE"), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ deleted: 1 });
    expect(state.enforceRateLimit).toHaveBeenCalledWith("api:user:user-1", {
      limit: 120,
      windowMs: 60_000,
    });
    expect(state.deleteMemory).toHaveBeenCalledWith("user-1", "memory-1");
  });

  it("returns 404 when the memory is not owned by the user", async () => {
    state.deleteMemory.mockResolvedValue(0);

    const response = await DELETE(request("DELETE"), context);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ deleted: 0 });
  });

  it("does not delete when the rate limit is exceeded", async () => {
    state.enforceRateLimit.mockRejectedValue(new ApiError(429, "rate_limited", "Slow down."));

    const response = await DELETE(request("DELETE"), context);

    expect(response.status).toBe(429);
    expect(state.deleteMemory).not.toHaveBeenCalled();
  });
});
