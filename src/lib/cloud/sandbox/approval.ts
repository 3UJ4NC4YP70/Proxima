/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { ApiError, apiErrors } from "@/lib/api/http";
import { resolveWorkspacePath } from "./path";
import { workspaceNameForUser } from "./names";
import { WORKSPACE_ROOT } from "./types";

const APPROVAL_TTL_MS = 5 * 60_000;
const MAX_APPROVAL_PATHS = 40;

type BaseApprovalPayload = {
  userId: string;
  expiresAt: number;
  nonce: string;
};
type DeleteApprovalPayload = BaseApprovalPayload & { kind: "delete"; paths: string[]; scope: string };
type WorkspaceApprovalPayload = BaseApprovalPayload & { kind: "workspace"; workspaceId: string; scope: string };
type CommandApprovalPayload = BaseApprovalPayload & {
  kind: "command";
  scope: string;
  command: string;
  cwd: string;
};
type ApprovalPayload = DeleteApprovalPayload | WorkspaceApprovalPayload | CommandApprovalPayload;

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    throw new ApiError(503, "approval_not_configured", "Execution approval is not configured on this deployment.");
  }
  return value;
}

function signature(encoded: string): string {
  return createHmac("sha256", secret()).update(encoded).digest("base64url");
}

function issue(payload: ApprovalPayload): { token: string; expiresAt: Date } {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return { token: `${encoded}.${signature(encoded)}`, expiresAt: new Date(payload.expiresAt) };
}

function readVerified(token: string | undefined): ApprovalPayload {
  if (!token) throw apiErrors.forbidden("Explicit execution approval is required.");
  const [encoded, providedSignature, extra] = token.split(".");
  if (!encoded || !providedSignature || extra) throw apiErrors.forbidden("Invalid execution approval.");
  const expectedSignature = signature(encoded);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw apiErrors.forbidden("Invalid execution approval.");
  }
  let payload: ApprovalPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ApprovalPayload;
  } catch {
    throw apiErrors.forbidden("Invalid execution approval.");
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    (payload.kind !== "delete" && payload.kind !== "workspace" && payload.kind !== "command") ||
    typeof payload.userId !== "string" ||
    typeof payload.expiresAt !== "number" ||
    !Number.isFinite(payload.expiresAt) ||
    payload.expiresAt <= Date.now() ||
    typeof payload.nonce !== "string" ||
    payload.nonce.length < 16 ||
    (payload.kind === "delete" &&
      (!Array.isArray(payload.paths) ||
        payload.paths.some((path) => typeof path !== "string") ||
        typeof payload.scope !== "string")) ||
    (payload.kind === "workspace" &&
      (typeof payload.workspaceId !== "string" ||
        !payload.workspaceId ||
        payload.workspaceId.length > 120 ||
        typeof payload.scope !== "string")) ||
    (payload.kind === "command" &&
      (typeof payload.scope !== "string" ||
        typeof payload.command !== "string" ||
        typeof payload.cwd !== "string"))
  ) {
    throw apiErrors.forbidden("This execution approval is invalid or expired.");
  }
  return payload;
}

function normalizedPaths(paths: readonly string[]): string[] {
  if (paths.length < 1 || paths.length > MAX_APPROVAL_PATHS) {
    throw apiErrors.badRequest("Choose between 1 and 40 files to delete.");
  }
  try {
    return paths
      .map((path) => {
        const resolved = resolveWorkspacePath(path);
        if (resolved === WORKSPACE_ROOT) throw new Error("The workspace root cannot be deleted.");
        return resolved;
      })
      .sort();
  } catch (error) {
    throw apiErrors.badRequest(error instanceof Error ? error.message : "Invalid deletion path.");
  }
}

function normalizedCwd(cwd: string): string {
  try {
    return resolveWorkspacePath(cwd);
  } catch (error) {
    throw apiErrors.badRequest(error instanceof Error ? error.message : "Invalid working directory.");
  }
}

