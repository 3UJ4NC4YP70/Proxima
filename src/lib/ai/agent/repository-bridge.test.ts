// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hasValidRepositoryToolBridgeToken,
  repositoryToolBridgeToken,
  repositoryToolBridgeUrl,
} from "./repository-bridge";

afterEach(() => vi.unstubAllEnvs());

describe("repository tool bridge capabilities", () => {
  it("binds the exact repository, tool, arguments, and approval step", () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    const args = { command: "git", args: ["status", "--short"] };
    const token = repositoryToolBridgeToken("user-1", "Octocat/Proxima", "repository_command", args);
    const input = {
      userId: "user-1",
      fullName: "octocat/proxima",
      toolName: "repository_command",
      args: { args: ["status", "--short"], command: "git" },
    };

    expect(hasValidRepositoryToolBridgeToken(token, input)).toBe(true);
    expect(hasValidRepositoryToolBridgeToken(token, { ...input, toolName: "repository_read" })).toBe(false);
    expect(hasValidRepositoryToolBridgeToken(token, { ...input, fullName: "octocat/other" })).toBe(false);
    expect(
      hasValidRepositoryToolBridgeToken(token, { ...input, args: { command: "git", args: ["push"] } }),
    ).toBe(false);
    expect(hasValidRepositoryToolBridgeToken(null, input)).toBe(false);
  });

  it("binds approval to the paused checkpoint step", () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    const input = {
      userId: "user-1",
      fullName: "octocat/proxima",
      toolName: "repository_delete",
      args: { path: "old.txt" },
      approvedStepId: "step-1",
    };
    const token = repositoryToolBridgeToken(
      input.userId,
      input.fullName,
      input.toolName,
      input.args,
      input.approvedStepId,
    );

    expect(hasValidRepositoryToolBridgeToken(token, input)).toBe(true);
    expect(hasValidRepositoryToolBridgeToken(token, { ...input, approvedStepId: "step-2" })).toBe(false);
    expect(
      hasValidRepositoryToolBridgeToken(token, { ...input, approvedStepId: undefined }),
    ).toBe(false);
  });

  it("keeps internal requests on the request origin", () => {
    const request = new Request("https://example.test/api/chat", {
      headers: { "x-forwarded-host": "attacker.invalid" },
    });
    expect(repositoryToolBridgeUrl(request).origin).toBe("https://example.test");
  });

  it("fails closed when AUTH_SECRET is not configured", () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(() => repositoryToolBridgeToken("user-1", "octocat/proxima", "repository_read", {})).toThrow(
      /AUTH_SECRET/,
    );
    expect(
      hasValidRepositoryToolBridgeToken("anything", {
        userId: "user-1",
        fullName: "octocat/proxima",
        toolName: "repository_read",
        args: {},
      }),
    ).toBe(false);
  });
});
