/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { posix } from "node:path";
import { WORKSPACE_ROOT } from "./types";

export class WorkspacePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkspacePathError";
  }
}

/** Resolve a user/tool supplied path inside the sandbox's /workspace root. */
export function resolveWorkspacePath(input: string): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 512) {
    throw new WorkspacePathError("A workspace path must contain between 1 and 512 characters.");
  }
  if (input.includes("\0") || input.includes("\\") || /[\r\n]/.test(input)) {
    throw new WorkspacePathError("Workspace paths cannot contain null bytes, backslashes, or newlines.");
  }

  const normalized = posix.normalize(posix.isAbsolute(input) ? input : posix.join(WORKSPACE_ROOT, input));
  if (normalized !== WORKSPACE_ROOT && !normalized.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new WorkspacePathError("Paths must stay inside /workspace.");
  }
  if (input.split("/").includes("..")) {
    throw new WorkspacePathError("Parent-directory segments are not allowed in workspace paths.");
  }
  return normalized;
}

export function workspaceRelativePath(input: string): string {
  const resolved = resolveWorkspacePath(input);
  return resolved === WORKSPACE_ROOT ? "" : resolved.slice(WORKSPACE_ROOT.length + 1);
}