function assertScope(scope: string): void {
  if (!scope || scope.length > 200 || /[\0\r\n]/.test(scope)) {
    throw apiErrors.badRequest("Invalid workspace scope.");
  }
}

/** Issue a capability only after an authenticated user explicitly confirms deletion. */
export function issueDeleteApproval(
  userId: string,
  paths: readonly string[],
  scope = workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
): { token: string; expiresAt: Date } {
  assertScope(scope);
  const expiresAt = Date.now() + APPROVAL_TTL_MS;
  return issue({
    kind: "delete",
    userId,
    scope,
    paths: normalizedPaths(paths),
    expiresAt,
    nonce: randomUUID(),
  });
}

/** Verify user, workspace, exact path set, signature, and expiry without exposing the secret. */
export function verifyDeleteApproval(
  userId: string,
  paths: readonly string[],
  token: string | undefined,
  scope = workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
): void {
  const payload = readVerified(token);
  const normalized = normalizedPaths(paths);
  const samePaths =
    payload.kind === "delete" &&
    Array.isArray(payload.paths) &&
    payload.paths.length === normalized.length &&
    payload.paths.every((path, index) => path === normalized[index]);
  if (payload.userId !== userId || payload.scope !== scope || !samePaths) {
    throw apiErrors.forbidden("This deletion approval is invalid or expired.");
  }
}

/** Issue a capability for deleting one owner-scoped workspace record and provider. */
export function issueWorkspaceApproval(userId: string, workspaceId: string): { token: string; expiresAt: Date } {
  if (!workspaceId || workspaceId.length > 120 || /[\0\r\n]/.test(workspaceId)) {
    throw apiErrors.badRequest("Invalid workspace approval.");
  }
  const scope = workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", `workspace:${workspaceId}`);
  return issue({
    kind: "workspace",
    userId,
    workspaceId,
    scope,
    expiresAt: Date.now() + APPROVAL_TTL_MS,
    nonce: randomUUID(),
  });
}

/** Verify the exact owner and workspace before any provider deletion. */
export function verifyWorkspaceApproval(userId: string, workspaceId: string, token: string | undefined): void {
  const payload = readVerified(token);
  const expectedScope = workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", `workspace:${workspaceId}`);
  if (
    payload.kind !== "workspace" ||
    payload.userId !== userId ||
    payload.workspaceId !== workspaceId ||
    payload.scope !== expectedScope
  ) {
    throw apiErrors.forbidden("This workspace deletion approval is invalid or expired.");
  }
}

/** A fixed-size, cryptographic binding for an exact argv invocation. */
export function argvCommandApprovalKey(cmd: string, args: readonly string[] = []): string {
  return `argv:${createHash("sha256").update(JSON.stringify([cmd, [...args]])).digest("hex")}`;
}

/** Issue a capability for one exact command in one owner-scoped workspace. */
export function issueCommandApproval(
  userId: string,
  scope: string,
  command: string,
  cwd: string = WORKSPACE_ROOT,
): { token: string; expiresAt: Date } {
  assertScope(scope);
  if (!command || command.length > 4_000) throw apiErrors.badRequest("Invalid command approval.");
  const expiresAt = Date.now() + APPROVAL_TTL_MS;
  return issue({
    kind: "command",
    userId,
    scope,
    command,
    cwd: normalizedCwd(cwd),
    expiresAt,
    nonce: randomUUID(),
  });
}

/** Verify an exact command, working directory, workspace, user, signature, and expiry. */
export function verifyCommandApproval(
  userId: string,
  scope: string,
  command: string,
  cwd: string,
  token: string | undefined,
): void {
  const payload = readVerified(token);
  if (
    payload.kind !== "command" ||
    payload.userId !== userId ||
    payload.scope !== scope ||
    payload.command !== command ||
    payload.cwd !== normalizedCwd(cwd)
  ) {
    throw apiErrors.forbidden("This command approval is invalid or expired.");
  }
}
