/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";

const state = vi.hoisted(() => ({
  enforceRateLimit: vi.fn(),
  headers: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: state.enforceRateLimit }));
vi.mock("@/lib/admin/key-session", () => ({
  startAdminKeySession: state.startSession,
  endAdminKeySession: state.endSession,
}));
vi.mock("next/headers", () => ({
  headers: async () => state.headers(),
  cookies: vi.fn(),
}));
// redirect() throws in Next; make the target inspectable.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const { lockAdminKey, unlockWithAdminKey } = await import("./actions");

const GOOD_KEY = "test-admin-key-0123456789abcdef";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

beforeEach(() => {
  state.enforceRateLimit.mockReset();
  state.headers.mockReset();
  state.startSession.mockReset();
  state.endSession.mockReset();
  vi.stubEnv("ADMIN_KEY", GOOD_KEY);
  state.headers.mockResolvedValue(new Map([["x-forwarded-for", "203.0.113.9"]]) as never);
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 5,
    remaining: 4,
    resetAt: new Date(Date.now() + 300_000),
    retryAfterSeconds: 300,
  });
  state.startSession.mockResolvedValue(true);
  state.endSession.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("unlockWithAdminKey", () => {
  it("validates the form before doing anything", async () => {
    const result = await unlockWithAdminKey({ status: "idle" }, form({ key: "" }));
    expect(result.status).toBe("error");
    expect(state.enforceRateLimit).not.toHaveBeenCalled();
    expect(state.startSession).not.toHaveBeenCalled();
  });

  it("explains setup when ADMIN_KEY is not configured", async () => {
    vi.stubEnv("ADMIN_KEY", "");
    const result = await unlockWithAdminKey({ status: "idle" }, form({ key: GOOD_KEY }));
    expect(result.status).toBe("error");
    expect(result.message).toContain("ADMIN_KEY");
    expect(state.startSession).not.toHaveBeenCalled();
  });

  it("rejects a wrong key with a generic message (rate-limited per IP first)", async () => {
    const result = await unlockWithAdminKey({ status: "idle" }, form({ key: "wrong-key-123456789" }));
    expect(result).toEqual({ status: "error", message: "Invalid admin key." });
    expect(state.enforceRateLimit).toHaveBeenCalledWith("admin-key:203.0.113.9", {
      limit: 5,
      windowMs: 300_000,
    });
    expect(state.startSession).not.toHaveBeenCalled();
  });

  it("rate-limits repeated guesses", async () => {
    state.enforceRateLimit.mockRejectedValue(new ApiError(429, "rate_limited", "Too many attempts."));
    const result = await unlockWithAdminKey({ status: "idle" }, form({ key: GOOD_KEY }));
    expect(result).toEqual({
      status: "error",
      message: "Too many attempts. Please wait a few minutes and try again.",
    });
    expect(state.startSession).not.toHaveBeenCalled();
  });

  it("starts a session and redirects to the dashboard for the right key", async () => {
    await expect(
      unlockWithAdminKey({ status: "idle" }, form({ key: GOOD_KEY })),
    ).rejects.toThrow("REDIRECT:/admin/adminkey");
    expect(state.startSession).toHaveBeenCalledTimes(1);
  });
});

describe("lockAdminKey", () => {
  it("ends the session and returns to the key form", async () => {
    await expect(lockAdminKey()).rejects.toThrow("REDIRECT:/admin/adminkey");
    expect(state.endSession).toHaveBeenCalledTimes(1);
  });
});
