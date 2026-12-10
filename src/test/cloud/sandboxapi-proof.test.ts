/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { SandboxApiClient, SandboxApiProvider } from "@/lib/cloud/sandbox/sandboxapi";
import { proveSandboxApi } from "@/lib/cloud/sandbox/sandboxapi-proof";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SandboxAPI proof", () => {
  it("proves real runtimes, streams, exit codes, and session file read-back", async () => {
    const execute = vi.spyOn(SandboxApiClient.prototype, "execute").mockImplementation(async (input) => {
      if (input.language === "python3") {
        return { status: "completed", stdout: "3.12.3\n", stderr: "", exit_code: 0, execution_time_ms: 1 };
      }
      if (input.language === "javascript") {
        return {
          status: "completed",
          stdout: input.code.includes("process.version") ? "v22.21.0\n" : "10.9.8\n",
          stderr: "",
          exit_code: 0,
          execution_time_ms: 1,
        };
      }
      if (input.code.includes("exit 7")) {
        return { status: "error", stdout: "proof-stdout\n", stderr: "proof-stderr\n", exit_code: 7 };
      }
      if (input.code === "uname -a") {
        return { status: "completed", stdout: "Linux sandboxapi-proof\n", stderr: "", exit_code: 0 };
      }
      return { status: "completed", stdout: "bash 5.2\n", stderr: "", exit_code: 0 };
    });
    const createSession = vi
      .spyOn(SandboxApiClient.prototype, "createSession")
      .mockResolvedValue({ id: "sess_test" });
    const executeInSession = vi.spyOn(SandboxApiClient.prototype, "executeInSession").mockResolvedValue({
      status: "completed",
      stdout: "",
      stderr: "",
      exit_code: 0,
      execution_time_ms: 1,
    });
    const upload = vi.spyOn(SandboxApiClient.prototype, "uploadSessionFile").mockResolvedValue({});
    const download = vi
      .spyOn(SandboxApiClient.prototype, "downloadSessionFile")
      .mockImplementation(async (_id, path) =>
        Buffer.from(
          path === "proof-command.txt"
            ? "created by a real Linux command\n"
            : "written through the provider file API\n",
        ),
      );
    const remove = vi.spyOn(SandboxApiClient.prototype, "deleteSession").mockResolvedValue(undefined);

    const provider = new SandboxApiProvider(new SandboxApiClient({ key: "sbx_test_secret" }));
    const proof = await proveSandboxApi(provider);

    expect(proof.provider).toBe("sandboxapi");
    expect(proof.linux).toContain("Linux");
    expect(proof.nodeVersion).toBe("v22.21.0");
    expect(proof.pythonVersion).toBe("3.12.3");
    expect(proof.files).toHaveLength(2);
    expect(proof.files.every((file) => file.readBackMatches)).toBe(true);
    expect(execute).toHaveBeenCalledTimes(6);
    expect(createSession).toHaveBeenCalledWith("bash", undefined);
    expect(executeInSession).toHaveBeenCalledWith("sess_test", expect.any(String), 30, undefined);
    expect(upload).toHaveBeenCalledWith("sess_test", "proof-adapter.txt", expect.any(String), undefined);
    expect(download).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith("sess_test");
  });
});
