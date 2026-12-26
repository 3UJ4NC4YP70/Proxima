/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { createHash } from "node:crypto";

import { getRemoteSandboxConfig, resolveVercelSandboxCredentials } from "./config";
import { SandboxProofError } from "./errors";
import type {
  CloudSandboxHandle,
  CloudSandboxProvider,
  SandboxCommandResult,
  SandboxProof,
  SandboxProofFile,
} from "./types";

function firstLine(value: string): string {
  return value.split("\n")[0]?.trim() ?? "";
}

function requireSuccess(result: SandboxCommandResult, label: string): void {
  if (result.exitCode !== 0) {
    throw new SandboxProofError(
      `${label} failed with exit code ${result.exitCode}: ${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
}

async function proveFile(
  handle: CloudSandboxHandle,
  path: string,
  content: string,
  createdBy: SandboxProofFile["createdBy"],
  signal?: AbortSignal,
): Promise<SandboxProofFile> {
  const readBack = await handle.readFile(path, signal);
  if (!readBack) throw new SandboxProofError(`Could not read back ${path}.`);
  const expected = Buffer.from(content, "utf8");
  return {
    path,
    bytes: readBack.length,
    sha256: createHash("sha256").update(readBack).digest("hex"),
    readBackMatches: readBack.equals(expected),
    createdBy,
  };
}

/**
 * Runs the mandatory real-provider proof against any configured provider.
 * This must only be called from a trusted server context: it creates a real
 * Linux workspace and consumes quota.
 */
export async function proveSandbox(
  provider: CloudSandboxProvider,
  options: { signal?: AbortSignal } = {},
): Promise<SandboxProof> {
  const { signal } = options;
  const sandboxName = `proxima-proof-${Date.now()}`;
  let handle: CloudSandboxHandle | undefined;
  let completed = false;

  try {
    handle = await provider.create({
      name: sandboxName,
      persistent: false,
      timeoutMs: 10 * 60_000,
      signal,
    });

    const commands: SandboxCommandResult[] = [];
    const run = async (cmd: string, args: string[] = [], timeoutMs = 30_000) => {
      const result = await handle!.runCommand({ cmd, args, timeoutMs, signal });
      commands.push(result);
      return result;
    };

    const uname = await run("uname", ["-a"]);
    requireSuccess(uname, "uname");
    if (!uname.stdout.toLowerCase().includes("linux")) {
      throw new SandboxProofError(`Expected a Linux VM, received: ${uname.stdout.trim()}`);
    }

    const bash = await run("bash", ["--version"]);
    const node = await run("node", ["--version"]);
    const npm = await run("npm", ["--version"]);
    const python = await run("python3", ["--version"]);
    for (const [label, result] of [
      ["bash", bash],
      ["node", node],
      ["npm", npm],
      ["python3", python],
    ] as const) {
      requireSuccess(result, label);
    }

    const streams = await run("bash", [
      "-c",
      'printf "proof-stdout\\n"; printf "proof-stderr\\n" >&2; exit 7',
    ]);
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

    const commandPath = "/workspace/proof-command.txt";
    const commandContent = "created by a real Linux command\n";
    const createByCommand = await run("bash", [
      "-c",
      'printf %s "$1" > "$2"',
      "proxima-proof",
      commandContent,
      commandPath,
    ]);
    requireSuccess(createByCommand, "command file creation");

    const adapterPath = "/workspace/proof-adapter.txt";
    const adapterContent = "written through the provider file API\n";
    await handle.writeFile(adapterPath, adapterContent, signal);

    const files = [
      await proveFile(handle, commandPath, commandContent, "command", signal),
      await proveFile(handle, adapterPath, adapterContent, "adapter", signal),
    ];
    if (files.some((file) => !file.readBackMatches)) {
      throw new SandboxProofError("A file did not read back byte-for-byte.");
    }

    const proof: SandboxProof = {
      provider: provider.id,
      sandboxName,
      linux: uname.stdout.trim(),
      bashVersion: firstLine(bash.stdout),
      nodeVersion: firstLine(node.stdout),
      npmVersion: firstLine(npm.stdout),
      pythonVersion: firstLine(python.stdout || python.stderr),
      files,
      commands,
      verifiedAt: new Date().toISOString(),
    };
    completed = true;
    return proof;
  } finally {
    if (handle) {
      try {
        // Cleanup must still run when the browser aborts the request.
        await handle.delete();
      } catch (error) {
        console.error("[sandbox-proof] cleanup failed:", error);
        if (completed) {
          throw new SandboxProofError("The proof completed, but sandbox cleanup failed.");
        }
      }
    }
  }
}

/** Direct Vercel provider proof, with the SDK loaded only after the credential gate. */
export async function proveVercelSandbox(options: { signal?: AbortSignal } = {}): Promise<SandboxProof> {
  resolveVercelSandboxCredentials();

  // Load the SDK only after the credential gate, so missing setup fails without
  // attempting a network request or looking like a successful proof.
  const { VercelSandboxProvider } = await import("./vercel");
  return proveSandbox(new VercelSandboxProvider(), options);
}

/** Proof for the provider PROXIMA will actually use in this environment. */
export async function proveConfiguredSandbox(options: { signal?: AbortSignal } = {}): Promise<SandboxProof> {
  const { getLocalRealShellConfig } = await import("../../../../Shell/ProximaLinuxRealShell/index");
  const local = getLocalRealShellConfig();
  if (local) {
    const { ProximaLinuxRealShellProvider } = await import(
      "../../../../Shell/ProximaLinuxRealShell/index"
    );
    return proveSandbox(new ProximaLinuxRealShellProvider(local), options);
  }

  const remote = getRemoteSandboxConfig();
  if (remote) {
    const { RemoteSandboxProvider } = await import("./remote");
    return proveSandbox(new RemoteSandboxProvider(remote), options);
  }
  return proveVercelSandbox(options);
}
