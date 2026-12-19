/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";

const state = vi.hoisted(() => ({
  signIn: vi.fn(),
  enforceRateLimit: vi.fn(),
  headers: vi.fn(),
}));

vi.mock("@/auth", () => ({ signIn: state.signIn }));
// Real next-auth pulls next/server, which vitest can't load — mirror the
// two exports the action uses (signIn comes from @/auth above).
vi.mock("next-auth", () => {
  class AuthError extends Error {
    type = "AuthError";
  }
  return { AuthError };
});
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: state.enforceRateLimit }));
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

const { adminSignIn } = await import("./actions");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

beforeEach(() => {
  state.signIn.mockReset();
  state.enforceRateLimit.mockReset();
  state.headers.mockReset();
  state.headers.mockResolvedValue(new Map([["x-forwarded-for", "203.0.113.9"]]) as never);
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 5,
    remaining: 4,
    resetAt: new Date(Date.now() + 300_000),
    retryAfterSeconds: 300,
  });
  state.signIn.mockResolvedValue("/admin");
});

describe("adminSignIn", () => {
  it("validates the form before doing anything", async () => {
    const result = await adminSignIn({ status: "idle" }, form({ email: "", password: "" }));
    expect(result.status).toBe("error");
    expect(state.signIn).not.toHaveBeenCalled();
    expect(state.enforceRateLimit).not.toHaveBeenCalled();
  });

  it("rate-limits per IP before checking credentials", async () => {
    state.enforceRateLimit.mockRejectedValue(
      new ApiError(429, "rate_limited", "Too many attempts."),
    );
    const result = await adminSignIn(
      { status: "idle" },
      form({ email: "admin@example.com", password: "long-enough-password" }),
    );
    expect(result).toEqual({
      status: "error",
      message: "Too many sign-in attempts. Please wait a few minutes and try again.",
    });
    expect(state.signIn).not.toHaveBeenCalled();
  });

  it("shows a generic error when credentials are rejected", async () => {
    // next-auth throws CredentialsSignin (an AuthError) on a bad password.
    const { AuthError } = await import("next-auth");
    state.signIn.mockRejectedValue(new AuthError("CredentialsSignin"));
    const result = await adminSignIn(
      { status: "idle" },
      form({ email: "admin@example.com", password: "wrong-password-1" }),
    );
    expect(result).toEqual({ status: "error", message: "Invalid administrator credentials." });
  });

  it("does not reveal whether the account exists (same message)", async () => {
    const { AuthError } = await import("next-auth");
    state.signIn.mockRejectedValue(new AuthError());
    const notAdmin = await adminSignIn(
      { status: "idle" },
      form({ email: "nobody@example.com", password: "whatever-12345" }),
    );
    expect(notAdmin.message).toBe("Invalid administrator credentials.");
  });

  it("redirects to the validated callbackUrl on success", async () => {
    // Next's redirect() throws a special error to abort the action.
    await expect(
      adminSignIn(
        { status: "idle" },
        form({
          email: "admin@example.com",
          password: "long-enough-password",
          callbackUrl: "/admin/users",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/admin/users");
    expect(state.signIn).toHaveBeenCalledWith(
      "admin",
      expect.objectContaining({
        email: "admin@example.com",
        password: "long-enough-password",
        redirect: false,
        redirectTo: "/admin/users",
      }),
    );
  });

  it("never redirects off-site or back to the login form", async () => {
    await adminSignIn(
      { status: "idle" },
      form({
        email: "admin@example.com",
        password: "long-enough-password",
        callbackUrl: "https://evil.example/steal",
      }),
    ).catch(() => undefined);
    expect(state.signIn).toHaveBeenCalledWith(
      "admin",
      expect.objectContaining({ redirectTo: "/admin" }),
    );

    state.signIn.mockClear();
    await adminSignIn(
      { status: "idle" },
      form({
        email: "admin@example.com",
        password: "long-enough-password",
        callbackUrl: "/admin/login",
      }),
    ).catch(() => undefined);
    expect(state.signIn).toHaveBeenCalledWith(
      "admin",
      expect.objectContaining({ redirectTo: "/admin" }),
    );
  });

  it("rethrows unexpected errors (not auth failures)", async () => {
    state.signIn.mockRejectedValue(new Error("database down"));
    await expect(
      adminSignIn(
        { status: "idle" },
        form({ email: "admin@example.com", password: "long-enough-password" }),
      ),
    ).rejects.toThrow("database down");
  });
});
