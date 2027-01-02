/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  requireApiUserId: vi.fn(),
  enforceRateLimit: vi.fn(),
  getPersistentUserWorkspace: vi.fn(),
  writeFile: vi.fn(),
  readFile: vi.fn(),
  runCommand: vi.fn(),
}));

vi.mock("@/lib/auth/api", () => ({ requireApiUserId: state.requireApiUserId }));
vi.mock("@/lib/rate-limit", () => ({
  RATE_LIMITS: { api: { limit: 120, windowMs: 60_000 } },
  enforceRateLimit: state.enforceRateLimit,
}));
vi.mock("@/lib/cloud/sandbox/service", () => ({
  getPersistentUserWorkspace: state.getPersistentUserWorkspace,
}));

const { ApiError } = await import("@/lib/api/http");
const { buildZipArchive } = await import("@/lib/chat/client/zip");
const { GET, POST } = await import("./route");

function request(method: "GET" | "POST", body?: unknown) {
  return new Request("http://localhost/api/agent/project-zip", {
    method,
    headers: {
      host: "localhost",
      origin: "http://localhost",
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const zipBody = (entries: { path: string; content: string }[], name = "app.zip") => ({
  name,
  dataBase64: Buffer.from(buildZipArchive(entries)).toString("base64"),
});

beforeEach(() => {
  vi.clearAllMocks();
  state.requireApiUserId.mockResolvedValue("user-1");
  state.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 120,
    remaining: 119,
    resetAt: new Date(Date.now() + 60_000),
    retryAfterSeconds: 60,
  });
  state.writeFile.mockResolvedValue(undefined);
  state.getPersistentUserWorkspace.mockResolvedValue({
    writeFile: state.writeFile,
    readFile: state.readFile,
    runCommand: state.runCommand,
  });
});

describe("POST /api/agent/project-zip", () => {
  it("unzips text files into the agent workspace", async () => {
    const response = await POST(
      request("POST", zipBody([
        { path: "src/index.ts", content: "export {};" },
        { path: "package.json", content: "{}" },
      ])),
      undefined as never,
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.fileCount).toBe(2);
    expect(state.writeFile).toHaveBeenCalledTimes(2);
    const writtenPaths = state.writeFile.mock.calls.map((call) => call[0]);
    expect(writtenPaths).toContain("/workspace/src/index.ts");
    expect(writtenPaths).toContain("/workspace/package.json");
  });

  it("rejects bytes that are not a zip", async () => {
    const response = await POST(
      request("POST", { name: "nope.zip", dataBase64: Buffer.from("hello").toString("base64") }),
      undefined as never,
    );
    expect(response.status).toBe(400);
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it("requires sign-in", async () => {
    state.requireApiUserId.mockRejectedValue(new ApiError(401, "unauthorized", "Please sign in."));
    const response = await POST(request("POST", zipBody([{ path: "a.ts", content: "x" }])), undefined as never);
    expect(response.status).toBe(401);
    expect(state.writeFile).not.toHaveBeenCalled();
  });
});

describe("GET /api/agent/project-zip", () => {
  it("returns the workspace text files and skips binaries", async () => {
    state.runCommand.mockResolvedValue({
      cmd: "find",
      args: [],
      cwd: "/workspace",
      exitCode: 0,
      stdout: "./src/index.ts\n./logo.png\n./README.md\n",
      stderr: "",
      durationMs: 1,
      timedOut: false,
      truncated: false,
    });
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith("index.ts")) return Buffer.from("export {};", "utf8");
      if (path.endsWith("README.md")) return Buffer.from("# App", "utf8");
      return Buffer.from([137, 80, 78, 71, 0, 1]);
    });

    const response = await GET(request("GET"), undefined as never);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.files.map((f: { path: string }) => f.path)).toEqual(["src/index.ts", "README.md"]);
    expect(body.files[0].content).toBe("export {};");
    expect(body.skippedCount).toBe(1);
  });

  it("requires sign-in", async () => {
    state.requireApiUserId.mockRejectedValue(new ApiError(401, "unauthorized", "Please sign in."));
    const response = await GET(request("GET"), undefined as never);
    expect(response.status).toBe(401);
  });
});
