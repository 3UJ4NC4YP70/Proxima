/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { z } from "zod";
import {
  executePersistentShellCommand,
  getPersistentCloudSandboxProvider,
} from "@/lib/cloud/sandbox/service";
import { ApiError } from "@/lib/api/http";
import { verifyCommandApproval } from "@/lib/cloud/sandbox/approval";
import { SandboxConfigurationError, SandboxNotConfiguredError } from "@/lib/cloud/sandbox/config";
import { WorkspaceWriteConflictError } from "@/lib/cloud/sandbox/errors";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import {
  assertSafeCommandEnvironment,
  redactSensitiveText,
  shellPermissionDescription,
  shellRequiresApproval,
} from "@/lib/execution/permission";
import { registerFilesystemTools } from "@/lib/execution/filesystem";
import type { AgentToolContext, AgentToolExecution } from "./types";
import type { AgentToolRegistry } from "./tools";

export const REAL_COMMAND_TIMEOUT_MS = 20_000;
export const DEVELOPMENT_TOOL_NAMES = [
  "shell_exec",
  "list_directory",
  "read_file",
  "write_file",
  "create_directory",
  "apply_patch",
  "search_files",
  "move_file",
  "delete_file",
  "get_file_info",
] as const;
const MAX_SHELL_COMMAND_CHARS = 4_000;
const MAX_SHELL_ENV_VALUES = 20;

export const shellExecSchema = z
  .object({
    command: z.string().min(1).max(MAX_SHELL_COMMAND_CHARS),
    cwd: z.string().max(512).optional(),
    timeoutMs: z.number().int().min(1_000).max(120_000).optional(),
    env: z
      .record(z.string(), z.string().max(4_096))
      .refine((value) => Object.keys(value).length <= MAX_SHELL_ENV_VALUES, "Too many environment variables.")
      .optional(),
  })
  .strict();

export type ShellToolInput = z.infer<typeof shellExecSchema> & {
  /** Legacy editor synchronization used by the existing run_command tool. */
  files?: {
    path: string;
    content: string;
    language?: string;
    expectedSha256?: string | null;
    expectedExists?: boolean;
  }[];
};

function shellFailure(error: unknown): AgentToolExecution {
  if (error instanceof ApiError && error.status === 403) {
    return {
      output: "",
      ok: false,
      error: "Explicit approval is required for this command.",
      code: "approval_required",
      retryable: false,
    };
  }
  if (error instanceof WorkspaceWriteConflictError) {
    return { output: "", ok: false, error: error.message, code: "write_conflict", retryable: false };
  }
  if (error instanceof WorkspacePathError) {
    return { output: "", ok: false, error: error.message, code: "invalid_cwd", retryable: false };
  }
  const configured = error instanceof SandboxConfigurationError || error instanceof SandboxNotConfiguredError;
  if (configured) {
    return {
      output: "",
      ok: false,
      error: "No durable real Linux shell is configured on this deployment. No simulated output was used.",
      code: "sandbox_not_configured",
      retryable: false,
    };
  }
  return {
    output: "",
    ok: false,
    error: "The real Linux shell could not complete the command. No simulated output was used.",
    code: "sandbox_failed",
    retryable: true,
  };
}

/** Execute genuine Bash in the user's durable provider and return only real output. */
export async function executeShellTool(input: ShellToolInput, ctx: AgentToolContext): Promise<AgentToolExecution> {
  try {
    assertSafeCommandEnvironment(input.env);
    if (shellRequiresApproval(input.command)) {
      verifyCommandApproval(
        ctx.userId,
        workspaceNameForUser(ctx.userId, process.env.VERCEL_ENV ?? "development"),
        input.command,
        input.cwd ?? WORKSPACE_ROOT,
        ctx.commandApproval,
      );
    }
    const workspaceFiles = (input.files ?? []).map((file) => ({
      path: file.path,
      content: file.content,
      language: file.language ?? file.path.split(".").pop() ?? "txt",
      expectedSha256: file.expectedSha256,
      expectedExists: file.expectedExists,
    }));
    const { result, cwd } = await executePersistentShellCommand(
      ctx.userId,
      {
        command: input.command,
        cwd: input.cwd,
        timeoutMs: input.timeoutMs ?? REAL_COMMAND_TIMEOUT_MS,
        env: input.env,
      },
      ctx.signal,
      workspaceFiles,
    );
    const output = JSON.stringify({
      command: input.command,
      cwd,
      stdout: redactSensitiveText(result.stdout),
      stderr: redactSensitiveText(result.stderr),
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      timedOut: result.timedOut,
      truncated: result.truncated,
      fileCount: workspaceFiles.length,
      provider: getPersistentCloudSandboxProvider().id,
      source: "real-linux",
      permission: shellPermissionDescription(input.command),
    });
    const ok = result.exitCode === 0 && !result.timedOut;
    return {
      output,
      ok,
      ...(!ok
        ? {
            error: result.timedOut
              ? `Command timed out after ${input.timeoutMs ?? REAL_COMMAND_TIMEOUT_MS}ms.`
              : `Command failed with exit code ${result.exitCode}.`,
            code: result.timedOut ? "command_timeout" : "command_failed",
            retryable: true,
          }
        : {}),
    };
  } catch (error) {
    return shellFailure(error);
  }
}

/** Repository mode must never fall back to the user's default workspace. */
export function unregisterDevelopmentTools(registry: AgentToolRegistry): AgentToolRegistry {
  for (const name of DEVELOPMENT_TOOL_NAMES) registry.unregister(name);
  return registry;
}

/** Add the real Bash and structured filesystem tools to the existing registry. */
export function registerDevelopmentTools(registry: AgentToolRegistry): AgentToolRegistry {
  if (!registry.get("shell_exec")) {
    registry.register({
      name: "shell_exec",
      description:
        "Execute real Bash in the signed-in user's durable isolated Linux workspace. Returns actual stdout, stderr, exit code, duration, cwd, timeout, and truncation metadata. Read-only inspection is automatic; external or unverified commands require approval.",
      permission: "workspace-write",
      requiresApproval: false,
      requiresApprovalFor: ({ command }) => shellRequiresApproval(command),
      schema: shellExecSchema,
      execute: (args, ctx) => executeShellTool(args, ctx),
    });
  }
  return registerFilesystemTools(registry);
}
