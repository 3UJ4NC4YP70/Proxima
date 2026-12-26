// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("@/lib/ai/agent/github-repository", () => ({
  createGithubRepositoryToolRegistry: state.create,
}));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => undefined),
  RATE_LIMITS: { sandbox: 60 },
}));

import { POST } from "./route";
import {
  REPOSITORY_TOOL_BRIDGE_HEADER,
  repositoryToolBridgeToken,
} from "@/lib/ai/agent/repository-bridge";

const baseBody = {
  userId: "user-1",
  repository: { fullName: "octocat/proxima" },
  toolName: "repository_read",
  args: { path: "README.md" },
};

function call(body: Record<string, unknown>, token?: string) {
  return POST(
    new Request("https://example.test/api/repository-agent", {
      method: "POST",
      headers: {
        host: "example.test",
        origin: "https://example.test",
        "content-type": "application/json",
        ...(token ? { [REPOSITORY_TOOL_BRIDGE_HEADER]: token } : {}),
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );
}

function tokenFor(
  body: { userId: string; repository: { fullName: string }; toolName: string; args: unknown },
  approvedStepId?: string,
) {
  return repositoryToolBridgeToken(
    body.userId,
    body.repository.fullName,
    body.toolName,
    body.args,
    approvedStepId,
  );
}

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "test-secret");
  state.create.mockReset();
  state.invoke.mockReset();
  state.create.mockReturnValue({ invoke: state.invoke });
  state.invoke.mockImplementation(async ({ toolName }: { toolName: string }) => ({
    callId: "call-1",
    toolName,
    ok: true,
    output: "ok",
    durationMs: 1,
  }));
});

describe("POST /api/repository-agent", () => {
  it("executes a valid capability in the isolated registry", async () => {
    const response = await call(baseBody, tokenFor(baseBody));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ result: { ok: true, output: "ok" } });
    expect(state.create).toHaveBeenCalledWith({ fullName: "octocat/proxima" });
    expect(state.invoke).toHaveBeenCalledWith(
      expect.objectContaining({
        toolName: "repository_read",
        args: { path: "README.md" },
        ctx: expect.objectContaining({ userId: "user-1" }),
        approved: false,
      }),
    );
  });

  it("rejects a missing or altered capability before invoking a tool", async () => {
    expect((await call(baseBody)).status).toBe(403);
    expect((await call(baseBody, "forged")).status).toBe(403);
    const altered = { ...baseBody, args: { path: "other.txt" } };
    expect((await call(altered, tokenFor(baseBody))).status).toBe(403);
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it("binds an approved destructive call to the paused step", async () => {
    const body = {
      ...baseBody,
      toolName: "repository_delete",
      args: { path: "old.txt" },
      approvedStepId: "step-1",
    };
    const response = await call(body, tokenFor(body, "step-1"));
    expect(response.status).toBe(200);
    expect(state.invoke).toHaveBeenCalledWith(
      expect.objectContaining({
        toolName: "repository_delete",
        approved: true,
        ctx: expect.objectContaining({ approvedStepId: "step-1" }),
      }),
    );

    const wrongStep = { ...body, approvedStepId: "step-2" };
    expect((await call(wrongStep, tokenFor(body, "step-1"))).status).toBe(403);
  });
});
