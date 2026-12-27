/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  remoteCreated: false,
  vercelCreated: false,
  deleted: false,
  files: new Map<string, string>(),
}));

function fakeHandle() {
  return {
    provider: "vercel" as const,
    name: "proxima-proof-test",
    status: "running",
    async create() {
      return this;
    },
    async getOrCreate() {
      return this;
    },
    async open() {
      return this;
    },
    async runCommand({ cmd, args }: { cmd: string; args?: string[] }) {
      const base = {
        cmd,
        args: args ?? [],
        cwd: "/workspace",
        durationMs: 1,
        timedOut: false,
        truncated: false,
      };
      if (cmd === "uname") return { ...base, exitCode: 0, stdout: "Linux proof-test\n", stderr: "" };
      if (cmd === "bash" && args?.[0] === "--version")
        return { ...base, exitCode: 0, stdout: "bash 5\n", stderr: "" };
      if (cmd === "node") return { ...base, exitCode: 0, stdout: "v22.19.0\n", stderr: "" };
      if (cmd === "npm") return { ...base, exitCode: 0, stdout: "10.0.0\n", stderr: "" };
      if (cmd === "python3") return { ...base, exitCode: 0, stdout: "Python 3.12\n", stderr: "" };
      if (cmd === "bash" && args?.[1]?.includes("exit 7"))
        return { ...base, exitCode: 7, stdout: "proof-stdout\n", stderr: "proof-stderr\n" };
      if (cmd === "bash" && args?.includes("/workspace/proof-command.txt")) {
        state.files.set(args[4]!, args[3]!);
        return { ...base, exitCode: 0, stdout: "", stderr: "" };
      }
      throw new Error(`Unexpected proof command: ${cmd} ${args?.join(" ") ?? ""}`);
    },
    async writeFile(path: string, content: string) {
      state.files.set(path, content);
    },
    async readFile(path: string) {
      const content = state.files.get(path);
      return content === undefined ? null : Buffer.from(content);
    },
    async stop() {
      return {};
    },
    async delete() {
      state.deleted = true;
    },
  };
}

vi.mock("@/lib/cloud/sandbox/remote", () => ({
  RemoteSandboxProvider: class {
    id = "proxima-linux-real-shell" as const;
    constructor() {
      state.remoteCreated = true;
    }
    create = async () => fakeHandle();
    getOrCreate = async () => fakeHandle();
    open = async () => fakeHandle();
  },
}));

vi.mock("@/lib/cloud/sandbox/vercel", () => ({
  VercelSandboxProvider: class {
    id = "vercel" as const;
    constructor() {
      state.vercelCreated = true;
    }
    create = async () => fakeHandle();
    getOrCreate = async () => fakeHandle();
    open = async () => fakeHandle();
  },
}));

import { proveConfiguredSandbox } from "@/lib/cloud/sandbox/proof";

beforeEach(() => {
  state.remoteCreated = false;
  state.vercelCreated = false;
  state.deleted = false;
  state.files.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("configured sandbox proof", () => {
  it("runs the genuine proof contract through Proxima's own remote Linux shell", async () => {
    vi.stubEnv("SANDBOX_API_URL", "https://sandbox.example.com");
    vi.stubEnv("SANDBOX_API_SECRET", "s".repeat(32));

    const proof = await proveConfiguredSandbox();

    expect(state.remoteCreated).toBe(true);
    expect(state.vercelCreated).toBe(false);
    expect(proof.provider).toBe("proxima-linux-real-shell");
    expect(proof.files).toHaveLength(2);
    expect(proof.files.every((file) => file.readBackMatches)).toBe(true);
    expect(state.deleted).toBe(true);
  });

  it("keeps the direct Vercel fallback when no own-shell server is configured", async () => {
    vi.stubEnv("SANDBOX_API_URL", "");
    vi.stubEnv("SANDBOX_API_SECRET", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "oidc-token");

    const proof = await proveConfiguredSandbox();

    expect(state.remoteCreated).toBe(false);
    expect(state.vercelCreated).toBe(true);
    expect(proof.linux).toContain("Linux");
    expect(state.deleted).toBe(true);
  });
});
