/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { sanitizeFilePath } from "@/lib/chat/client/code-bundle";

export const MAX_REAL_SHELL_FILES = 40;
export const MAX_REAL_SHELL_FILE_BYTES = 1024 * 1024;
export const MAX_REAL_SHELL_BODY_BYTES = 8 * 1024 * 1024;

export type RealShellFile = {
  path: string;
  content: string;
  expectedSha256?: string | null;
  expectedExists?: boolean;
};
export type RealShellResult = {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  source: "real-linux";
};

export class RealShellError extends Error {
  constructor(
    message: string,
    public readonly code = "real_shell_failed",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "RealShellError";
  }
}

export type RealShellChanges = {
  files: RealShellFile[];
  removeFiles: string[];
};

async function expectedVersion(content: string, exists: boolean): Promise<Pick<RealShellFile, "expectedSha256" | "expectedExists">> {
  if (!exists) return { expectedExists: false, expectedSha256: null };
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  const expectedSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { expectedExists: true, expectedSha256 };
}

function assertSafeFile(file: RealShellFile): void {
  if (!file.path || sanitizeFilePath(file.path) !== file.path) {
    throw new RealShellError(`Invalid workspace file path: ${file.path}`, "invalid_workspace_path");
  }
  if (new TextEncoder().encode(file.content).length > MAX_REAL_SHELL_FILE_BYTES) {
    throw new RealShellError(`Workspace file is larger than 1 MiB: ${file.path}`, "file_too_large");
  }
}

/** Compute a minimal editor-to-Linux sync; never send stale full snapshots. */
export function getRealShellChanges(
  files: readonly RealShellFile[],
  previous: ReadonlyMap<string, string>,
): RealShellChanges {
  const currentPaths = new Set<string>();
  const changed: RealShellFile[] = [];
  for (const file of files) {
    assertSafeFile(file);
    currentPaths.add(file.path);
    if (previous.get(file.path) !== file.content) changed.push({ path: file.path, content: file.content });
  }
  const removeFiles = Array.from(previous.keys()).filter((path) => !currentPaths.has(path));
  if (changed.length > MAX_REAL_SHELL_FILES || removeFiles.length > MAX_REAL_SHELL_FILES) {
    throw new RealShellError(
      `A terminal sync is limited to ${MAX_REAL_SHELL_FILES} changed files and ${MAX_REAL_SHELL_FILES} deletions at a time.`,
      "too_many_files",
    );
  }
  return { files: changed, removeFiles };
}

function parseResult(value: unknown): RealShellResult {
  if (!value || typeof value !== "object") throw new RealShellError("The real Linux shell returned no result.");
  const result = (value as { result?: unknown }).result;
  if (!result || typeof result !== "object") {
    throw new RealShellError("The real Linux shell returned an invalid response. No simulated output was used.");
  }
  const raw = result as Record<string, unknown>;
  if (
    typeof raw.command !== "string" ||
    typeof raw.cwd !== "string" ||
    typeof raw.stdout !== "string" ||
    typeof raw.stderr !== "string" ||
    typeof raw.exitCode !== "number" ||
    !Number.isFinite(raw.exitCode) ||
    typeof raw.durationMs !== "number" ||
    !Number.isFinite(raw.durationMs) ||
    raw.source !== "real-linux"
  ) {
    throw new RealShellError("The real Linux shell returned an invalid response. No simulated output was used.");
  }
  return {
    command: raw.command,
    cwd: raw.cwd,
    stdout: raw.stdout,
    stderr: raw.stderr,
    exitCode: raw.exitCode,
    durationMs: raw.durationMs,
    timedOut: raw.timedOut === true,
    truncated: raw.truncated === true,
    source: "real-linux",
  };
}

async function responseError(response: Response): Promise<RealShellError> {
  const body = (await response.json().catch(() => null)) as
    | { error?: { message?: string; code?: string } }
    | null;
  return new RealShellError(
    body?.error?.message || `The real Linux shell request failed (${response.status}). No simulated output was used.`,
    body?.error?.code || "real_shell_http",
    response.status,
  );
}

