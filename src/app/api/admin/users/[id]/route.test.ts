/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, req } from "@/test/api/helpers";

const state = vi.hoisted(() => ({
  requireApiAdmin: vi.fn(),
  enforceRateLimit: vi.fn(),
  findUnique: vi.fn(),
  count: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/lib/admin/guard", () => ({ requireApiAdmin: state.requireApiAdmin }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: state.enforceRateLimit }));
vi.mock("@/lib/db", () => ({
  db: { user: { findUnique: state.findUnique, count: state.count, update: state.update, delete: state.delete } },
}));

const { PATCH, DELETE } = await import("./route");

const ADMIN = "cadmin0000000000000000001"; // valid cuid shape
const OTHER = "cother0000000000000000001"; // valid cuid shape

beforeEach(() => {
  Object.values(state).forEach((fn) => fn.mockReset());
  state.requireApiAdmin.mockResolvedValue(ADMIN);
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    resetAt: new Date(Date.now() + 60_000),
    retryAfterSeconds: 60,
  });
  state.count.mockResolvedValue(1);
  state.update.mockResolvedValue({});
  state.delete.mockResolvedValue({});
});

describe("PATCH /api/admin/users/[id]", () => {
  it("promotes a user to ADMIN", async () => {
    state.findUnique.mockResolvedValue({ id: OTHER, role: "USER" });
    const res = await PATCH(
      req(`/api/admin/users/${OTHER}`, { method: "PATCH", body: { role: "ADMIN" } }),
      ctx(OTHER),
    );
    expect(res.status).toBe(200);
    expect(state.update).toHaveBeenCalledWith({
      where: { id: OTHER },
      data: { role: "ADMIN" },
    });
  });

  it("refuses to change your own role", async () => {
    const res = await PATCH(
      req(`/api/admin/users/${ADMIN}`, { method: "PATCH", body: { role: "USER" } }),
      ctx(ADMIN),
    );
    expect(res.status).toBe(400);
    expect(state.update).not.toHaveBeenCalled();
  });

  it("refuses to demote the last remaining admin", async () => {
    state.findUnique.mockResolvedValue({ id: OTHER, role: "ADMIN" });
    // No OTHER admin besides this one.
    state.count.mockResolvedValue(0);
    const res = await PATCH(
      req(`/api/admin/users/${OTHER}`, { method: "PATCH", body: { role: "USER" } }),
      ctx(OTHER),
    );
    expect(res.status).toBe(400);
    expect(state.update).not.toHaveBeenCalled();
  });

  it("rejects an invalid role value", async () => {
    const res = await PATCH(
      req(`/api/admin/users/${OTHER}`, { method: "PATCH", body: { role: "SUPERADMIN" } }),
      ctx(OTHER),
    );
    expect(res.status).toBe(400);
    expect(state.update).not.toHaveBeenCalled();
  });

  it("404s for an unknown account", async () => {
    state.findUnique.mockResolvedValue(null);
    const res = await PATCH(
      req(`/api/admin/users/${OTHER}`, { method: "PATCH", body: { role: "ADMIN" } }),
      ctx(OTHER),
    );
    expect(res.status).toBe(404);
  });

  it("rejects cross-origin mutations", async () => {
    const res = await PATCH(
      req(`/api/admin/users/${OTHER}`, {
        method: "PATCH",
        body: { role: "ADMIN" },
        headers: { origin: "https://evil.example" },
      }),
      ctx(OTHER),
    );
    expect(res.status).toBe(403);
    expect(state.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/users/[id]", () => {
  it("deletes another account", async () => {
    state.findUnique.mockResolvedValue({ id: OTHER, role: "USER" });
    const res = await DELETE(req(`/api/admin/users/${OTHER}`, { method: "DELETE" }), ctx(OTHER));
    expect(res.status).toBe(200);
    expect(state.delete).toHaveBeenCalledWith({ where: { id: OTHER } });
  });

  it("refuses to delete your own account", async () => {
    const res = await DELETE(req(`/api/admin/users/${ADMIN}`, { method: "DELETE" }), ctx(ADMIN));
    expect(res.status).toBe(400);
    expect(state.delete).not.toHaveBeenCalled();
  });

  it("refuses to delete the last admin", async () => {
    state.findUnique.mockResolvedValue({ id: OTHER, role: "ADMIN" });
    state.count.mockResolvedValue(0);
    const res = await DELETE(req(`/api/admin/users/${OTHER}`, { method: "DELETE" }), ctx(OTHER));
    expect(res.status).toBe(400);
    expect(state.delete).not.toHaveBeenCalled();
  });
});
