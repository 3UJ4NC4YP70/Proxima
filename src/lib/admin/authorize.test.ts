/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_EMAIL } from "./config";

const state = vi.hoisted(() => ({
  findUnique: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { user: { findUnique: state.findUnique } } }));
vi.mock("./password", async (importOriginal) => {
  const original = await importOriginal<typeof import("./password")>();
  return { ...original, verifyPassword: state.verifyPassword };
});

const { authenticateAdmin } = await import("./authorize");

beforeEach(() => {
  state.findUnique.mockReset();
  state.verifyPassword.mockReset();
});

const adminRow = {
  id: "user-1",
  email: ADMIN_EMAIL,
  name: "Administrator",
  role: "ADMIN" as const,
  passwordHash: "scrypt:32768:salt:hash",
};

describe("authenticateAdmin", () => {
  it("rejects a non-designated address before touching the database", async () => {
    expect(await authenticateAdmin("someone@example.com", "whatever12345")).toBeNull();
    expect(state.findUnique).not.toHaveBeenCalled();
  });

  it("rejects missing password / email", async () => {
    expect(await authenticateAdmin(ADMIN_EMAIL, "")).toBeNull();
    expect(await authenticateAdmin(ADMIN_EMAIL, null)).toBeNull();
    expect(await authenticateAdmin(null, "whatever12345")).toBeNull();
    expect(state.findUnique).not.toHaveBeenCalled();
  });

  it("rejects when the row is not role ADMIN (even with the right password)", async () => {
    state.findUnique.mockResolvedValue({ ...adminRow, role: "USER" });
    state.verifyPassword.mockResolvedValue(true);
    expect(await authenticateAdmin(ADMIN_EMAIL, "whatever12345")).toBeNull();
    // Password must not even be checked for non-admin rows.
    expect(state.verifyPassword).not.toHaveBeenCalled();
  });

  it("rejects when the account does not exist", async () => {
    state.findUnique.mockResolvedValue(null);
    expect(await authenticateAdmin(ADMIN_EMAIL, "whatever12345")).toBeNull();
  });

  it("rejects a wrong password", async () => {
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(false);
    expect(await authenticateAdmin(ADMIN_EMAIL, "wrong-password-1")).toBeNull();
  });

  it("returns the identity when address, role and password all match", async () => {
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(true);
    const result = await authenticateAdmin(ADMIN_EMAIL, "correct-password-1");
    expect(result).toEqual({ id: "user-1", email: ADMIN_EMAIL, name: "Administrator" });
    expect(state.verifyPassword).toHaveBeenCalledWith("correct-password-1", adminRow.passwordHash);
  });

  it("is case-insensitive on the address", async () => {
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(true);
    const result = await authenticateAdmin(ADMIN_EMAIL.toUpperCase(), "correct-password-1");
    expect(result?.id).toBe("user-1");
    // Lookup uses the canonical lowercase address from config.
    expect(state.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: ADMIN_EMAIL } }),
    );
  });
});
