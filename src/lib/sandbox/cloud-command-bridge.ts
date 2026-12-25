/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { executeUserCommand } from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import type { ExecutedCommandRun } from "./chat-command-bridge";

const MAX_COMMAND_CHARS = 2_000;
const MAX_OUTPUT_CHARS = 12_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 90_000;

function clip(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  const omitted = text.length - MAX_OUTPUT_CHARS;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n… (${omitted} more characters truncated)`;
}

/**
 * Runs PROXIMA's `<proxima_cmd>` commands in the user's persistent, isolated
 * Linux cloud sandbox instead of the virtual in-memory command prompt.
 *
 * Each line runs through `bash -lc` inside `/workspace`, so the coding agent
 * can use real git, npm, python3, file edits, tests, and pipes — with the same
 * `ExecutedCommandRun` shape used by existing collapsible terminal cards.
 */
export async function executeCloudChatCommands(
  commands: readonly string[],
  userId: string,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    onCommandStart?: (command: string, index: number, total: number) => void;
    onCommandFinish?: (run: ExecutedCommandRun, index: number, total: number) => void;
    stepDelayMs?: number;
  },
): Promise<{ runs: ExecutedCommandRun[] }> {
  if (!userId) throw new Error("A signed-in user is required for cloud commands.");
  const runs: ExecutedCommandRun[] = [];
  const timeoutMs = options?.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;

  for (let i = 0; i < commands.length; i += 1) {
    const command = commands[i]!.trim();
    options?.onCommandStart?.(command, i, commands.length);
    if (options?.stepDelayMs && options.stepDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, options.stepDelayMs));
    }
    const started = Date.now();
    const result = await executeUserCommand(
      userId,
      {
        cmd: "bash",
        args: ["-lc", command.slice(0, MAX_COMMAND_CHARS)],
        cwd: WORKSPACE_ROOT,
        timeoutMs,
        signal: options?.signal,
      },
      options?.signal,
    );
    const run: ExecutedCommandRun = {
      command,
      cwd: WORKSPACE_ROOT,
      stdout: clip(result.stdout),
      stderr: clip(result.stderr),
      exitCode: result.exitCode,
      durationMs: Math.max(1, result.durationMs || Date.now() - started),
    };
    runs.push(run);
    options?.onCommandFinish?.(run, i, commands.length);
  }

  return { runs };
}