export type ExecuteRealShellOptions = {
  command: string;
  cwd: string;
  files: readonly RealShellFile[];
  syncedFiles: ReadonlyMap<string, string>;
  fetcher?: typeof fetch;
  /** Called by the terminal UI after an explicit destructive-action confirmation. */
  approveDelete?: (paths: readonly string[]) => boolean | Promise<boolean>;
  /** Called only when the server classifies the command as approval-gated. */
  approveCommand?: (command: string) => boolean | Promise<boolean>;
};

async function requestApproval(
  fetcher: typeof fetch,
  body: Record<string, unknown>,
): Promise<string> {
  let response: Response;
  try {
    response = await fetcher("/api/cloud-sandbox/shell/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new RealShellError("Could not reach the execution approval service.", "approval_unavailable", 503);
  }
  if (!response.ok) throw await responseError(response);
  const approvalBody = (await response.json().catch(() => null)) as { approvalToken?: unknown } | null;
  if (typeof approvalBody?.approvalToken !== "string") {
    throw new RealShellError("The server did not issue a valid execution approval.", "approval_failed", 502);
  }
  return approvalBody.approvalToken;
}

/**
 * Execute through the authenticated same-origin Linux bridge. The returned
 * snapshot is committed only after a valid real-linux response, so a failed
 * request can be retried without losing file changes.
 */
export async function executeRealShellCommand({
  command,
  cwd,
  files,
  syncedFiles,
  fetcher = fetch,
  approveDelete,
  approveCommand,
}: ExecuteRealShellOptions): Promise<{ result: RealShellResult; syncedFiles: Map<string, string> }> {
  const changes = getRealShellChanges(files, syncedFiles);
  const payload: Record<string, unknown> = { command, cwd };
  if (changes.removeFiles.length > 0) {
    if (!approveDelete || !(await approveDelete(changes.removeFiles))) {
      throw new RealShellError(
        "File deletion requires explicit approval.",
        "approval_required",
        403,
      );
    }
    payload.removeFiles = changes.removeFiles;
    payload.removeFileVersions = await Promise.all(
      changes.removeFiles.map(async (path) => ({
        path,
        ...(await expectedVersion(syncedFiles.get(path) ?? "", syncedFiles.has(path))),
      })),
    );
    payload.deleteApproval = await requestApproval(fetcher, { paths: changes.removeFiles });
  }
  if (changes.files.length) {
    payload.files = await Promise.all(
      changes.files.map(async (file) => ({
        ...file,
        ...(await expectedVersion(syncedFiles.get(file.path) ?? "", syncedFiles.has(file.path))),
      })),
    );
  }
  const body = JSON.stringify(payload);
  if (new TextEncoder().encode(body).length > MAX_REAL_SHELL_BODY_BYTES) {
    throw new RealShellError("The editor changes are too large for one Linux shell sync.", "file_sync_too_large");
  }

  const sendShell = async (requestBody: string): Promise<Response> => {
    try {
      return await fetcher("/api/cloud-sandbox/shell", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: requestBody,
        cache: "no-store",
      });
    } catch (error) {
      if (error instanceof RealShellError) throw error;
      throw new RealShellError(
        "Could not reach the real Linux shell. No simulated output was used.",
        "real_shell_unavailable",
      );
    }
  };

  let response = await sendShell(body);
  if (response.status === 403) {
    const errorBody = (await response.clone().json().catch(() => null)) as
      | { error?: { code?: string } }
      | null;
    if (errorBody?.error?.code === "command_approval_required") {
      if (!approveCommand || !(await approveCommand(command))) {
        throw new RealShellError("Explicit command approval was denied.", "command_approval_required", 403);
      }
      payload.commandApproval = await requestApproval(fetcher, { command, cwd });
      response = await sendShell(JSON.stringify(payload));
    }
  }
  if (!response.ok) throw await responseError(response);
  const result = parseResult(await response.json().catch(() => null));

  const nextSyncedFiles = new Map(syncedFiles);
  for (const file of changes.files) nextSyncedFiles.set(file.path, file.content);
  for (const path of changes.removeFiles) nextSyncedFiles.delete(path);
  return { result, syncedFiles: nextSyncedFiles };
}
