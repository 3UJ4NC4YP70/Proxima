/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { createHash } from "node:crypto";

import { SandboxProofError } from "./errors";
import type { SandboxApiProvider } from "./sandboxapi";
import type { SandboxCommandResult, SandboxProof, SandboxProofFile } from "./types";

const SESSION_ROOT = "/home/sandbox";

function firstLine(value: string): string {
  return value.split("\n")[0]?.trim() ?? "";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function requireSuccess(result: SandboxCommandResult, label: string): void {
  if (result.exitCode !== 0) {
    throw new SandboxProofError(
      `${label} failed with exit code ${result.exitCode}: ${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
}

function proofFile(path: string, bytes: Buffer, expected: string, createdBy: SandboxProofFile["createdBy"]) {
  return {
    path,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    readBackMatches: bytes.equals(Buffer.from(expected, "utf8")),
    createdBy,
  } satisfies SandboxProofFile;
}

/**
 * SandboxAPI's synchronous executions are ephemeral, so the proof uses normal
 * one-shot executions for runtimes and a short-lived session for file CRUD.
 */
export async function proveSandboxApi(
  provider: SandboxApiProvider,
  options: { signal?: AbortSignal } = {},
): Promise<SandboxProof> {
  const client = provider.client;
  const { signal } = options;
  const commands: SandboxCommandResult[] = [];
  let sessionId: string | undefined;
  let completed = false;

  const run = async (
    language: string,
    code: string,
    meta: { cmd: string; args: string[]; cwd?: string },
  ): Promise<SandboxCommandResult> => {
    const started = Date.now();
    const result = await client.execute({ language, code, timeout: 30 }, signal);
    const command: SandboxCommandResult = {
      cmd: meta.cmd,
      args: meta.args,
      cwd: meta.cwd ?? "/workspace",
      exitCode: result.exit_code,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.execution_time_ms ?? Date.now() - started,
      timedOut: result.status === "timeout",
      truncated: result.truncated ?? false,
    };
    commands.push(command);
    return command;
  };

  try {
    const uname = await run("bash", "uname -a", { cmd: "uname", args: ["-a"] });
    requireSuccess(uname, "uname");
    if (!uname.stdout.toLowerCase().includes("linux")) {
      throw new SandboxProofError(`Expected Linux, received: ${uname.stdout.trim()}`);
    }

    const bash = await run("bash", "bash --version", { cmd: "bash", args: ["--version"] });
    const node = await run("javascript", "console.log(process.version)", {
      cmd: "node",
      args: ["--version"],
    });
    const npm = await run(
      "javascript",
      'const { execSync } = require("node:child_process"); process.stdout.write(execSync("npm --version", { encoding: "utf8" }));',
      { cmd: "npm", args: ["--version"] },
    );
    const python = await run("python3", "import sys; print(sys.version.split()[0])", {
      cmd: "python3",
      args: ["--version"],
    });
    for (const [label, result] of [
      ["bash", bash],
      ["node", node],
      ["npm", npm],
      ["python3", python],
    ] as const) {
      requireSuccess(result, label);
    }

    const streamCode = 'printf "proof-stdout\\n"; printf "proof-stderr\\n" >&2; exit 7';
    const streams = await run("bash", streamCode, { cmd: "bash", args: ["-c", streamCode] });
    if (
      streams.exitCode !== 7 ||
      streams.stdout !== "proof-stdout\n" ||
      streams.stderr !== "proof-stderr\n"
    ) {
      throw new SandboxProofError(
        `stdout/stderr/exit-code proof mismatch: ${JSON.stringify({
          exitCode: streams.exitCode,
          stdout: streams.stdout,
          stderr: streams.stderr,
        })}`,
      );
    }

    const session = await client.createSession("bash", signal);
    sessionId = session.id;

    const commandPath = "proof-command.txt";
    const commandContent = "created by a real Linux command\n";
    const createCode = `printf %s ${shellQuote(commandContent)} > ${shellQuote(`${SESSION_ROOT}/${commandPath}`)}`;
    const createByCommand = await client.executeInSession(session.id, createCode, 30, signal);
    commands.push({
      cmd: "bash",
      args: ["-c", createCode],
      cwd: "/workspace",
      exitCode: createByCommand.exit_code,
      stdout: createByCommand.stdout,
      stderr: createByCommand.stderr,
      durationMs: createByCommand.execution_time_ms ?? 0,
      timedOut: createByCommand.status === "timeout",
      truncated: createByCommand.truncated ?? false,
    });
    requireSuccess(commands.at(-1)!, "command file creation");

    const adapterPath = "proof-adapter.txt";
    const adapterContent = "written through the provider file API\n";
    await client.uploadSessionFile(session.id, adapterPath, adapterContent, signal);

    const [commandBytes, adapterBytes] = await Promise.all([
      client.downloadSessionFile(session.id, commandPath, signal),
      client.downloadSessionFile(session.id, adapterPath, signal),
    ]);
    const files = [
      proofFile(`/workspace/${commandPath}`, commandBytes, commandContent, "command"),
      proofFile(`/workspace/${adapterPath}`, adapterBytes, adapterContent, "adapter"),
    ];
    if (files.some((file) => !file.readBackMatches)) {
      throw new SandboxProofError("A SandboxAPI file did not read back byte-for-byte.");
    }

    const proof: SandboxProof = {
      provider: "sandboxapi",
      sandboxName: `sandboxapi-proof-${Date.now()}`,
      linux: uname.stdout.trim(),
      bashVersion: firstLine(bash.stdout),
      nodeVersion: firstLine(node.stdout),
      npmVersion: firstLine(npm.stdout),
      pythonVersion: firstLine(python.stdout),
      files,
      commands,
      verifiedAt: new Date().toISOString(),
    };
    completed = true;
    return proof;
  } finally {
    if (sessionId) {
      try {
        // Cleanup must still run when the browser aborts the request.
        await client.deleteSession(sessionId);
      } catch (error) {
        console.error("[sandbox-proof] SandboxAPI cleanup failed:", error);
        if (completed) throw new SandboxProofError("The proof completed, but SandboxAPI cleanup failed.");
      }
    }
  }
}
