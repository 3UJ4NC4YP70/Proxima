// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { req } from "./helpers";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  userId: null as string | null,
  prove: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_target, property) => Reflect.get(state.db as object, property) }),
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (state.userId ? { user: { id: state.userId } } : null)),
}));
vi.mock("@/lib/cloud/sandbox/proof", () => ({
  proveVercelSandbox: state.prove,
}));

import { POST as postProof } from "@/app/api/cloud-sandbox/proof/route";
import { SandboxNotConfiguredError } from "@/lib/cloud/sandbox/config";
import { SandboxProofError } from "@/lib/cloud/sandbox/errors";

let tdb: TestDb;

const proof = {
  provider: "vercel" as const,
  sandboxName: "proxima-proof-test",
  linux: "Linux proof-test",
  bashVersion: "bash 5",
  nodeVersion: "v22.19.0",
  npmVersion: "10",
  pythonVersion: "Python 3",
  files: [],
  commands: [],
  verifiedAt: "2026-12-09T00:00:00.000Z",
};

const call = (headers?: Record<string, string>) =>
  postProof(req("/api/cloud-sandbox/proof", { method: "POST", body: {}, headers }), {
    params: Promise.resolve({}),
  });

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
});

beforeEach(async () => {
  state.userId = "user_proof";
  state.prove.mockReset().mockResolvedValue(proof);
  await tdb.prisma.rateLimit.deleteMany();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await tdb.close();
});

describe("POST /api/cloud-sandbox/proof", () => {
  it("requires authentication before creating a real VM", async () => {
    state.userId = null;
    const response = await call();
    expect(response.status).toBe(401);
    expect(state.prove).not.toHaveBeenCalled();
  });

  it("rejects cross-site requests", async () => {
    const response = await call({ origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(state.prove).not.toHaveBeenCalled();
  });

  it("returns the real proof from the Vercel-hosted route", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ provider: "vercel", proof });
    expect(state.prove).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
  });

  it("returns a clear configuration error", async () => {
    state.prove.mockRejectedValue(new SandboxNotConfiguredError());
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "sandbox_not_configured" } });
  });

  it("does not leak provider details when the proof fails", async () => {
    state.prove.mockRejectedValue(new SandboxProofError("provider secret detail"));
    const response = await call();
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).toContain("sandbox_proof_failed");
    expect(text).not.toContain("provider secret detail");
  });

  it("uses the separate sandbox API when configured", async () => {
    vi.stubEnv("SANDBOX_API_URL", "https://sandbox.example.com");
    vi.stubEnv("SANDBOX_API_SECRET", "s".repeat(32));
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ provider: "vercel", proof }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ provider: "vercel", proof });
    expect(state.prove).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sandbox.example.com/api/proof",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("rate limits proofs per user", async () => {
    expect((await call()).status).toBe(200);
    const limited = await call();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(state.prove).toHaveBeenCalledTimes(1);
  });
});
