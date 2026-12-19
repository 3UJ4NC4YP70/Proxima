/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/http";

const state = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: state.findUnique } } }));
// Redirects throw a special error in Next; capture the target instead.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const { requireAdmin, requireApiAdmin, getAdminIdentity } = await import("./guard");

const adminRow = { id: "admin-1", email: "admin@example.com", role: "ADMIN" as const };
const userRow = { id: "user-2", email: "user@example.com", role: "USER" as const };

beforeEach(() => {
  state.auth.mockReset();
  state.findUnique.mockReset();
});

describe("getAdminIdentity", () => {
  it("returns null for guests (no session)", async () => {
    state.auth.mockResolvedValue(null);
    expect(await getAdminIdentity()).toBeNull();
    expect(state.findUnique).not.toHaveBeenCalled();
  });

  it("returns null when the database role is not ADMIN", async () => {
    state.auth.mockResolvedValue({ user: { id: "user-2" } });
    state.findUnique.mockResolvedValue(userRow);
    expect(await getAdminIdentity()).toBeNull();
  });

  it("returns the identity when the database says ADMIN", async () => {
    state.auth.mockResolvedValue({ user: { id: "admin-1" } });
    state.findUnique.mockResolvedValue(adminRow);
    expect(await getAdminIdentity()).toEqual(adminRow);
    // Role is read from the row, not from the session cookie.
    expect(state.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "admin-1" } }),
    );
  });
});

describe("requireApiAdmin", () => {
  it("returns the admin id when authorized", async () => {
    state.auth.mockResolvedValue({ user: { id: "admin-1" } });
    state.findUnique.mockResolvedValue(adminRow);
    await expect(requireApiAdmin()).resolves.toBe("admin-1");
  });

  it("throws 401 when nobody is signed in", async () => {
    state.auth.mockResolvedValue(null);
    await expect(requireApiAdmin()).rejects.toSatisfy(
      (e: unknown) => e instanceof ApiError && e.status === 401,
    );
  });

  it("throws 403 when signed in but not an admin", async () => {
    state.auth.mockResolvedValue({ user: { id: "user-2" } });
    state.findUnique.mockResolvedValue(userRow);
    await expect(requireApiAdmin()).rejects.toSatisfy(
      (e: unknown) => e instanceof ApiError && e.status === 403,
    );
  });

  it("throws 403 when the session points at a deleted account", async () => {
    state.auth.mockResolvedValue({ user: { id: "ghost" } });
    state.findUnique.mockResolvedValue(null);
    await expect(requireApiAdmin()).rejects.toSatisfy(
      (e: unknown) => e instanceof ApiError && e.status === 403,
    );
  });
});

describe("requireAdmin (pages)", () => {
  it("sends guests to /admin/login with a callbackUrl", async () => {
    state.auth.mockResolvedValue(null);
    await expect(requireAdmin("/admin/users")).rejects.toThrow(
      "REDIRECT:/admin/login?callbackUrl=%2Fadmin%2Fusers",
    );
  });

  it("sends signed-in non-admins to /app (no information leak)", async () => {
    state.auth.mockResolvedValue({ user: { id: "user-2" } });
    state.findUnique.mockResolvedValue(userRow);
    await expect(requireAdmin("/admin")).rejects.toThrow("REDIRECT:/app");
  });

  it("lets an admin through", async () => {
    state.auth.mockResolvedValue({ user: { id: "admin-1" } });
    state.findUnique.mockResolvedValue(adminRow);
    await expect(requireAdmin("/admin")).resolves.toEqual(adminRow);
  });
});
