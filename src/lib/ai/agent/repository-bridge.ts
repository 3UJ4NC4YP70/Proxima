import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Internal header used only between the chat route and repository execution route. */
export const REPOSITORY_TOOL_BRIDGE_HEADER = "x-proxima-repository-tool";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
}

/**
 * Mint a server-only capability for one exact repository tool invocation.
 * The browser never sees this value; it is not a GitHub credential.
 */
export function repositoryToolBridgeToken(
  userId: string,
  fullName: string,
  toolName: string,
  args: unknown,
  approvedStepId?: string,
  commandApproval?: string,
  deleteApproval?: string,
): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for repository tool execution.");
  const payload = JSON.stringify({
    userId,
    repository: fullName.toLowerCase(),
    toolName,
    args: canonicalize(args),
    approvedStepId: approvedStepId ?? null,
    commandApproval: commandApproval ?? null,
    deleteApproval: deleteApproval ?? null,
  });
  return createHmac("sha256", secret).update(`proxima:repository-tool:${payload}`).digest("hex");
}

export function hasValidRepositoryToolBridgeToken(
  provided: string | null,
  input: {
    userId: string;
    fullName: string;
    toolName: string;
    args: unknown;
    approvedStepId?: string;
    commandApproval?: string;
    deleteApproval?: string;
  },
): boolean {
  if (!provided) return false;
  let expected: string;
  try {
    expected = repositoryToolBridgeToken(
      input.userId,
      input.fullName,
      input.toolName,
      input.args,
      input.approvedStepId,
      input.commandApproval,
      input.deleteApproval,
    );
  } catch {
    return false;
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Keep the internal request on the originating deployment, never a forwarded host. */
export function repositoryToolBridgeUrl(request: Request): URL {
  return new URL("/api/repository-agent", new URL(request.url).origin);
}
