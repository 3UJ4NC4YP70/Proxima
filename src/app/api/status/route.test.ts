/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  assertSetupAccess: vi.fn(),
  enforceRateLimit: vi.fn(),
  runSetupCheck: vi.fn(),
  ping: vi.fn(),
  provider: { id: "test-provider", label: "Test provider", ping: vi.fn() },
}));

vi.mock("@/lib/setup-access", () => ({ assertSetupAccess: state.assertSetupAccess }));
vi.mock("@/lib/rate-limit", () => ({
  RATE_LIMITS: {
    status: { limit: 30, windowMs: 60_000 },
    setup: { limit: 3, windowMs: 300_000 },
  },
  enforceRateLimit: state.enforceRateLimit,
}));
vi.mock("@/lib/setup-check", () => ({ runSetupCheck: state.runSetupCheck }));
vi.mock("@/lib/api/security", () => ({ hashedClientId: () => "client-hash" }));
vi.mock("@/lib/ai", () => ({ getAiProvider: () => state.provider }));
vi.mock("@/lib/site", () => ({ site: { version: "test-version" } }));

const { ApiError } = await import("@/lib/api/http");
const { GET } = await import("./route");

const call = (url: string) => GET(new Request(url), undefined as never);

beforeEach(() => {
  state.assertSetupAccess.mockReset();
  state.enforceRateLimit.mockReset();
  state.runSetupCheck.mockReset();
  state.ping.mockReset();
  state.provider.ping = state.ping;
  state.ping.mockResolvedValue(12);
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 3,
    remaining: 2,
    resetAt: new Date(Date.now() + 300_000),
    retryAfterSeconds: 300,
  });
  state.runSetupCheck.mockResolvedValue({ ok: true, checks: [] });
});

describe("GET /api/status", () => {
  it("keeps the regular engine status public", async () => {
    const response = await call("https://proxima.test/api/status");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ai: { status: "online", latencyMs: 12, provider: "test-provider" },
      version: "test-version",
    });
    expect(state.assertSetupAccess).not.toHaveBeenCalled();
    expect(state.runSetupCheck).not.toHaveBeenCalled();
    expect(state.enforceRateLimit).toHaveBeenCalledWith(
      "status:client-hash",
      { limit: 30, windowMs: 60_000 },
      undefined,
      { failOpen: true },
    );
  });

  it("rejects an unauthenticated setup check before running diagnostics", async () => {
    state.assertSetupAccess.mockRejectedValue(
      new ApiError(401, "unauthorized", "Setup diagnostics require access."),
    );

    const response = await call("https://proxima.test/api/status?setup=1");

    expect(response.status).toBe(401);
    expect(state.runSetupCheck).not.toHaveBeenCalled();
    expect(state.enforceRateLimit).not.toHaveBeenCalled();
  });

  it("runs an authorized setup check with its own rate limit", async () => {
    const response = await call("https://proxima.test/api/status?setup=1");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ setup: { ok: true, checks: [] } });
    expect(state.assertSetupAccess).toHaveBeenCalledOnce();
    expect(state.enforceRateLimit).toHaveBeenCalledWith(
      "setup:client-hash",
      { limit: 3, windowMs: 300_000 },
      "Too many setup checks. Please wait a few minutes and try again.",
      { failOpen: true },
    );
    expect(state.runSetupCheck).toHaveBeenCalledWith("https://proxima.test");
  });

  it("does not trigger diagnostics for setup values other than 1", async () => {
    const response = await call("https://proxima.test/api/status?setup=0");

    expect(response.status).toBe(200);
    expect(state.assertSetupAccess).not.toHaveBeenCalled();
    expect(state.runSetupCheck).not.toHaveBeenCalled();
    expect(state.ping).toHaveBeenCalledOnce();
  });
});
