/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_EMAIL } from "./config";

const state = vi.hoisted(() => ({
  findUnique: vi.fn(),
  verifyPassword: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { user: { findUnique: state.findUnique, upsert: state.upsert } },
}));
vi.mock("./password", async (importOriginal) => {
  const original = await importOriginal<typeof import("./password")>();
  return { ...original, verifyPassword: state.verifyPassword };
});

const { authenticateAdmin } = await import("./authorize");

beforeEach(() => {
  state.findUnique.mockReset();
  state.verifyPassword.mockReset();
  state.upsert.mockReset();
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

describe("authenticateAdmin with ADMIN_PASSWORD in the environment", () => {
  const ENV_PASSWORD = "env-managed-password-1";

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("signs in with the env password before any provisioning (creates the row)", async () => {
    vi.stubEnv("ADMIN_PASSWORD", ENV_PASSWORD);
    state.findUnique.mockResolvedValue(null);
    state.upsert.mockResolvedValue({ id: "user-env", email: ADMIN_EMAIL, name: "Administrator" });

    const result = await authenticateAdmin(ADMIN_EMAIL, ENV_PASSWORD);
    expect(result).toEqual({ id: "user-env", email: ADMIN_EMAIL, name: "Administrator" });
    expect(state.upsert).toHaveBeenCalledOnce();
    const args = state.upsert.mock.calls[0][0];
    expect(args.create).toMatchObject({ email: ADMIN_EMAIL, role: "ADMIN" });
    expect(args.create.passwordHash).toMatch(/^scrypt:/);
  });

  it("re-syncs a stale stored hash to the env password", async () => {
    vi.stubEnv("ADMIN_PASSWORD", ENV_PASSWORD);
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(false); // stored hash is not the env password
    state.upsert.mockResolvedValue({ id: "user-1", email: ADMIN_EMAIL, name: "Administrator" });

    const result = await authenticateAdmin(ADMIN_EMAIL, ENV_PASSWORD);
    expect(result?.id).toBe("user-1");
    expect(state.upsert).toHaveBeenCalledOnce();
  });

  it("does not rewrite the row when the stored hash already matches the env password", async () => {
    vi.stubEnv("ADMIN_PASSWORD", ENV_PASSWORD);
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(true);

    const result = await authenticateAdmin(ADMIN_EMAIL, ENV_PASSWORD);
    expect(result?.id).toBe("user-1");
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("falls back to the provisioned hash when the env password does not match", async () => {
    vi.stubEnv("ADMIN_PASSWORD", ENV_PASSWORD);
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(true);

    const result = await authenticateAdmin(ADMIN_EMAIL, "provisioned-password-1");
    expect(result?.id).toBe("user-1");
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("forgives quotes pasted into the env value", async () => {
    vi.stubEnv("ADMIN_PASSWORD", `"${ENV_PASSWORD}"`);
    state.findUnique.mockResolvedValue(null);
    state.upsert.mockResolvedValue({ id: "user-env", email: ADMIN_EMAIL, name: "Administrator" });

    expect((await authenticateAdmin(ADMIN_EMAIL, ENV_PASSWORD))?.id).toBe("user-env");
  });

  it("rejects when neither the env nor the stored password matches", async () => {
    vi.stubEnv("ADMIN_PASSWORD", ENV_PASSWORD);
    state.findUnique.mockResolvedValue(adminRow);
    state.verifyPassword.mockResolvedValue(false);

    expect(await authenticateAdmin(ADMIN_EMAIL, "neither-password-1")).toBeNull();
    expect(state.upsert).not.toHaveBeenCalled();
  });
});
