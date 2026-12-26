/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  cloudSandboxNameSchema,
  getRemoteSandboxConfig,
  getSandboxApiConfig,
  isCloudSandboxConfigured,
  isPersistentCloudSandboxConfigured,
  resolveVercelSandboxCredentials,
  SandboxConfigurationError,
  SandboxNotConfiguredError,
} from "@/lib/cloud/sandbox/config";
import { getPersistentCloudSandboxProvider } from "@/lib/cloud/sandbox/service";
import { createBoundedOutput } from "@/lib/cloud/sandbox/output";
import { resolveWorkspacePath, WorkspacePathError } from "@/lib/cloud/sandbox/path";
import {
  createWorkspaceSchema,
  workspaceCommandSchema,
  workspaceFileSchema,
} from "@/lib/cloud/sandbox/validation";

describe("Vercel Sandbox configuration", () => {
  it("fails explicitly when no credentials are present", () => {
    expect(() => resolveVercelSandboxCredentials({})).toThrow(SandboxNotConfiguredError);
    expect(isCloudSandboxConfigured({})).toBe(false);
  });

  it("prefers OIDC and strips surrounding quotes", () => {
    expect(
      resolveVercelSandboxCredentials({
        VERCEL_OIDC_TOKEN: '  "oidc-token"  ',
        VERCEL_TOKEN: "ignored",
      }),
    ).toEqual({ mode: "oidc" });
  });

  it("uses runtime OIDC for persistent workspaces when Vercel is present", () => {
    expect(resolveVercelSandboxCredentials({ VERCEL: "1" })).toEqual({ mode: "oidc" });
    expect(getPersistentCloudSandboxProvider({ VERCEL: "1", SANDBOXAPI_KEY: "legacy-key" }).id).toBe("vercel");
  });

  it("rejects ephemeral-only configuration for persistent repository workspaces", () => {
    expect(() => getPersistentCloudSandboxProvider({ SANDBOXAPI_KEY: "legacy-key" })).toThrow(
      SandboxConfigurationError,
    );
  });

  it("accepts a complete access-token setup with team or org id", () => {
    expect(
      resolveVercelSandboxCredentials({
        VERCEL_TOKEN: " token ",
        VERCEL_ORG_ID: "team_123",
        VERCEL_PROJECT_ID: "prj_123",
      }),
    ).toEqual({ mode: "token", token: "token", teamId: "team_123", projectId: "prj_123" });
    expect(
      resolveVercelSandboxCredentials({
        VERCEL_TOKEN: "token",
        VERCEL_TEAM_ID: "team_456",
        VERCEL_PROJECT_ID: "prj_123",
      }),
    ).toEqual({ mode: "token", token: "token", teamId: "team_456", projectId: "prj_123" });
  });

  it("rejects partial access-token configuration", () => {
    expect(() =>
      resolveVercelSandboxCredentials({ VERCEL_TOKEN: "token", VERCEL_PROJECT_ID: "prj_123" }),
    ).toThrow(SandboxConfigurationError);
    expect(isCloudSandboxConfigured({ VERCEL_TOKEN: "token" })).toBe(false);
  });

  it("validates provider sandbox names", () => {
    expect(cloudSandboxNameSchema.parse("proxima-abc123")).toBe("proxima-abc123");
    expect(() => cloudSandboxNameSchema.parse("Proxima_abc")).toThrow();
    expect(() => cloudSandboxNameSchema.parse("x".repeat(49))).toThrow();
  });

  it("resolves the optional separate sandbox API configuration", () => {
    expect(getRemoteSandboxConfig({})).toBeNull();
    expect(
      getRemoteSandboxConfig({
        SANDBOX_API_URL: "https://sandbox.example.com/",
        SANDBOX_API_SECRET: "secret",
      }),
    ).toEqual({ url: "https://sandbox.example.com", secret: "secret" });
    expect(() => getRemoteSandboxConfig({ SANDBOX_API_URL: "https://sandbox.example.com" })).toThrow(
      SandboxConfigurationError,
    );
    expect(() =>
      getRemoteSandboxConfig({ SANDBOX_API_URL: "http://sandbox.example.com", SANDBOX_API_SECRET: "secret" }),
    ).toThrow(SandboxConfigurationError);
  });

  it("resolves a direct SandboxAPI key before other providers", () => {
    expect(getSandboxApiConfig({})).toBeNull();
    expect(getSandboxApiConfig({ SANDBOXAPI_KEY: '  "sbx_test"  ' })).toEqual({ key: "sbx_test" });
    expect(
      isCloudSandboxConfigured({
        SANDBOXAPI_KEY: "sbx_test",
        SANDBOX_API_URL: "https://sandbox.example.com",
      }),
    ).toBe(true);
    expect(isCloudSandboxConfigured({ SANDBOXAPI_KEY: "sbx_test" })).toBe(true);
  });

  it("treats a valid separate API as the configured provider", () => {
    expect(
      isCloudSandboxConfigured({
        SANDBOX_API_URL: "https://sandbox.example.com",
        SANDBOX_API_SECRET: "secret",
      }),
    ).toBe(true);
    expect(
      isCloudSandboxConfigured({
        SANDBOX_API_URL: "https://sandbox.example.com",
        VERCEL_OIDC_TOKEN: "oidc-token",
      }),
    ).toBe(false);
  });

  it("excludes ephemeral SandboxAPI mode from durable chat workspaces", () => {
    expect(isPersistentCloudSandboxConfigured({ SANDBOXAPI_KEY: "legacy-key" })).toBe(false);
    expect(
      isPersistentCloudSandboxConfigured({
        SANDBOX_API_URL: "https://sandbox.example.com",
        SANDBOX_API_SECRET: "secret",
      }),
    ).toBe(true);
    expect(isPersistentCloudSandboxConfigured({ VERCEL: "1" })).toBe(true);
  });
});

