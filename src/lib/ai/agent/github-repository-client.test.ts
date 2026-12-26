// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRemoteGithubRepositoryToolRegistry } from "./github-repository-client";
import {
  hasValidRepositoryToolBridgeToken,
  REPOSITORY_TOOL_BRIDGE_HEADER,
} from "./repository-bridge";

const repository = { fullName: "octocat/proxima" };
const request = new Request("https://example.test/api/chat", { method: "POST" });

function bridgeResponse(
  overrides: { ok?: boolean; output?: string; error?: string; code?: string; retryable?: boolean } = {},
) {
  return new Response(
    JSON.stringify({
      result: {
        callId: "call-1",
        toolName: "repository_read",
        ok: overrides.ok ?? true,
        output: overrides.output ?? "repository contents",
        error: overrides.error,
        code: overrides.code,
        retryable: overrides.retryable,
        durationMs: 1,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("chat-side GitHub repository registry", () => {
  it("executes through the isolated route without forwarding cookies or GitHub credentials", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    const fetchMock = vi.fn(async () => bridgeResponse());
    vi.stubGlobal("fetch", fetchMock);
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);

    const result = await registry.invoke({
      callId: "call-1",
      toolName: "repository_read",
      args: { path: "README.md" },
      ctx: { userId: "user-1" },
    });

    expect(result).toMatchObject({ ok: true, output: "repository contents" });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://example.test");
    expect(url.pathname).toBe("/api/repository-agent");
    const headers = init.headers as Record<string, string>;
    expect(headers.cookie).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
    const body = JSON.parse(String(init.body)) as {
      userId: string;
      repository: { fullName: string };
      toolName: string;
      args: unknown;
    };
    expect(body).toEqual({
      userId: "user-1",
      repository: { fullName: "octocat/proxima" },
      toolName: "repository_read",
      args: { path: "README.md" },
    });
    expect(
      hasValidRepositoryToolBridgeToken(headers[REPOSITORY_TOOL_BRIDGE_HEADER] ?? null, {
        userId: body.userId,
        fullName: body.repository.fullName,
        toolName: body.toolName,
        args: body.args,
      }),
    ).toBe(true);
  });

  it("does not send a destructive tool without approval and binds approval to its step", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    const fetchMock = vi.fn(async () => bridgeResponse({ output: "deleted" }));
    vi.stubGlobal("fetch", fetchMock);
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);
    const input = {
      callId: "call-1",
      toolName: "repository_delete",
      args: { path: "old.txt" },
    };

    const paused = await registry.invoke({ ...input, ctx: { userId: "user-1" } });
    expect(paused.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const approved = await registry.invoke({
      ...input,
      approved: true,
      ctx: { userId: "user-1", approvedStepId: "step-1" },
    });
    expect(approved.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    const body = JSON.parse(String(init.body)) as { approvedStepId?: string };
    expect(body.approvedStepId).toBe("step-1");
  });

  it("turns a failed sandbox observation into a retryable tool error", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => bridgeResponse({ ok: false, error: "Sandbox is not configured." })),
    );
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);

    const result = await registry.invoke({
      callId: "call-1",
      toolName: "repository_status",
      args: {},
      ctx: { userId: "user-1" },
    });
    expect(result).toMatchObject({
      ok: false,
      error: "Sandbox is not configured.",
      code: "repository_tool_failed",
      retryable: true,
    });
  });

  it("preserves deterministic bridge failures without retrying them", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        bridgeResponse({
          ok: false,
          error: "Persistent repository workspaces require Vercel Sandbox.",
          code: "sandbox_not_configured",
          retryable: false,
        }),
      ),
    );
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);

    await expect(
      registry.invoke({
        callId: "call-1",
        toolName: "repository_status",
        args: {},
        ctx: { userId: "user-1" },
      }),
    ).resolves.toMatchObject({ ok: false, code: "sandbox_not_configured", retryable: false });
  });

  it("handles malformed error responses as tool failures", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 503 })));
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);

    await expect(
      registry.invoke({
        callId: "call-1",
        toolName: "repository_status",
        args: {},
        ctx: { userId: "user-1" },
      }),
    ).resolves.toMatchObject({ ok: false, retryable: true });
  });

  it("marks 503 sandbox_not_configured HTTP errors as non-retryable", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: { code: "sandbox_not_configured", message: "Not configured." } }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const registry = createRemoteGithubRepositoryToolRegistry(repository, request);

    await expect(
      registry.invoke({
        callId: "call-1",
        toolName: "repository_status",
        args: {},
        ctx: { userId: "user-1" },
      }),
    ).resolves.toMatchObject({ ok: false, code: "sandbox_not_configured", retryable: false });
  });
});
