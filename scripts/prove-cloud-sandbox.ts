import { createHash } from "node:crypto";
import { config } from "dotenv";
import {
  resolveVercelSandboxCredentials,
  SandboxConfigurationError,
  SandboxNotConfiguredError,
} from "../src/lib/cloud/sandbox/config";
import { SandboxProofError } from "../src/lib/cloud/sandbox/errors";
import type {
  CloudSandboxHandle,
  SandboxCommandResult,
  SandboxProof,
  SandboxProofFile,
} from "../src/lib/cloud/sandbox/types";

// Match Next.js local environment loading so `vercel env pull` is sufficient.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

function requireConfiguration(): void {
  resolveVercelSandboxCredentials();
}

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
): Promise<SandboxProofFile> {
  const readBack = await handle.readFile(path);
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

async function main(): Promise<void> {
  requireConfiguration();

  // Load the SDK only after the credential gate, so a missing setup fails
  // without attempting a network request or looking like a successful proof.
  const { VercelSandboxProvider } = await import("../src/lib/cloud/sandbox/vercel");
  const provider = new VercelSandboxProvider();
  const sandboxName = `proxima-proof-${Date.now()}`;
  let handle: CloudSandboxHandle | undefined;

  try {
    handle = await provider.create({
      name: sandboxName,
      persistent: false,
      timeoutMs: 10 * 60_000,
    });

    const commands: SandboxCommandResult[] = [];
    const run = async (cmd: string, args: string[] = [], timeoutMs = 30_000) => {
      const result = await handle!.runCommand({ cmd, args, timeoutMs });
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
    await handle.writeFile(adapterPath, adapterContent);

    const files = [
      await proveFile(handle, commandPath, commandContent, "command"),
      await proveFile(handle, adapterPath, adapterContent, "adapter"),
    ];
    if (files.some((file) => !file.readBackMatches)) {
      throw new SandboxProofError("A file did not read back byte-for-byte.");
    }

    const proof: SandboxProof = {
      provider: "vercel",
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
    process.stdout.write(`CLOUD_SANDBOX_PROOF=${JSON.stringify(proof)}\n`);
  } finally {
    if (handle) {
      await handle.delete().catch((error: unknown) => {
        console.error("[sandbox-proof] cleanup failed:", error);
        process.exitCode = 1;
      });
    }
  }
}

main().catch((error: unknown) => {
  if (error instanceof SandboxNotConfiguredError) {
    console.error("CLOUD_SANDBOX_PROOF_NOT_CONFIGURED:", error.message);
  } else if (error instanceof SandboxConfigurationError) {
    console.error("CLOUD_SANDBOX_PROOF_MISCONFIGURED:", error.message);
  } else {
    console.error("CLOUD_SANDBOX_PROOF_FAILED:", error);
  }
  process.exitCode = 1;
});