describe("workspace path confinement", () => {
  it("resolves relative and absolute paths under /workspace", () => {
    expect(resolveWorkspacePath("src/app.ts")).toBe("/workspace/src/app.ts");
    expect(resolveWorkspacePath("/workspace/src/app.ts")).toBe("/workspace/src/app.ts");
    expect(resolveWorkspacePath("/workspace")).toBe("/workspace");
  });

  it("rejects traversal, host paths, backslashes, and line breaks", () => {
    for (const path of ["../etc/passwd", "src/../../etc/passwd", "/etc/passwd", "..\\escape", "a\nb"]) {
      expect(() => resolveWorkspacePath(path)).toThrow(WorkspacePathError);
    }
  });
});

describe("bounded command output", () => {
  it("retains a byte-bounded prefix and reports truncation", () => {
    const output = createBoundedOutput(5);
    output.append("abc");
    output.append("defgh");
    expect(output.text()).toBe("abcde");
    expect(output.truncated()).toBe(true);
  });

  it("does not report truncation when output fits exactly", () => {
    const output = createBoundedOutput(3);
    output.append("abc");
    expect(output.text()).toBe("abc");
    expect(output.truncated()).toBe(false);
  });
});

describe("cloud sandbox request validation", () => {
  it("applies command defaults and rejects unknown fields", () => {
    expect(workspaceCommandSchema.parse({ cmd: "node" })).toMatchObject({
      cmd: "node",
      args: [],
      cwd: "/workspace",
    });
    expect(() => workspaceCommandSchema.parse({ cmd: "node", name: "other-user" })).toThrow();
    expect(() => workspaceCommandSchema.parse({ cmd: "node; rm -rf /" })).toThrow();
    expect(() => workspaceCommandSchema.parse({ cmd: "node", timeoutMs: 300_001 })).toThrow();
  });

  it("bounds file payloads and workspace display names", () => {
    expect(workspaceFileSchema.parse({ path: "a.txt", content: "ok" })).toEqual({
      path: "a.txt",
      content: "ok",
    });
    expect(() =>
      workspaceFileSchema.parse({ path: "a.txt", content: "x".repeat(1024 * 1024 + 1) }),
    ).toThrow();
    expect(createWorkspaceSchema.parse({})).toEqual({ name: "Coding workspace" });
  });
});
